import type { Env } from "../../config/env";
import { ApiError } from "../../middleware/errors";
import { otpProvider } from "../../providers/otp/provider";
import { AUTH_POLICY, progressiveResendCooldown, type OtpPurpose } from "./policy";
import { enforceOtpSendRateLimits, enforceOtpVerifyRateLimits, rollbackOtpSendRateLimits } from "./rateLimiter";
import {
  claimOtpResend,
  consumeOtpChallenge,
  createOtpChallenge,
  findActiveOtpChallenge,
  findLockedOtpChallenge,
  findOtpChallengeById,
  findOtpChallengeByIdempotency,
  markOtpChallengeFailed,
  recordFailedOtpAttempt,
  recordOtpDelivery,
  updateOtpChallengePayload,
  updateOtpDeliveryByProviderId,
  upsertOtpDevice,
} from "./repository";
import {
  authFingerprint,
  computeOtpHmac,
  decryptOtpForResend,
  deriveOtpKeys,
  encryptOtpForResend,
  generateCryptographicOtp,
  now,
  timingSafeEqualStrings,
  verifyOtpHmac,
} from "./session";

export interface RequestOtpInput {
  phone: string;
  purpose: OtpPurpose;
  ip: string;
  installationId?: string;
  idempotencyKey?: string;
  requestId?: string;
  userId?: string | null;
  traceId?: string;
}

export interface RequestOtpResponse {
  requestId: string;
  expiresIn: number;
  resendAfter: number;
  otpLength: number;
  deliveryConfirmed: boolean;
  providerStatus: "ACCEPTED";
  phoneHash: string;
  ipHash: string;
  deviceHash: string | null;
}

export interface VerifyOtpInput {
  phone: string;
  requestId: string;
  otp: string;
  purpose: OtpPurpose;
  ip: string;
  installationId?: string;
  userId?: string | null;
  traceId?: string;
}

export interface VerifyOtpResult {
  phoneHash: string;
  ipHash: string;
  deviceHash: string | null;
}

const WIDGET_OTP_SENTINEL = "WIDGET_MANAGED";

function isWidgetMode(env: Env): boolean {
  return Boolean(env.MSG91_WIDGET_ID?.trim() && env.MSG91_TOKEN_AUTH?.trim());
}

function getOtpKeyMaterial(env: Env): string {
  return env.OTP_ENCRYPTION_KEY || env.AUTH_HASH_KEY;
}

function normalizeWebhookStatus(rawStatus: unknown): "SENT" | "DELIVERED" | "FAILED" | null {
  if (typeof rawStatus !== "string") return null;
  const s = rawStatus.trim().toLowerCase();
  if (["delivered", "delivrd", "success"].includes(s)) return "DELIVERED";
  if (["sent", "submitted", "queued", "accepted"].includes(s)) return "SENT";
  if (["failed", "undelivered", "undeliv", "rejected", "expired", "error"].includes(s)) return "FAILED";
  return null;
}

