// Read-only deployment guard, usable while the old identity index still exists.
const ALLOWED_HOSTS = new Set([
  "bulao-api-staging.codecheck369.workers.dev",
  "bulao-api-production.codecheck369.workers.dev",
]);
const revision = process.env.EXPECTED_REVISION;
if (!revision || !/^[a-f0-9]{40}$/.test(revision)) throw new Error("Expected full release commit SHA");
const base = new URL(process.argv[2] || "https://bulao-api-staging.codecheck369.workers.dev/api/v1");
if (base.protocol !== "https:" || !ALLOWED_HOSTS.has(base.hostname) || base.username || base.password || base.search || base.hash) {
  throw new Error("Provide exact HTTPS API URL on an allowed Bulao host");
}
const response = await fetch(`${base.href.replace(/\/$/, "")}/health/location`, {
  redirect: "error", signal: AbortSignal.timeout(15000),
});
if (![200, 503].includes(response.status) || response.headers.get("X-Location-Contract") !== "3" || response.headers.get("X-Location-Revision") !== revision) {
  throw new Error("New Worker not confirmed. Keep the compatibility index; do not contract the schema.");
}
console.log("Release revision confirmed; pin identity contraction may proceed.");
