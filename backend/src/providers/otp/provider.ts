import type { Env } from "../../config/env";
import { ApiError } from "../../middleware/errors";
import { Msg91OtpProvider } from "./msg91";

export type SmsDeliveryStatus = "PENDING" | "ACCEPTED" | "SENT" | "DELIVERED" | "FAILED" | "UNKNOWN";

export interface SmsDeliveryResult {
  status: SmsDeliveryStatus;
  provider: string;
  providerMessageId?: string;
  errorCode?: string;
  retryable: boolean;
  attempts: number;
}

export interface OtpProvider {
  send(phone: string): Promise<string>;
  verify(phone: string, code: string, msg91RequestId?: string): Promise<boolean>;
  resend(phone: string, msg91RequestId?: string): Promise<string | void>;
  sendCustomOtp?(phone: string, otp: string): Promise<SmsDeliveryResult>;
  sendWidgetOtp?(phone: string): Promise<SmsDeliveryResult>;
  resendWidgetOtp?(phone: string, msg91RequestId?: string): Promise<SmsDeliveryResult>;
}

export function otpProvider(env: Env, requestId?: string): OtpProvider {
  const authKey = env.MSG91_AUTH_KEY?.trim();
  const templateId = env.MSG91_TEMPLATE_ID?.trim();
  const widgetId = env.MSG91_WIDGET_ID?.trim() || undefined;
  const tokenAuth = env.MSG91_TOKEN_AUTH?.trim() || undefined;
  if (!["staging", "production"].includes(env.APP_ENV) || env.OTP_PROVIDER !== "msg91" ||
      !authKey || !templateId) {
    console.log("MSG91_INIT_FAIL", "secret_present:", !!authKey, "template_present:", !!templateId, "env:", env.APP_ENV, "provider:", env.OTP_PROVIDER);
    throw new ApiError("PROVIDER_UNAVAILABLE", 503, "Phone verification is temporarily unavailable.");
  }
  return new Msg91OtpProvider(
    authKey,
    templateId,
    undefined,
    requestId,
    env,
    widgetId,
    tokenAuth,
  );
}