export async function requestOtp(env: Env, input: RequestOtpInput): Promise<RequestOtpResponse> {
  const db = env.DB;
  const at = now();
  const [phoneHash, ipHash, deviceHash] = await Promise.all([
    authFingerprint(env.AUTH_HASH_KEY, `phone:${input.phone}`),
    authFingerprint(env.AUTH_HASH_KEY, `ip:${input.ip}`),
    input.installationId ? authFingerprint(env.AUTH_HASH_KEY, `device:${input.installationId}`) : Promise.resolve(null),
  ]);

  // 1. Check idempotency key first so client network retries don't burn rate limits or send duplicate SMS
  if (input.idempotencyKey) {
    const idempotent = await findOtpChallengeByIdempotency(db, phoneHash, input.purpose, input.idempotencyKey, at);
    if (idempotent) {
      const resendAfter = idempotent.cooldownUntil && idempotent.cooldownUntil > at
        ? idempotent.cooldownUntil - at
        : progressiveResendCooldown(idempotent.resendCount);
      return {
        requestId: idempotent.id,
        expiresIn: Math.max(0, idempotent.expiresAt - at),
        resendAfter,
        otpLength: AUTH_POLICY.otpDigits,
        deliveryConfirmed: true,
        providerStatus: "ACCEPTED",
        phoneHash,
        ipHash,
        deviceHash,
      };
    }
  }

  // 2. Enforce 10-minute verification lockout if previous challenge hit max wrong attempts
  const locked = await findLockedOtpChallenge(db, phoneHash, input.purpose, at);
  if (locked) {
    throw new ApiError(
      "OTP_RATE_LIMITED",
      429,
      "Too many attempts. Please try again later.",
      Math.max(1, locked.cooldownUntil - at),
    );
  }

  // 3. Check existing active challenge before creating another or hitting provider
  const active = await findActiveOtpChallenge(db, phoneHash, input.purpose, at);
  if (active && active.cooldownUntil && at < active.cooldownUntil) {
    const waitSeconds = Math.max(1, active.cooldownUntil - at);
    throw new ApiError(
      "OTP_RATE_LIMITED",
      429,
      `Please wait ${waitSeconds} ${waitSeconds === 1 ? "second" : "seconds"} before requesting another OTP.`,
      waitSeconds,
    );
  }

  // 4. Enforce atomic phone (15m/1h/24h), device (1h/24h), and IP (1h) rate limits
  await enforceOtpSendRateLimits(db, { phoneHash, ipHash, deviceHash, nowSec: at });

  if (deviceHash) {
    await upsertOtpDevice(db, deviceHash, at, input.userId);
  }

  const [{ hmacKey, aesKey }, provider] = await Promise.all([
    deriveOtpKeys(getOtpKeyMaterial(env)),
    Promise.resolve(otpProvider(env, input.traceId)),
  ]);

  const widgetMode = isWidgetMode(env);
  if (!widgetMode && !provider.sendCustomOtp) {
    throw new ApiError("PROVIDER_UNAVAILABLE", 503, "Phone verification is temporarily unavailable.");
  }

  const buildResponse = (requestId: string, expiresAt: number, resendAfter: number): RequestOtpResponse => ({
    requestId,
    expiresIn: Math.max(0, expiresAt - at),
    resendAfter,
    otpLength: AUTH_POLICY.otpDigits,
    deliveryConfirmed: true,
    providerStatus: "ACCEPTED",
    phoneHash,
    ipHash,
    deviceHash,
  });

  const dispatchSinglePipeline = async (opts: {
    challengeId: string;
    aadContext: string;
    attemptNumber: number;
    existingWidgetReqId?: string;
    isResend: boolean;
    otp?: string;
  }) => {
    let delivery: import("../../providers/otp/provider").SmsDeliveryResult;

    if (widgetMode) {
      if (provider.sendWidgetOtp && provider.resendWidgetOtp) {
        delivery = opts.isResend
          ? await provider.resendWidgetOtp(input.phone, opts.existingWidgetReqId)
          : await provider.sendWidgetOtp(input.phone);
      } else {
        try {
          const reqId = opts.isResend
            ? await provider.resend(input.phone, opts.existingWidgetReqId)
            : await provider.send(input.phone);
          const finalId = typeof reqId === "string" && reqId ? reqId : opts.existingWidgetReqId;
          delivery = {
            status: finalId ? "ACCEPTED" : "FAILED",
            provider: env.OTP_PROVIDER,
            providerMessageId: finalId,
            errorCode: finalId ? undefined : "PROVIDER_UNAVAILABLE",
            retryable: false,
            attempts: 1,
          };
        } catch (err) {
          delivery = {
            status: "FAILED",
            provider: env.OTP_PROVIDER,
            providerMessageId: opts.existingWidgetReqId,
            errorCode: err instanceof ApiError ? err.code : "PROVIDER_UNAVAILABLE",
            retryable: false,
            attempts: 1,
          };
        }
      }
    } else {
      if (!provider.sendCustomOtp || !opts.otp) {
        return { confirmed: false as const, status: "FAILED" as const };
      }
      delivery = await provider.sendCustomOtp(input.phone, opts.otp);
    }

    await recordOtpDelivery(db, {
      id: crypto.randomUUID(),
      challengeId: opts.challengeId,
      provider: delivery.provider,
      providerMessageId: delivery.providerMessageId ?? null,
      status: delivery.status,
      errorCode: delivery.errorCode ?? null,
      attemptNumber: opts.attemptNumber,
      nowSec: at,
    });

    const confirmed = delivery.status === "ACCEPTED" && Boolean(delivery.providerMessageId);
    if (confirmed && widgetMode) {
      const finalReqId = delivery.providerMessageId || opts.existingWidgetReqId;
      if (finalReqId) {
        const encryptedReqId = await encryptOtpForResend(aesKey, finalReqId, opts.aadContext);
        await updateOtpChallengePayload(db, opts.challengeId, WIDGET_OTP_SENTINEL, encryptedReqId);
      }
    }

    return { confirmed, status: delivery.status };
  };

  // 5A. Active challenge exists -> atomically claim resend and reuse the exact same active OTP
  if (active) {
    const nextResendCount = active.resendCount + 1;
    const nextCooldown = progressiveResendCooldown(nextResendCount);
    const nextCooldownUntil = at + nextCooldown;

    const claimed = await claimOtpResend(db, active.id, nextCooldownUntil, at);
    if (!claimed || !claimed.otpEncrypted) {
      throw new ApiError(
        "OTP_RATE_LIMITED",
        429,
        `Please wait ${nextCooldown} ${nextCooldown === 1 ? "second" : "seconds"} before requesting another OTP.`,
        nextCooldown,
      );
    }

    const aadContext = `${active.id}:${input.purpose}:${phoneHash}`;
    const isWidgetChallenge = active.otpHmac === WIDGET_OTP_SENTINEL;
    const decrypted = await decryptOtpForResend(aesKey, claimed.otpEncrypted, aadContext);

    if (isWidgetChallenge && !widgetMode) {
      throw new ApiError("PROVIDER_UNAVAILABLE", 503, "We couldn't resend a code. Please try again later.");
    }

    const result = await dispatchSinglePipeline({
      challengeId: active.id,
      aadContext,
      attemptNumber: claimed.resendCount + 1,
      existingWidgetReqId: isWidgetChallenge ? decrypted : undefined,
      isResend: true,
      otp: isWidgetChallenge ? undefined : decrypted,
    });

    if (!result.confirmed) {
      if (result.status === "FAILED") {
        await rollbackOtpSendRateLimits(db, { phoneHash, ipHash, deviceHash, nowSec: at });
      }
      throw new ApiError("PROVIDER_UNAVAILABLE", 503, "We couldn't resend a code. Please try again later.");
    }
    return buildResponse(active.id, claimed.expiresAt, nextCooldown);
  }

  // 5B. No active challenge -> create challenge and dispatch only via the configured single pipeline
  const challengeId = crypto.randomUUID();
  const otp = generateCryptographicOtp(AUTH_POLICY.otpDigits);
  const expiresAt = at + AUTH_POLICY.otpLifetime;
  const initialCooldown = progressiveResendCooldown(0);
  const cooldownUntil = at + initialCooldown;
  const aadContext = `${challengeId}:${input.purpose}:${phoneHash}`;

  const [otpHmac, otpEncrypted] = await Promise.all([
    computeOtpHmac(hmacKey, challengeId, input.purpose, phoneHash, otp),
    encryptOtpForResend(aesKey, otp, aadContext),
  ]);

  await createOtpChallenge(db, {
    id: challengeId,
    phoneHash,
    purpose: input.purpose,
    otpHmac,
    otpEncrypted,
    expiresAt,
    cooldownUntil,
    idempotencyKey: input.idempotencyKey,
    provider: env.OTP_PROVIDER,
    nowSec: at,
  });

  const result = await dispatchSinglePipeline({
    challengeId,
    aadContext,
    attemptNumber: 1,
    isResend: false,
    otp: widgetMode ? undefined : otp,
  });

  if (!result.confirmed) {
    await markOtpChallengeFailed(db, challengeId);
    if (result.status === "FAILED") {
      await rollbackOtpSendRateLimits(db, { phoneHash, ipHash, deviceHash, nowSec: at });
    }
    throw new ApiError("PROVIDER_UNAVAILABLE", 503, "We couldn't send a code. Please try again later.");
  }

  return buildResponse(challengeId, expiresAt, initialCooldown);
}

