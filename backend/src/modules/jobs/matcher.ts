import { boundingBox, distanceKm, validCoordinates, MAX_WORK_RADIUS_KM } from "@bulao/domain";
import type { Env } from "../../config/env";
import { createNotification } from "../notifications/service";
import { dispatchPendingPushes } from "../notifications/push";

export interface JobForMatching {
  id: string;
  ownerId: string;
  categoryId: string;
  roleId: string;
  title: string;
  area: string;
  latitude: number;
  longitude: number;
  payPaise: number;
  payUnit: string;
  teachingMode?: string;
}

interface CandidateRow {
  baseKey: string;
  userId: string;
  hasCategoryProfile: number;
  hasPastCategoryHistory: number;
  latitude: number;
  longitude: number;
  radiusKm: number;
}
interface RankedCandidate { userId: string; score: number; distanceKm: number }
const PAGE_SIZE = 200;
const ALERT_LIMIT = 25;
const compareCandidates = (a: RankedCandidate, b: RankedCandidate) =>
  b.score - a.score || a.distanceKm - b.distanceKm || a.userId.localeCompare(b.userId);

/** Page through geographic candidates; keep only the best eligible recipients in memory. */
export async function matchAndNotifyNearbyWorkers(job: JobForMatching, env: Env): Promise<number> {
  const nowSec = Math.floor(Date.now() / 1000);
  const twelveHoursAgo = nowSec - 12 * 3600;

  try {
    if (!validCoordinates(job.latitude, job.longitude)) return 0;
    const box = boundingBox(job.latitude, job.longitude, MAX_WORK_RADIUS_KM);
    const longitudeFilter = box.allLongitudes ? "1=1" : box.minLon <= box.maxLon
      ? "b.longitude BETWEEN ? AND ?" : "(b.longitude >= ? OR b.longitude <= ?)";
    const lonBindings = box.allLongitudes ? [] : [box.minLon, box.maxLon];
    let cursor = "";
    let topCandidates: RankedCandidate[] = [];
    while (true) {
      const page = await env.DB.prepare(`
        WITH bases AS (
          SELECT 'W:' || w.user_id AS baseKey, w.user_id AS userId,
            w.latitude, w.longitude, w.radius_km AS radiusKm
          FROM worker_location_preferences w WHERE w.enabled=1
          UNION ALL
          SELECT 'S:' || sp.id AS baseKey, sp.user_id AS userId,
            sp.latitude, sp.longitude, sp.radius_km AS radiusKm
          FROM service_profiles sp
          WHERE sp.available=1 AND sp.archived_at IS NULL
            AND sp.category_id=?
            AND NOT EXISTS (SELECT 1 FROM worker_location_preferences w WHERE w.user_id=sp.user_id)
        )
        SELECT b.*,
          EXISTS(SELECT 1 FROM service_profiles sp WHERE sp.user_id=b.userId
            AND sp.available=1 AND sp.archived_at IS NULL
            AND sp.category_id=?) AS hasCategoryProfile,
          EXISTS(SELECT 1 FROM interactions i JOIN jobs j ON j.id=i.job_id
            WHERE i.worker_id=b.userId AND i.kind='job'
              AND (j.category_id=? OR j.role_id=?)) AS hasPastCategoryHistory
        FROM bases b JOIN users u ON u.id=b.userId
        WHERE b.baseKey > ? AND b.latitude BETWEEN ? AND ? AND ${longitudeFilter}
          AND b.radiusKm BETWEEN 1 AND ?
          AND u.suspended=0 AND b.userId<>?
          AND EXISTS(SELECT 1 FROM push_devices pd WHERE pd.user_id=b.userId AND pd.active=1)
          AND NOT EXISTS(SELECT 1 FROM blocks bl
            WHERE (bl.user_id=? AND bl.target_id=b.userId) OR (bl.target_id=? AND bl.user_id=b.userId))
          AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.user_id=b.userId AND n.type='NEW_JOB_NEARBY'
            AND (json_extract(CASE WHEN json_valid(n.data) THEN n.data ELSE '{}' END,'$.jobId')=? OR n.created_at>?))
        ORDER BY b.baseKey LIMIT ?
      `).bind(job.categoryId, job.categoryId, job.categoryId, job.roleId,
        cursor, box.minLat, box.maxLat, ...lonBindings, MAX_WORK_RADIUS_KM,
        job.ownerId, job.ownerId, job.ownerId, job.id, twelveHoursAgo, PAGE_SIZE).all<CandidateRow>();
      const rows = page.results ?? [];
      const bestByUser = new Map(topCandidates.map((candidate) => [candidate.userId, candidate]));
      for (const candidate of rows) {
        if (!validCoordinates(candidate.latitude, candidate.longitude) || !Number.isFinite(candidate.radiusKm)) continue;
        const distance = distanceKm(job, candidate);
        const isOnline = job.teachingMode === "online";
        // Coverage is a hard eligibility rule for in-person jobs; online jobs still require valid worker radius settings.
        if (candidate.radiusKm < 1 || candidate.radiusKm > MAX_WORK_RADIUS_KM || (!isOnline && distance > candidate.radiusKm)) continue;
        const score = (candidate.hasCategoryProfile ? 50 : 0) + (candidate.hasPastCategoryHistory ? 30 : 0) +
          (isOnline ? 20 : distance <= 3 ? 40 : distance <= 7 ? 25 : distance <= 15 ? 10 : 5);
        const ranked = { userId: candidate.userId, score, distanceKm: distance };
        const prior = bestByUser.get(candidate.userId);
        if (!prior || compareCandidates(ranked, prior) < 0) bestByUser.set(candidate.userId, ranked);
      }
      topCandidates = [...bestByUser.values()].sort(compareCandidates).slice(0, ALERT_LIMIT);
      const last = rows[rows.length - 1];
      if (rows.length < PAGE_SIZE || !last || last.baseKey <= cursor) break;
      cursor = last.baseKey;
    }

    if (topCandidates.length === 0) {
      return 0;
    }

    // 3. Format clean, high-conversion localized copy
    const payFormatted =
      job.payPaise > 0
        ? `₹${Math.round(job.payPaise / 100).toLocaleString("en-IN")}${job.payUnit ? `/${job.payUnit}` : ""}`
        : "Good Pay";

    const jobTitle = job.title?.trim() || "Work Opportunity";
    const notificationTitle = `New Work: ${jobTitle}`;
    const notificationMessage = `${payFormatted} in ${job.area || "your area"}. Tap to review and apply.`;

    // 4. Create notification records for each candidate
    // Do not pass env inside the loop: dispatch once after durable inserts.
    for (const candidate of topCandidates) {
      await createNotification(
        env.DB,
        {
          userId: candidate.userId,
          recipientRole: "provider",
          type: "NEW_JOB_NEARBY",
          idempotencyKey: job.id,
          cooldownSeconds: 12 * 3600,
          title: notificationTitle,
          message: notificationMessage,
          data: {
            jobId: job.id,
            role: "provider",
            context: "work",
          },
        }
      );
    }

    // 5. Instantly trigger push dispatch in one unified batch
    if (env.PUSH_DELIVERIES) {
      await dispatchPendingPushes(env).catch((err) => {
        console.error("Match push batch dispatch error:", err);
      });
    }

    console.log(
      JSON.stringify({
        event: "NEARBY_JOB_CANDIDATES_PROCESSED",
        jobId: job.id,
        matchedCount: topCandidates.length,
      })
    );

    return topCandidates.length;
  } catch (error) {
    console.error("Failed to match and notify nearby workers:", error);
    return 0;
  }
}
