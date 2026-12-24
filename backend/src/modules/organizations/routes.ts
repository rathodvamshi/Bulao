import { Hono } from "hono";
import type { AppEnv } from "../../config/env";
import { ok } from "../../middleware/errors";
import { identify, rateLimit, requireAuth } from "../auth/session";
import {
  activateOrganization,
  createOrganization,
  deleteOrganization,
  followOrganization,
  getOrganizationPublicProfile,
  listMyOrganizations,
  reportOrganization,
  searchOrganizations,
  unfollowOrganization,
  updateOrganization,
} from "./service";

export const organizationRoutes = new Hono<AppEnv>();

// Public search & nearby discovery
organizationRoutes.get("/search", async (c) => {
  await identify(c.env.DB, c.req.header("Authorization"));
  const result = await searchOrganizations(c.env.DB, c.req.query());
  return ok(c, result);
});

// Current authenticated user's organizations (up to 3)
organizationRoutes.get("/mine", requireAuth, async (c) => {
  const userId = c.get("userId");
  return ok(c, await listMyOrganizations(c.env.DB, userId));
});

// Switch active organization
organizationRoutes.post("/:id/activate", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `org-activate:${userId}`, 30, 3600);
  return ok(c, await activateOrganization(c.env.DB, userId, c.req.param("id")));
});

// Create organization
organizationRoutes.post("/", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `org-create:${userId}`, 5, 86400);
  const body = await c.req.json();
  return ok(c, await createOrganization(c.env.DB, userId, body));
});

// Update organization
organizationRoutes.patch("/:id", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `org-update:${userId}`, 20, 3600);
  const body = await c.req.json();
  return ok(c, await updateOrganization(c.env.DB, userId, c.req.param("id"), body));
});

// Soft-delete / archive organization
organizationRoutes.delete("/:id", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `org-delete:${userId}`, 5, 86400);
  let body: unknown = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  return ok(c, await deleteOrganization(c.env.DB, userId, c.req.param("id"), body));
});

// Follow / unfollow organization
organizationRoutes.post("/:id/follow", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `org-follow:${userId}`, 60, 3600);
  return ok(c, await followOrganization(c.env.DB, userId, c.req.param("id")));
});

organizationRoutes.delete("/:id/follow", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `org-follow:${userId}`, 60, 3600);
  return ok(c, await unfollowOrganization(c.env.DB, userId, c.req.param("id")));
});

// Report fake/impersonating organization
organizationRoutes.post("/:id/report", requireAuth, async (c) => {
  const userId = c.get("userId");
  await rateLimit(c.env.DB, `org-report:${userId}`, 10, 86400);
  const body = await c.req.json();
  return ok(c, await reportOrganization(c.env.DB, userId, c.req.param("id"), body));
});

// Public organization profile (by ID or handle)
organizationRoutes.get("/:id", async (c) => {
  const user = await identify(c.env.DB, c.req.header("Authorization"));
  return ok(c, await getOrganizationPublicProfile(c.env.DB, c.req.param("id"), user?.id));
});
