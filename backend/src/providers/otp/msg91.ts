import type { OtpProvider, SmsDeliveryResult } from "./provider";
import { ApiError } from "../../middleware/errors";
import { AUTH_POLICY } from "../../modules/auth/policy";
type Transport = typeof fetch;

// MSG91 response types
interface Msg91SendResponse {
  type: string;
  request_id: string;
  message?: string;
}

interface Msg91VerifyResponse {
  type: string;
  message?: string;
}

function classifyMsg91Failure(status: number | null, message: string): { code: string; retryable: boolean } {
  const normalized = message.toLowerCase();
  if (/balance|credit|insufficient.*fund/.test(normalized)) {
    return { code: "PROVIDER_CREDITS_ERROR", retryable: false };
  }
  if (/kyc|compliance/.test(normalized)) {
    return { code: "PROVIDER_KYC_REQUIRED", retryable: false };
  }
  if (/template|sender|dlt/.test(normalized)) {
    return { code: "PROVIDER_TEMPLATE_ERROR", retryable: false };
  }
  if (status === 401 || status === 403 || /auth|key|tokenauth|invalid.*token|token.*expired|unauthoriz|access denied/.test(normalized)) {
    return { code: "PROVIDER_AUTH_REJECTED", retryable: false };
  }
  if (/invalid.*mobile|invalid.*number|recipient|identifier/.test(normalized)) {
    return { code: "PROVIDER_INVALID_RECIPIENT", retryable: false };
  }
  if (/ip|whitelist|origin|domain/.test(normalized)) {
    return { code: "PROVIDER_IP_OR_ORIGIN_BLOCKED", retryable: false };
  }
  if (/widget|disabled|inactive/.test(normalized)) {
    return { code: "PROVIDER_WIDGET_ERROR", retryable: false };
  }
  if (/country|region/.test(normalized)) {
    return { code: "PROVIDER_COUNTRY_BLOCKED", retryable: false };
  }
  if (/block|spam|suspend|black.?list/.test(normalized)) {
    return { code: "PROVIDER_NUMBER_BLOCKED", retryable: false };
  }
  if (status === 429 || (status !== null && status >= 500) || /rate.?limit|too many|limit exceeded|already.*sent|wait|cooldown/.test(normalized)) {
    return { code: "PROVIDER_TRANSIENT_ERROR", retryable: true };
  }
  if (status !== null && status >= 400 && status < 500) {
    return { code: `PROVIDER_REJECTED_${status}`, retryable: false };
  }
  return { code: status !== null ? `PROVIDER_REJECTED_${status}` : "PROVIDER_REJECTED", retryable: false };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class Msg91OtpProvider implements OtpProvider {
  constructor(
    private key: string,
    private templateId: string,
    private transport: Transport = (input, init) => fetch(input, init),
    private requestId?: string,
    private env?: { APP_ENV?: string },
    private widgetId?: string,
    private tokenAuth?: string,
  ) {}

  private async request<T>(url: URL, method: string): Promise<T> {
    let status: number | null = null;
    const operation = url.pathname.endsWith("/verify") ? "verify" : url.pathname.endsWith("/retry") ? "resend" : "send";
    try {
      // Log request details (sanitized - no authkey, phone, or OTP)
      const mobileParam = url.searchParams.get("mobile");
      if (mobileParam) {
        const startsWith91 = mobileParam.startsWith("91");
        const length = mobileParam.length;
        const pattern = /^\d+$/.test(mobileParam);
        console.log(JSON.stringify({
          event: "MSG91_REQUEST",
          requestId: this.requestId,
          operation,
          method,
          url: `${url.origin}${url.pathname}`,
          hasAuthHeader: true,
          mobileFormat: { startsWith91, length, isNumeric: pattern },
        }));
      }

      const transport = this.transport;
      const response = await transport(url, {
        method,
        headers: { authkey: this.key, "Content-Type": "application/json" },
        ...(method === "POST" ? { body: "{}" } : {}),
        signal: AbortSignal.timeout(AUTH_POLICY.providerTimeoutMs),
        redirect: "manual",
      });

      status = response.status;
      if (!response.ok) throw new Error("provider");
      const payload: unknown = await response.json();

      const providerRequestId = payload && typeof payload === "object" && "request_id" in payload ? payload.request_id : undefined;
      console.log(JSON.stringify({
        event: "MSG91_RESPONSE",
        requestId: this.requestId,
        operation,
        status,
        providerRequestId: typeof providerRequestId === "string" && /^[a-f0-9]{24}$/.test(providerRequestId) &&
          ![this.key, url.searchParams.get("mobile"), url.searchParams.get("otp")].some(value => value && providerRequestId.includes(value))
          ? providerRequestId : undefined,
      }));

      if (!payload || typeof payload !== "object" || Array.isArray(payload) ||
          !("type" in payload) || typeof payload.type !== "string") throw new Error("provider");

      const result = payload as { type: string; message?: string };
      const message = typeof result.message === "string" ? result.message.toLowerCase() : "";
      const code = result.type === "success" ? "PROVIDER_SUCCESS"
        : /auth|key|unauthoriz|access denied/.test(message) ? "PROVIDER_AUTH_REJECTED"
        : /template|sender|dlt/.test(message) ? "PROVIDER_TEMPLATE_ERROR"
        : /balance|credit/.test(message) ? "PROVIDER_CREDITS_ERROR"
        : /otp|expired|verified/.test(message) ? "PROVIDER_OTP_REJECTED"
        : "PROVIDER_REJECTED";

      console.log(JSON.stringify({
        event: "MSG91_DEBUG",
        requestId: this.requestId,
        operation,
        status,
        code,
        msg91Type: ["success", "error"].includes(result.type) ? result.type : "unknown",
      }));

      return result as T;
    } catch (error) {
      const detail = error instanceof Error ? error.message : "";
      const code = status === 401 || status === 403 ? "PROVIDER_AUTH_REJECTED"
        : status ? "PROVIDER_RESPONSE_ERROR"
        : error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name) ? "PROVIDER_TIMEOUT"
        : /illegal invocation|incorrect this/i.test(detail) ? "PROVIDER_RUNTIME_ERROR"
        : /header|ByteString|invalid character/i.test(detail) ? "PROVIDER_HEADER_ERROR"
        : /redirect/i.test(detail) ? "PROVIDER_REDIRECT_ERROR"
        : "PROVIDER_TRANSPORT_ERROR";

      console.log(JSON.stringify({ event: "MSG91_DEBUG", requestId: this.requestId, operation, status, code }));
      throw new ApiError(
        "PROVIDER_UNAVAILABLE",
        503,
        "Phone verification is temporarily unavailable. Please try again.",
      );
    }
  }

  private sanitizeProviderId(rawId: unknown, secrets: string[]): string | undefined {
    if (typeof rawId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(rawId)) return undefined;
    return secrets.some((s) => s && rawId.includes(s)) ? undefined : rawId;
  }

  private async executeJsonPost(
    url: URL,
    headers: Record<string, string>,
    body: string,
  ): Promise<{ status: number; ok: boolean; redirect: boolean; payload: Record<string, unknown> | null }> {
    const transport = this.transport;
    const response = await transport(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(AUTH_POLICY.providerTimeoutMs),
      redirect: "manual",
    });

    const status = response.status;
    if (status >= 300 && status < 400) {
      return { status, ok: false, redirect: true, payload: null };
    }

    let payload: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await response.json();
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      payload = null;
    }
    return { status, ok: response.ok, redirect: false, payload };
  }

  private async executeDeliveryWithRetry(
    eventPrefix: string,
    operation: "send" | "resend",
    runAttempt: (attempt: number) => Promise<{
      status: number;
      ok: boolean;
      redirect: boolean;
      payload: Record<string, unknown> | null;
      extractSuccessId: (payload: Record<string, unknown>) => { ok: boolean; id?: string };
    }>,
  ): Promise<SmsDeliveryResult> {
    const maxAttempts = 1 + AUTH_POLICY.maxSmsRetries;
    let lastResult: SmsDeliveryResult = {
      status: "FAILED",
      provider: "msg91",
      errorCode: "PROVIDER_UNAVAILABLE",
      retryable: false,
      attempts: 0,
    };

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const res = await runAttempt(attempt);
        if (res.redirect) {
          console.error(JSON.stringify({ event: `${eventPrefix}_ERROR`, requestId: this.requestId, operation, status: res.status, code: "PROVIDER_REDIRECT_ERROR", attempt }));
          return { status: "FAILED", provider: "msg91", errorCode: "PROVIDER_REDIRECT_ERROR", retryable: false, attempts: attempt };
        }

        if (res.ok && res.payload) {
          const parsed = res.extractSuccessId(res.payload);
          if (parsed.ok) {
            console.log(JSON.stringify({
              event: `${eventPrefix}_RESPONSE`,
              requestId: this.requestId,
              operation,
              status: res.status,
              code: "PROVIDER_SUCCESS",
              hasProviderRequestId: Boolean(parsed.id),
            }));
            return {
              status: "ACCEPTED",
              provider: "msg91",
              providerMessageId: parsed.id,
              retryable: false,
              attempts: attempt,
            };
          }
        }

        const errMessage = res.payload && typeof res.payload.message === "string" ? res.payload.message : "";
        const classified = classifyMsg91Failure(res.status, errMessage);
        console.error(JSON.stringify({ event: `${eventPrefix}_ERROR`, requestId: this.requestId, operation, status: res.status, code: classified.code, attempt }));

        lastResult = {
          status: "FAILED",
          provider: "msg91",
          errorCode: classified.code,
          retryable: classified.retryable,
          attempts: attempt,
        };
        if (!classified.retryable || attempt === maxAttempts) {
          return lastResult;
        }
        await sleep(AUTH_POLICY.smsRetryBackoffMs * attempt);
      } catch (error) {
        const isTimeout = error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name);
        if (isTimeout) {
          console.error(JSON.stringify({ event: `${eventPrefix}_ERROR`, requestId: this.requestId, operation, status: null, code: "PROVIDER_TIMEOUT", attempt }));
          return {
            status: "UNKNOWN",
            provider: "msg91",
            errorCode: "PROVIDER_TIMEOUT",
            retryable: false,
            attempts: attempt,
          };
        }

        console.error(JSON.stringify({ event: `${eventPrefix}_ERROR`, requestId: this.requestId, operation, status: null, code: "PROVIDER_TRANSPORT_ERROR", attempt }));
        lastResult = {
          status: "FAILED",
          provider: "msg91",
          errorCode: "PROVIDER_TRANSPORT_ERROR",
          retryable: true,
          attempts: attempt,
        };
        if (attempt === maxAttempts) {
          return lastResult;
        }
        await sleep(AUTH_POLICY.smsRetryBackoffMs * attempt);
      }
    }

    return lastResult;
  }

  /**
   * Sends a backend-generated OTP using MSG91's /api/v5/otp endpoint with custom `otp` parameter.
   * Retries ONLY clearly transient errors (never timeouts, never permanent template/auth/recipient failures).
   * Never logs OTP, phone number, or authkey.
   */
  async sendCustomOtp(phone: string, otp: string): Promise<SmsDeliveryResult> {
    const mobile = phone.replace(/^\+/, "");
    const url = new URL("https://control.msg91.com/api/v5/otp");
    url.search = new URLSearchParams({
      mobile,
      template_id: this.templateId,
      otp,
      otp_length: String(AUTH_POLICY.otpDigits),
      otp_expiry: String(Math.ceil(AUTH_POLICY.otpLifetime / 60)),
      realTimeResponse: "1",
    }).toString();

    return this.executeDeliveryWithRetry("MSG91_CUSTOM_OTP", "send", async (attempt) => {
      console.log(JSON.stringify({
        event: "MSG91_CUSTOM_OTP_SEND",
        requestId: this.requestId,
        attempt,
        mobileFormat: { startsWith91: mobile.startsWith("91"), length: mobile.length, isNumeric: /^\d+$/.test(mobile) },
      }));
      const res = await this.executeJsonPost(url, { authkey: this.key, "Content-Type": "application/json" }, "{}");
      return {
        ...res,
        extractSuccessId: (payload) => ({
          ok: payload.type === "success",
          id: this.sanitizeProviderId(payload.request_id, [this.key, mobile, otp]),
        }),
      };
    });
  }

  async sendWidgetOtp(phone: string): Promise<SmsDeliveryResult> {
    if (!this.widgetId || !this.tokenAuth) {
      return { status: "FAILED", provider: "msg91", errorCode: "PROVIDER_AUTH_REJECTED", retryable: false, attempts: 0 };
    }
    const mobile = phone.replace(/^\+/, "");
    const url = new URL("https://api.msg91.com/api/v5/widget/sendOtp");
    const body = JSON.stringify({ widgetId: this.widgetId, tokenAuth: this.tokenAuth, identifier: mobile });

    return this.executeDeliveryWithRetry("MSG91_WIDGET", "send", async () => {
      const res = await this.executeJsonPost(url, { "Content-Type": "application/json" }, body);
      return {
        ...res,
        extractSuccessId: (payload) => {
          const msg = typeof payload.message === "string" && payload.message.length > 0 && !payload.message.includes(this.tokenAuth!)
            ? payload.message
            : undefined;
          return { ok: payload.type === "success" && Boolean(msg), id: msg };
        },
      };
    });
  }

  async resendWidgetOtp(phone: string, msg91RequestId?: string): Promise<SmsDeliveryResult> {
    if (!this.widgetId || !this.tokenAuth) {
      return { status: "FAILED", provider: "msg91", errorCode: "PROVIDER_AUTH_REJECTED", retryable: false, attempts: 0 };
    }
    if (msg91RequestId) {
      try {
        const retryUrl = new URL("https://api.msg91.com/api/v5/widget/retryOtp");
        const res = await this.executeJsonPost(
          retryUrl,
          { "Content-Type": "application/json" },
          JSON.stringify({ widgetId: this.widgetId, tokenAuth: this.tokenAuth, reqId: msg91RequestId, retryChannel: 11 }),
        );
        if (res.ok && res.payload?.type === "success") {
          return { status: "ACCEPTED", provider: "msg91", providerMessageId: msg91RequestId, retryable: false, attempts: 1 };
        }
        const errMessage = res.payload && typeof res.payload.message === "string" ? res.payload.message : "";
        const code = res.redirect ? "PROVIDER_REDIRECT_ERROR" : classifyMsg91Failure(res.status, errMessage).code;
        console.error(JSON.stringify({ event: "MSG91_WIDGET_RETRY_ERROR", requestId: this.requestId, status: res.status, code }));
      } catch (error) {
        const isTimeout = error instanceof Error && ["AbortError", "TimeoutError"].includes(error.name);
        console.error(JSON.stringify({ event: "MSG91_WIDGET_RETRY_ERROR", requestId: this.requestId, status: null, code: isTimeout ? "PROVIDER_TIMEOUT" : "PROVIDER_TRANSPORT_ERROR" }));
        if (isTimeout) {
          return { status: "UNKNOWN", provider: "msg91", errorCode: "PROVIDER_TIMEOUT", retryable: false, attempts: 1 };
        }
      }
    }
    return this.sendWidgetOtp(phone);
  }

  async send(phone: string): Promise<string> {
    if (this.widgetId && this.tokenAuth) {
      const delivery = await this.sendWidgetOtp(phone);
      if (delivery.status !== "ACCEPTED" || !delivery.providerMessageId) {
        throw new ApiError("PROVIDER_UNAVAILABLE", 503, "We couldn't send a code. Please try again later.");
      }
      return delivery.providerMessageId;
    }

    const url = new URL("https://control.msg91.com/api/v5/otp");
    url.search = new URLSearchParams({
      mobile: phone.slice(1),
      template_id: this.templateId,
      otp_length: String(AUTH_POLICY.otpDigits),
      otp_expiry: String(AUTH_POLICY.otpLifetime / 60),
    }).toString();
    const result = await this.request<Msg91SendResponse>(url, "POST");

    if (result.type !== "success")
      throw new ApiError(
        "PROVIDER_UNAVAILABLE",
        503,
        "We couldn't send a code. Please try again later.",
      );

    if (typeof result.request_id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(result.request_id) || result.request_id.includes(this.key)) {
      console.error(JSON.stringify({ event: "MSG91_MISSING_REQUEST_ID", requestId: this.requestId }));
      throw new ApiError("PROVIDER_UNAVAILABLE", 503, "Phone verification is temporarily unavailable.");
    }

    return result.request_id;
  }

  async verify(phone: string, code: string, msg91RequestId?: string): Promise<boolean> {
    if (this.widgetId && this.tokenAuth && msg91RequestId) {
      const url = new URL("https://api.msg91.com/api/v5/widget/verifyOtp");
      let res: Awaited<ReturnType<Msg91OtpProvider["executeJsonPost"]>>;
      try {
        res = await this.executeJsonPost(
          url,
          { "Content-Type": "application/json" },
          JSON.stringify({ widgetId: this.widgetId, tokenAuth: this.tokenAuth, reqId: msg91RequestId, otp: code }),
        );
      } catch {
        console.error(JSON.stringify({ event: "MSG91_WIDGET_VERIFY_ERROR", requestId: this.requestId, code: "PROVIDER_TRANSPORT_ERROR" }));
        throw new ApiError("PROVIDER_UNAVAILABLE", 503, "Phone verification is temporarily unavailable. Please try again.");
      }

      if (res.redirect || res.status >= 500) {
        console.error(JSON.stringify({ event: "MSG91_WIDGET_VERIFY_ERROR", requestId: this.requestId, status: res.status, code: res.redirect ? "PROVIDER_REDIRECT_ERROR" : "PROVIDER_TRANSIENT_ERROR" }));
        throw new ApiError("PROVIDER_UNAVAILABLE", 503, "Phone verification is temporarily unavailable. Please try again.");
      }
      if (!res.ok) {
        console.error(JSON.stringify({ event: "MSG91_WIDGET_VERIFY_ERROR", requestId: this.requestId, status: res.status }));
        return false;
      }

      console.log(JSON.stringify({ event: "MSG91_WIDGET_VERIFY_RESPONSE", requestId: this.requestId, type: res.payload?.type }));
      return res.payload?.type === "success";
    }

    const url = new URL("https://control.msg91.com/api/v5/otp/verify");
    url.search = new URLSearchParams({
      mobile: phone.slice(1),
      otp: code,
    }).toString();
    const result = await this.request<Msg91VerifyResponse>(url, "GET");
    const msg = (result.message || "").toLowerCase().trim();
    if (msg.includes("already verified")) return false;
    return (
      result.type === "success" &&
      (msg.includes("verified") || msg.includes("success") || msg === "")
    );
  }

  async resend(phone: string, msg91RequestId?: string): Promise<string | void> {
    if (this.widgetId && this.tokenAuth) {
      const delivery = await this.resendWidgetOtp(phone, msg91RequestId);
      if (delivery.status !== "ACCEPTED") {
        throw new ApiError("PROVIDER_UNAVAILABLE", 503, "We couldn't resend a code. Please try again later.");
      }
      return delivery.providerMessageId;
    }

    const url = new URL("https://control.msg91.com/api/v5/otp/retry");
    url.search = new URLSearchParams({
      mobile: phone.slice(1),
      retrytype: "text",
    }).toString();
    const result = await this.request<Msg91VerifyResponse>(url, "GET");
    if (result.type !== "success") {
      throw new ApiError("PROVIDER_UNAVAILABLE", 503, "We couldn't resend a code. Please try again later.");
    }
  }
}
