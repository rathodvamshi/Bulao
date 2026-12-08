import type { D1Database } from "@cloudflare/workers-types";
import { now } from "../auth/session";
import { dispatchPendingPushes } from "./push";

export interface CreateNotificationParams {
  userId: string;
  recipientRole: "seeker" | "provider";
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  idempotencyKey?: string;
  cooldownSeconds?: number;
}

export async function createNotification(
  db: D1Database,
  params: CreateNotificationParams,
  env?: any,
  ctx?: { waitUntil: (promise: Promise<unknown>) => void },
) {
  // Lifecycle updates remain distinct by default. Nearby-work alerts opt into
  // event identity and a cooldown, enforced atomically by the insert itself.
  const id = params.idempotencyKey
    ? `event-${Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",
      new TextEncoder().encode(JSON.stringify([params.userId, params.type, params.idempotencyKey])))))
      .map((byte) => byte.toString(16).padStart(2, "0")).join("")}`
    : crypto.randomUUID();
  const createdAt = now();
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, type, title, message, data, read, created_at)
       SELECT ?, ?, ?, ?, ?, ?, 0, ?
       WHERE ? = 0 OR NOT EXISTS (
         SELECT 1 FROM notifications WHERE user_id=? AND type=? AND created_at>?
       )
       ON CONFLICT(id) DO NOTHING`,
    )
    .bind(
      id,
      params.userId,
      params.type,
      params.title,
      params.message,
      JSON.stringify({ ...params.data, recipientRole: params.recipientRole }),
      createdAt,
      params.cooldownSeconds ?? 0,
      params.userId,
      params.type,
      createdAt - (params.cooldownSeconds ?? 0),
    )
    .run();

  if (env && env.PUSH_DELIVERIES) {
    const task = dispatchPendingPushes(env).catch((err) => {
      console.error("Instant push dispatch error:", err);
    });
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    } else {
      void task;
    }
  }

  return id;
}
