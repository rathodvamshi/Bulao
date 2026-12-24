import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchAndNotifyNearbyWorkers, type JobForMatching } from "../src/modules/jobs/matcher";
import type { Env } from "../src/config/env";
import { createNotification } from "../src/modules/notifications/service";
vi.mock("../src/modules/notifications/service", () => ({ createNotification: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/modules/notifications/push", () => ({ dispatchPendingPushes: vi.fn().mockResolvedValue(undefined) }));
const job: JobForMatching = { id: "job", ownerId: "owner", categoryId: "repair", roleId: "electrician", title: "Repair", area: "Hyderabad", latitude: 17.44, longitude: 78.39, payPaise: 50000, payUnit: "job" };
const candidate = (id: string, overrides = {}) => ({ baseKey: `W:${id}`, userId: id, latitude: 17.441, longitude: 78.39, radiusKm: 10, hasCategoryProfile: 1, hasPastCategoryHistory: 0, ...overrides });
function setup(pages: unknown[][]) {
  const all = vi.fn();
  for (const page of pages) all.mockResolvedValueOnce({ results: page });
  all.mockResolvedValue({ results: [] });
  const bind = vi.fn().mockReturnValue({ all });
  const prepare = vi.fn().mockReturnValue({ bind });
  return { env: { DB: { prepare } } as unknown as Env, prepare, bind, all };
}
beforeEach(() => vi.clearAllMocks());
describe("nearby job alerts", () => {
  it("does not query for invalid coordinates", async () => {
    const { env, prepare } = setup([]);
    expect(await matchAndNotifyNearbyWorkers({ ...job, latitude: NaN }, env)).toBe(0);
    expect(prepare).not.toHaveBeenCalled();
  });
  it("enforces coverage even for a strong category match and targets seeker work inbox", async () => {
    const { env } = setup([[candidate("far", { latitude: 17.54, radiusKm: 3 }), candidate("near")]]);
    expect(await matchAndNotifyNearbyWorkers(job, env)).toBe(1);
    const notifArgs = vi.mocked(createNotification).mock.calls[0]?.[1];
    expect(notifArgs?.userId).toBe("near");
    expect(notifArgs?.recipientRole).toBe("seeker");
    expect(notifArgs?.data).toMatchObject({
      jobId: "job",
      role: "seeker",
      context: "work",
    });
  });
  it("never substitutes missing work coordinates with an area-name match", async () => {
    const { env } = setup([[candidate("missing", { latitude: null, longitude: null })]]);
    expect(await matchAndNotifyNearbyWorkers(job, env)).toBe(0);
  });
  it("ranks eligible candidates from later pages before limiting recipients", async () => {
    const first = Array.from({ length: 200 }, (_, i) => candidate(`a${String(i).padStart(3, "0")}`, { latitude: 17.48, hasCategoryProfile: 0 }));
    const { env, all } = setup([first, [candidate("z-best")]]);
    expect(await matchAndNotifyNearbyWorkers(job, env)).toBe(25);
    expect(all).toHaveBeenCalledTimes(2);
    expect(vi.mocked(createNotification).mock.calls[0]?.[1].userId).toBe("z-best");
  });
  it("sends one alert when multiple service bases belong to a user", async () => {
    const { env } = setup([[candidate("same", { baseKey: "S:1" }), candidate("same", { baseKey: "S:2" })]]);
    expect(await matchAndNotifyNearbyWorkers(job, env)).toBe(1);
  });
  it("uses explicit work preferences and actual service schema, never browsing history", async () => {
    const { env, prepare } = setup([[]]);
    await matchAndNotifyNearbyWorkers(job, env);
    const sql = prepare.mock.calls[0]?.[0] as string;
    expect(sql).toContain("worker_location_preferences");
    expect(sql).not.toContain("user_locations");
    expect(sql).not.toContain("saved_places");
    expect(sql).not.toContain("sp.status");
    expect(sql).not.toContain("sp.role_id");
  });
});
