import { Hono } from "hono";
import type { AppEnv } from "../../config/env";
import { ApiError, ok } from "../../middleware/errors";
import { identify } from "../auth/session";
import { assertUnblocked } from "../trust/permissions";
import { fetchPublicActiveJobsForProvider } from "../jobs/routes";
export const profiles = new Hono<AppEnv>();
profiles.get("/:id", async (c) => {
  const id = c.req.param("id");
  const jobId = c.req.query("jobId");
  const serviceId = c.req.query("serviceId");
  const role = c.req.query("role");
  const user = await identify(c.env.DB, c.req.header("Authorization"));
  if (user && user.id !== id) await assertUnblocked(c.env.DB, user.id, id);
  // Keep the hiring overview on the same owner/job basis as provider dashboard stats.
  const profile = await c.env.DB.prepare(
    `SELECT
       id, name, area, photo_url AS photoUrl, phone, phone_verified AS phoneVerified, created_at AS createdAt,
       (SELECT COUNT(*) FROM interactions WHERE kind='job' AND status='COMPLETED' AND ${role === "seeker" ? "worker_id" : "owner_id"}=users.id) AS completed,
       (SELECT COUNT(*) FROM interactions WHERE kind='job' AND owner_id=users.id AND (accepted_at IS NOT NULL OR status IN ('ACCEPTED', 'IN_PROGRESS', 'COMPLETED'))) AS acceptedJobs,
       (SELECT COUNT(*) FROM interactions WHERE kind='job' AND owner_id=users.id AND status IN ('ACCEPTED', 'IN_PROGRESS')) AS currentHires,
       (SELECT COUNT(*) FROM jobs WHERE owner_id=users.id) AS jobsPosted,
       (SELECT COUNT(*) FROM jobs WHERE owner_id=users.id AND UPPER(status)='PUBLISHED' AND (duration='ongoing' OR (ends_at IS NOT NULL AND ends_at>=unixepoch()-86400*7) OR starts_at>=unixepoch()-86400*30)) AS activeJobsPosted,
       (SELECT COUNT(*) FROM interactions WHERE kind='job' AND owner_id=users.id AND cancelled_by=users.id AND accepted_at IS NOT NULL) AS lateCancellations,
       (SELECT COUNT(*) FROM interactions WHERE kind='job' AND owner_id=users.id AND cancelled_by=users.id AND accepted_at IS NULL) AS preAcceptanceWithdrawals
     FROM users WHERE id=? AND suspended=0`,
  )
    .bind(id)
    .first<any>();
  if (!profile) throw new ApiError("NOT_FOUND", 404);

  // Contact privacy barrier: unlock only for the exact accepted job/service.
  let canViewPhone = false;
  if (user) {
    if (user.id === id) {
      canViewPhone = true;
    } else if (jobId) {
      const acceptedForThisJob = await c.env.DB.prepare(
        `SELECT id FROM interactions
         WHERE job_id=? AND owner_id=? AND worker_id=? AND kind='job'
           AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')
         LIMIT 1`,
      )
        .bind(jobId, id, user.id)
        .first();
      canViewPhone = Boolean(acceptedForThisJob);
    } else if (serviceId) {
      const acceptedForThisService = await c.env.DB.prepare(
        `SELECT id FROM interactions
         WHERE service_id=? AND owner_id=? AND worker_id=? AND kind='service'
           AND status IN ('ACCEPTED','IN_PROGRESS','COMPLETED')
         LIMIT 1`,
      )
        .bind(serviceId, user.id, id)
        .first();
      canViewPhone = Boolean(acceptedForThisService);
    }
  }

  const completedCount = Number(profile.completed || 0);
  const lateCancellations = Number(profile.lateCancellations || 0);
  const totalCommitted = completedCount + lateCancellations;
  const completionRate = totalCommitted > 0 ? Math.round((completedCount / totalCommitted) * 100) : null;

  if (role === "seeker") {
    const [summaryResult, reviewsResult] = await c.env.DB.batch([
      c.env.DB.prepare(
        `SELECT ROUND(AVG(r.stars),1) AS rating, COUNT(r.id) AS totalReviews,
          COALESCE(SUM(CASE WHEN r.stars=5 THEN 1 ELSE 0 END), 0) AS stars5,
          COALESCE(SUM(CASE WHEN r.stars=4 THEN 1 ELSE 0 END), 0) AS stars4,
          COALESCE(SUM(CASE WHEN r.stars=3 THEN 1 ELSE 0 END), 0) AS stars3,
          COALESCE(SUM(CASE WHEN r.stars=2 THEN 1 ELSE 0 END), 0) AS stars2,
          COALESCE(SUM(CASE WHEN r.stars=1 THEN 1 ELSE 0 END), 0) AS stars1,
          COALESCE(SUM(CASE WHEN TRIM(COALESCE(r.body,''))<>'' THEN 1 ELSE 0 END), 0) AS totalFeedback
         FROM reviews r JOIN interactions i ON i.id=r.interaction_id
         WHERE r.target_id=? AND i.kind='job' AND i.worker_id=? AND i.owner_id=r.author_id
           AND i.status='COMPLETED' AND i.owner_confirmed_at IS NOT NULL AND i.worker_confirmed_at IS NOT NULL`,
      ).bind(id, id),
      c.env.DB.prepare(
        `SELECT r.id, r.stars, r.body, r.created_at AS createdAt, u.id AS authorId, u.name AS author, u.photo_url AS authorPhotoUrl,
          COALESCE(NULLIF(j.title, ''), roles.name, 'Completed job') AS jobTitle,
          j.organization_id AS authorOrgId,
          CASE WHEN j.organization_id IS NOT NULL THEN 'business' ELSE 'personal' END AS authorIdentity
         FROM reviews r JOIN users u ON u.id=r.author_id
         JOIN interactions i ON i.id=r.interaction_id
         LEFT JOIN jobs j ON j.id=i.job_id
         LEFT JOIN roles ON roles.id=j.role_id
         WHERE r.target_id=? AND i.kind='job' AND i.worker_id=? AND i.owner_id=r.author_id
           AND i.status='COMPLETED' AND i.owner_confirmed_at IS NOT NULL AND i.worker_confirmed_at IS NOT NULL
         ORDER BY r.created_at DESC, r.id DESC LIMIT 20`,
      ).bind(id, id),
    ]);
    const seekerSummary: any = summaryResult?.results?.[0] ?? {};
    return ok(c, {
      ...profile,
      ...seekerSummary,
      reputationType: "worker",
      activeJobs: [],
      area: user?.id === id ? profile.area : null,
      phone: canViewPhone ? profile.phone : null,
      contactUnlocked: canViewPhone,
      cancelledJobs: 0,
      lateCancellations: 0,
      completionRate: null,
      reliabilityScore: null,
      reviews: reviewsResult?.results ?? [],
    });
  }

  if (role === "service") {
    let serviceSummary: any = { rating: null, totalReviews: 0, totalFeedback: 0, stars5: 0, stars4: 0, stars3: 0, stars2: 0, stars1: 0 };
    let serviceReviews: any[] = [];
    try {
      const [summaryResult, reviewsResult] = await c.env.DB.batch([
        c.env.DB.prepare(
          `SELECT ROUND(AVG(sr.stars), 1) AS rating, COUNT(sr.id) AS totalReviews,
             COALESCE(SUM(CASE WHEN sr.stars=5 THEN 1 ELSE 0 END), 0) AS stars5,
             COALESCE(SUM(CASE WHEN sr.stars=4 THEN 1 ELSE 0 END), 0) AS stars4,
             COALESCE(SUM(CASE WHEN sr.stars=3 THEN 1 ELSE 0 END), 0) AS stars3,
             COALESCE(SUM(CASE WHEN sr.stars=2 THEN 1 ELSE 0 END), 0) AS stars2,
             COALESCE(SUM(CASE WHEN sr.stars=1 THEN 1 ELSE 0 END), 0) AS stars1,
             COALESCE(SUM(CASE WHEN TRIM(COALESCE(sr.feedback,''))<>'' THEN 1 ELSE 0 END), 0) AS totalFeedback
           FROM service_ratings sr
           WHERE sr.provider_id=?`,
        ).bind(id),
        c.env.DB.prepare(
          `SELECT sr.id, sr.stars, sr.feedback AS body, sr.created_at AS createdAt,
             u.id AS authorId, u.name AS author, u.photo_url AS authorPhotoUrl, COALESCE(cats.name, 'Verified Service') AS jobTitle,
             NULL AS authorOrgId, 'personal' AS authorIdentity
           FROM service_ratings sr
           JOIN users u ON u.id=sr.customer_id
           LEFT JOIN service_profiles sp ON sp.id=sr.service_id
           LEFT JOIN categories cats ON cats.id=sp.category_id
           WHERE sr.provider_id=?
           ORDER BY sr.created_at DESC, sr.id DESC LIMIT 20`,
        ).bind(id),
      ]);
      serviceSummary = summaryResult?.results?.[0] ?? serviceSummary;
      serviceReviews = reviewsResult?.results ?? [];
    } catch (error) {
      if (!/no such table:\s*service_ratings/i.test(String((error as Error)?.message ?? error))) throw error;
      console.warn(`[Profile reputation compatibility] [${c.get("requestId")}] service_ratings is not present`);
    }
    return ok(c, {
      ...profile,
      ...serviceSummary,
      reputationType: "service",
      area: user?.id === id ? profile.area : null,
      phone: canViewPhone ? profile.phone : null,
      contactUnlocked: canViewPhone,
      cancelledJobs: lateCancellations,
      lateCancellations,
      completionRate,
      reliabilityScore: completionRate,
      reviews: serviceReviews,
    });
  }

  // Unified Business / Organization Mode: resolve active org first so ratings & reviews
  // are cleanly separated between Business Mode and Personal Mode.
  const requestedOrgId = (c.req.query("orgId") || "").trim();
  const requestedIdentity = (c.req.query("identity") || "").trim().toLowerCase();
  let activeOrg: Record<string, any> | null = null;
  let ownedOrgId: string | null = null;
  try {
    const orgRow = requestedIdentity === "personal"
      ? null
      : requestedOrgId
      ? await c.env.DB.prepare(
          `SELECT o.id, o.handle, o.name, o.org_type AS orgType, o.custom_org_type AS customOrgType, o.logo_url AS logoUrl,
                  o.cover_url AS coverUrl, o.about, o.area, o.uses_jobs AS usesJobs, o.uses_services AS usesServices,
                  o.verification_status AS verificationStatus, o.active_jobs_count AS activeJobsCount,
                  o.status,
                  (SELECT COUNT(*) FROM organization_followers f WHERE f.organization_id = o.id) AS followersCount
           FROM organizations o
           WHERE o.id = ? AND o.owner_user_id = ? AND o.deleted_at IS NULL AND o.status != 'archived'
           LIMIT 1`,
        )
          .bind(requestedOrgId, id)
          .first<Record<string, any>>()
      : await c.env.DB.prepare(
          `SELECT o.id, o.handle, o.name, o.org_type AS orgType, o.custom_org_type AS customOrgType, o.logo_url AS logoUrl,
                  o.cover_url AS coverUrl, o.about, o.area, o.uses_jobs AS usesJobs, o.uses_services AS usesServices,
                  o.verification_status AS verificationStatus, o.active_jobs_count AS activeJobsCount,
                  o.status,
                  (SELECT COUNT(*) FROM organization_followers f WHERE f.organization_id = o.id) AS followersCount
           FROM organizations o
           WHERE o.owner_user_id = ? AND o.status = 'active' AND o.deleted_at IS NULL
           LIMIT 1`,
        )
          .bind(id)
          .first<Record<string, any>>();
    if (orgRow) {
      ownedOrgId = String(orgRow.id);
      if (requestedOrgId || orgRow.status === "active") {
        let isFollowing = false;
        if (user && user.id !== id) {
          const f = await c.env.DB.prepare(
            "SELECT 1 FROM organization_followers WHERE organization_id = ? AND user_id = ? LIMIT 1",
          )
            .bind(orgRow.id, user.id)
            .first();
          isFollowing = Boolean(f);
        }
        activeOrg = {
          id: String(orgRow.id),
          handle: String(orgRow.handle),
          name: String(orgRow.name),
          orgType: String(orgRow.orgType || "other"),
          customOrgType: orgRow.customOrgType ?? null,
          logoUrl: orgRow.logoUrl ?? null,
          coverUrl: orgRow.coverUrl ?? null,
          about: String(orgRow.about || ""),
          area: String(orgRow.area || ""),
          usesJobs: Boolean(orgRow.usesJobs),
          usesServices: Boolean(orgRow.usesServices),
          verificationStatus: String(orgRow.verificationStatus || "unverified"),
          activeJobsCount: Number(orgRow.activeJobsCount || 0),
          followersCount: Number(orgRow.followersCount || 0),
          isFollowing,
        };
      }
    }
  } catch {
    // Graceful no-op on pre-0040 unit test schemas
  }

  const requestedReviewScope = (c.req.query("reviewScope") || "").toLowerCase();
  const isOwner = Boolean(user && user.id === id);
  const effectiveReviewScope: "business" | "personal" | "all" =
    isOwner && (requestedReviewScope === "all" || requestedReviewScope === "business" || requestedReviewScope === "personal")
      ? requestedReviewScope
      : activeOrg
        ? "business"
        : "personal";

  const orgScopeId = effectiveReviewScope === "business" ? (activeOrg?.id ?? ownedOrgId) : null;
  const employerScopeSql =
    effectiveReviewScope === "all"
      ? ""
      : effectiveReviewScope === "business"
        ? orgScopeId
          ? " AND j.organization_id = ?"
          : " AND 1 = 0"
        : " AND j.organization_id IS NULL";
  const employerScopeBinds =
    effectiveReviewScope === "business" && orgScopeId ? [orgScopeId] : [];

  // Employer reputation: reviews seekers (workers) gave the provider (employer) for completed jobs.
  // Service & worker ratings are kept separate, and business vs personal job reviews are isolated by mode.
  const [summaryResult, reviewsResult, workerSummaryResult, workerReviewsResult, personalTrustResult] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT ROUND(AVG(r.stars), 1) AS rating, COUNT(r.id) AS totalReviews,
         COALESCE(SUM(CASE WHEN r.stars=5 THEN 1 ELSE 0 END), 0) AS stars5,
         COALESCE(SUM(CASE WHEN r.stars=4 THEN 1 ELSE 0 END), 0) AS stars4,
         COALESCE(SUM(CASE WHEN r.stars=3 THEN 1 ELSE 0 END), 0) AS stars3,
         COALESCE(SUM(CASE WHEN r.stars=2 THEN 1 ELSE 0 END), 0) AS stars2,
         COALESCE(SUM(CASE WHEN r.stars=1 THEN 1 ELSE 0 END), 0) AS stars1,
         COALESCE(SUM(CASE WHEN TRIM(COALESCE(r.body,''))<>'' THEN 1 ELSE 0 END), 0) AS totalFeedback
       FROM reviews r
       JOIN interactions i ON i.id = r.interaction_id
       LEFT JOIN jobs j ON j.id = i.job_id
       WHERE r.target_id=? AND i.kind='job' AND i.owner_id=? AND i.worker_id=r.author_id
         AND UPPER(i.status)='COMPLETED'${employerScopeSql}`,
    ).bind(id, id, ...employerScopeBinds),
    c.env.DB.prepare(
      `SELECT r.id, r.stars, r.body, r.created_at AS createdAt, u.id AS authorId, u.name AS author, u.photo_url AS authorPhotoUrl,
         COALESCE(NULLIF(j.title, ''), roles.name, 'Verified Work') AS jobTitle,
         CASE WHEN j.organization_id IS NOT NULL THEN 'business' ELSE 'personal' END AS reviewMode,
         NULL AS authorOrgId,
         'personal' AS authorIdentity
       FROM reviews r
       JOIN users u ON u.id = r.author_id
       JOIN interactions i ON i.id = r.interaction_id
       LEFT JOIN jobs j ON j.id = i.job_id
       LEFT JOIN roles roles ON roles.id = j.role_id
       WHERE r.target_id=? AND i.kind='job' AND i.owner_id=? AND i.worker_id=r.author_id
         AND UPPER(i.status)='COMPLETED'${employerScopeSql}
       ORDER BY r.created_at DESC, r.id DESC LIMIT 20`,
    ).bind(id, id, ...employerScopeBinds),
    c.env.DB.prepare(
      `SELECT ROUND(AVG(r.stars), 1) AS rating, COUNT(r.id) AS totalReviews,
         COALESCE(SUM(CASE WHEN r.stars=5 THEN 1 ELSE 0 END), 0) AS stars5,
         COALESCE(SUM(CASE WHEN r.stars=4 THEN 1 ELSE 0 END), 0) AS stars4,
         COALESCE(SUM(CASE WHEN r.stars=3 THEN 1 ELSE 0 END), 0) AS stars3,
         COALESCE(SUM(CASE WHEN r.stars=2 THEN 1 ELSE 0 END), 0) AS stars2,
         COALESCE(SUM(CASE WHEN r.stars=1 THEN 1 ELSE 0 END), 0) AS stars1,
         COALESCE(SUM(CASE WHEN TRIM(COALESCE(r.body,''))<>'' THEN 1 ELSE 0 END), 0) AS totalFeedback
       FROM reviews r
       JOIN interactions i ON i.id = r.interaction_id
       WHERE r.target_id=? AND i.kind='job' AND i.worker_id=? AND i.owner_id=r.author_id
         AND UPPER(i.status)='COMPLETED'`,
    ).bind(id, id),
    c.env.DB.prepare(
      `SELECT r.id, r.stars, r.body, r.created_at AS createdAt, u.id AS authorId, u.name AS author, u.photo_url AS authorPhotoUrl,
         COALESCE(NULLIF(j.title, ''), roles.name, 'Completed job') AS jobTitle,
         j.organization_id AS authorOrgId,
         CASE WHEN j.organization_id IS NOT NULL THEN 'business' ELSE 'personal' END AS authorIdentity
       FROM reviews r
       JOIN users u ON u.id = r.author_id
       JOIN interactions i ON i.id = r.interaction_id
       LEFT JOIN jobs j ON j.id = i.job_id
       LEFT JOIN roles roles ON roles.id = j.role_id
       WHERE r.target_id=? AND i.kind='job' AND i.worker_id=? AND i.owner_id=r.author_id
         AND UPPER(i.status)='COMPLETED'
       ORDER BY r.created_at DESC, r.id DESC LIMIT 20`,
    ).bind(id, id),
    c.env.DB.prepare(
      `SELECT ROUND(AVG(r.stars), 1) AS rating, COUNT(r.id) AS totalReviews
       FROM reviews r
       JOIN interactions i ON i.id = r.interaction_id
       LEFT JOIN jobs j ON j.id = i.job_id
       WHERE r.target_id=? AND i.kind='job' AND i.owner_id=? AND i.worker_id=r.author_id
         AND UPPER(i.status)='COMPLETED' AND j.organization_id IS NULL`,
    ).bind(id, id),
  ]);
  const employerSummary: any = summaryResult?.results?.[0] ?? {};
  const employerReviews = reviewsResult?.results ?? [];
  const workerSummary: any = workerSummaryResult?.results?.[0] ?? {};
  const workerReviews = workerReviewsResult?.results ?? [];
  const workerReputation = Number(workerSummary.totalReviews || 0) > 0
    ? {
        ...workerSummary,
        totalReviews: Number(workerSummary.totalReviews || 0),
        totalFeedback: Number(workerSummary.totalFeedback || 0),
        reviews: workerReviews,
      }
    : null;

  // Query service reputation separately so the provider profile can display it in a distinct section
  let serviceReputation: any = null;
  try {
    const [sResult, sReviewsResult] = await c.env.DB.batch([
      c.env.DB.prepare(
        `SELECT ROUND(AVG(sr.stars), 1) AS rating, COUNT(sr.id) AS totalReviews,
           COALESCE(SUM(CASE WHEN sr.stars=5 THEN 1 ELSE 0 END), 0) AS stars5,
           COALESCE(SUM(CASE WHEN sr.stars=4 THEN 1 ELSE 0 END), 0) AS stars4,
           COALESCE(SUM(CASE WHEN sr.stars=3 THEN 1 ELSE 0 END), 0) AS stars3,
           COALESCE(SUM(CASE WHEN sr.stars=2 THEN 1 ELSE 0 END), 0) AS stars2,
           COALESCE(SUM(CASE WHEN sr.stars=1 THEN 1 ELSE 0 END), 0) AS stars1,
           COALESCE(SUM(CASE WHEN TRIM(COALESCE(sr.feedback,''))<>'' THEN 1 ELSE 0 END), 0) AS totalFeedback
         FROM service_ratings sr WHERE sr.provider_id=?`,
      ).bind(id),
      c.env.DB.prepare(
        `SELECT sr.id, sr.stars, sr.feedback AS body, sr.created_at AS createdAt,
           u.id AS authorId, u.name AS author, u.photo_url AS authorPhotoUrl, COALESCE(cats.name, 'Verified Service') AS jobTitle,
           NULL AS authorOrgId, 'personal' AS authorIdentity
         FROM service_ratings sr
         JOIN users u ON u.id=sr.customer_id
         LEFT JOIN service_profiles sp ON sp.id=sr.service_id
         LEFT JOIN categories cats ON cats.id=sp.category_id
         WHERE sr.provider_id=?
         ORDER BY sr.created_at DESC, sr.id DESC LIMIT 20`,
      ).bind(id),
    ]);
    const sRow: any = sResult?.results?.[0];
    if (sRow) {
      serviceReputation = {
        rating: sRow.rating ?? null,
        totalReviews: Number(sRow.totalReviews || 0),
        totalFeedback: Number(sRow.totalFeedback || 0),
        stars5: Number(sRow.stars5 || 0),
        stars4: Number(sRow.stars4 || 0),
        stars3: Number(sRow.stars3 || 0),
        stars2: Number(sRow.stars2 || 0),
        stars1: Number(sRow.stars1 || 0),
        reviews: sReviewsResult?.results ?? [],
      };
    }
  } catch (error) {
    if (!/no such table:\s*service_ratings/i.test(String((error as Error)?.message ?? error))) throw error;
  }

  // Active jobs currently open and hiring by this provider (mode-separated)
  let activeJobs: any[] = [];
  try {
    const allActive = await fetchPublicActiveJobsForProvider(c.env.DB, id, user?.id);
    activeJobs = activeOrg
      ? allActive.filter((j: any) => j.organizationId === activeOrg.id)
      : allActive.filter((j: any) => !j.organizationId);
  } catch (error) {
    console.warn(`[Profile active jobs query] [${c.get("requestId")}] Could not query active jobs:`, error);
  }

  // Mode-separated Hiring Overview stats (Business jobs vs Personal jobs)
  let modeJobsPosted = Number(profile.jobsPosted || 0);
  let modeActiveJobsPosted = Number(profile.activeJobsPosted || 0);
  let modeAcceptedJobs = Number(profile.acceptedJobs || 0);
  let modeCurrentHires = Number(profile.currentHires || 0);
  let modeCompleted = Number(profile.completed || 0);
  try {
    const jobCond = activeOrg ? "organization_id = ?" : "organization_id IS NULL";
    const intCond = activeOrg
      ? "EXISTS (SELECT 1 FROM jobs j WHERE j.id = interactions.job_id AND j.organization_id = ?)"
      : "EXISTS (SELECT 1 FROM jobs j WHERE j.id = interactions.job_id AND j.organization_id IS NULL)";
    const modeBind = activeOrg ? [activeOrg.id] : [];
    const [modeJobStats, modeIntStats] = await c.env.DB.batch([
      c.env.DB.prepare(
        `SELECT
           COUNT(*) AS jobsPosted,
           SUM(CASE WHEN UPPER(status)='PUBLISHED' AND (duration='ongoing' OR (ends_at IS NOT NULL AND ends_at>=unixepoch()-86400*7) OR starts_at>=unixepoch()-86400*30) THEN 1 ELSE 0 END) AS activeJobsPosted
         FROM jobs WHERE owner_id = ? AND ${jobCond}`,
      ).bind(id, ...modeBind),
      c.env.DB.prepare(
        `SELECT
           SUM(CASE WHEN status='COMPLETED' THEN 1 ELSE 0 END) AS completed,
           SUM(CASE WHEN accepted_at IS NOT NULL OR status IN ('ACCEPTED','IN_PROGRESS','COMPLETED') THEN 1 ELSE 0 END) AS acceptedJobs,
           SUM(CASE WHEN status IN ('ACCEPTED','IN_PROGRESS') THEN 1 ELSE 0 END) AS currentHires
         FROM interactions WHERE kind='job' AND owner_id = ? AND ${intCond}`,
      ).bind(id, ...modeBind),
    ]);
    const mj: any = modeJobStats?.results?.[0];
    const mi: any = modeIntStats?.results?.[0];
    if (mj) {
      modeJobsPosted = Number(mj.jobsPosted || 0);
      modeActiveJobsPosted = Number(mj.activeJobsPosted || 0);
    }
    if (mi) {
      modeCompleted = Number(mi.completed || 0);
      modeAcceptedJobs = Number(mi.acceptedJobs || 0);
      modeCurrentHires = Number(mi.currentHires || 0);
    }
  } catch {
    // Graceful fallback on pre-0040 schemas
  }

  const personalTrustRow: any = personalTrustResult?.results?.[0] ?? {};
  const ownerPersonalRating =
    personalTrustRow.rating !== null && personalTrustRow.rating !== undefined
      ? Number(personalTrustRow.rating)
      : null;
  const ownerPersonalReviewsCount = Number(personalTrustRow.totalReviews || 0);

  return ok(c, {
    ...profile,
    jobsPosted: modeJobsPosted,
    activeJobsPosted: modeActiveJobsPosted,
    acceptedJobs: modeAcceptedJobs,
    currentHires: modeCurrentHires,
    completed: modeCompleted,
    ...employerSummary,
    name: activeOrg ? activeOrg.name : profile.name,
    photoUrl: activeOrg ? (activeOrg.logoUrl ?? null) : profile.photoUrl,
    coverUrl: activeOrg?.coverUrl || null,
    isBusiness: Boolean(activeOrg),
    organization: activeOrg,
    reviewScope: effectiveReviewScope,
    ownerPersonalRating: activeOrg ? ownerPersonalRating : null,
    ownerPersonalReviewsCount: activeOrg ? ownerPersonalReviewsCount : 0,
    reputationType: "employer",
    workerReputation,
    serviceReputation,
    activeJobs,
    // Individual area stays private; active Business mode exposes its public business area tag.
    area: activeOrg ? activeOrg.area : user?.id === id ? profile.area : null,
    phone: canViewPhone ? profile.phone : null,
    contactUnlocked: canViewPhone,
    cancelledJobs: lateCancellations,
    lateCancellations,
    completionRate,
    reliabilityScore: completionRate,
    reviews: employerReviews,
  });
});