export async function verifyOtp(env: Env, input: VerifyOtpInput): Promise<VerifyOtpResult> {
  const db = env.DB;
  const at = now();
  const [phoneHash, ipHash, deviceHash] = await Promise.all([
    authFingerprint(env.AUTH_HASH_KEY, `phone:${input.phone}`),
    authFingerprint(env.AUTH_HASH_KEY, `ip:${input.ip}`),
    input.installationId ? authFingerprint(env.AUTH_HASH_KEY, `device:${input.installationId}`) : Promise.resolve(null),
  ]);

  await enforceOtpVerifyRateLimits(db, { ipHash, deviceHash, nowSec: at });

  const challenge = await findOtpChallengeById(db, input.requestId);
  if (!challenge || challenge.phoneHash !== phoneHash || challenge.purpose !== input.purpose) {
    throw new ApiError("INVALID_OTP", 400, "That code is invalid or expired. Request a new code.");
  }

  if (challenge.status === "LOCKED" || challenge.attempts >= AUTH_POLICY.verificationAttempts) {
    const retryAfter = challenge.cooldownUntil && challenge.cooldownUntil > at
      ? challenge.cooldownUntil - at
      : AUTH_POLICY.verificationBlock;
    throw new ApiError("OTP_RATE_LIMITED", 429, "Too many attempts. Please try again later.", Math.max(1, retryAfter));
  }

  if (challenge.status !== "PENDING" || challenge.expiresAt <= at || !challenge.otpHmac) {
    throw new ApiError("INVALID_OTP", 400, "That code is invalid or expired. Request a new code.");
  }

  const { hmacKey, aesKey } = await deriveOtpKeys(getOtpKeyMaterial(env));
  let valid = false;
  if (challenge.otpHmac === WIDGET_OTP_SENTINEL) {
    if (!challenge.otpEncrypted) {
      throw new ApiError("INVALID_OTP", 400, "That code is invalid or expired. Request a new code.");
    }
    const widgetReqId = await decryptOtpForResend(aesKey, challenge.otpEncrypted, `${challenge.id}:${input.purpose}:${phoneHash}`);
    const provider = otpProvider(env, input.traceId);
    valid = await provider.verify(input.phone, input.otp, widgetReqId);
  } else {
    valid = await verifyOtpHmac(hmacKey, challenge.otpHmac, challenge.id, input.purpose, phoneHash, input.otp);
  }

  if (!valid) {
    const updated = await recordFailedOtpAttempt(
      db,
      challenge.id,
      AUTH_POLICY.verificationAttempts,
      at + AUTH_POLICY.verificationBlock,
    );
    if (updated && (updated.status === "LOCKED" || updated.attempts >= AUTH_POLICY.verificationAttempts)) {
      throw new ApiError(
        "OTP_RATE_LIMITED",
        429,
        "Too many attempts. Please try again later.",
        AUTH_POLICY.verificationBlock,
      );
    }
    throw new ApiError("INVALID_OTP", 400, "That code is invalid or expired.");
  }

  const consumed = await consumeOtpChallenge(
    db,
    challenge.id,
    phoneHash,
    input.purpose,
    at,
    AUTH_POLICY.verificationAttempts,
  );
  if (!consumed) {
    throw new ApiError("INVALID_OTP", 400, "That code is invalid or expired. Request a new code.");
  }

  if (deviceHash) {
    await upsertOtpDevice(db, deviceHash, at, input.userId);
  }

  return { phoneHash, ipHash, deviceHash };
}

export async function handleDeliveryWebhook(
  env: Env,
  payload: Record<string, unknown>,
  providedSecret?: string | null,
): Promise<{ updated: number }> {
  if (env.MSG91_WEBHOOK_SECRET) {
    if (!providedSecret || !(await timingSafeEqualStrings(providedSecret, env.MSG91_WEBHOOK_SECRET))) {
      throw new ApiError("UNAUTHORIZED", 401, "Invalid webhook signature.");
    }
  } else {
    // Reject unsigned status mutations when webhook secret isn't provisioned
    throw new ApiError("UNAUTHORIZED", 401, "Webhook verification secret is not configured.");
  }

  const rawId = payload.request_id ?? payload.requestId ?? payload.reqId;
  const providerMessageId = typeof rawId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(rawId) ? rawId : null;
  const status = normalizeWebhookStatus(payload.status ?? payload.event ?? payload.delivery_status);
  if (!providerMessageId || !status) {
    return { updated: 0 };
  }

  const rawReason = payload.reason ?? payload.error_code ?? payload.description;
  const errorCode = typeof rawReason === "string" ? rawReason.slice(0, 64) : null;
  const updated = await updateOtpDeliveryByProviderId(env.DB, providerMessageId, status, errorCode, now());
  return { updated };
}
