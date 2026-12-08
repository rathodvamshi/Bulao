// No credentials or mutations: protected routes must reject anonymous requests.
const ALLOWED_HOSTS = new Set([
  "bulao-api-staging.codecheck369.workers.dev",
  "bulao-api-production.codecheck369.workers.dev",
]);
const base = new URL(process.argv[2] || "https://bulao-api-staging.codecheck369.workers.dev/api/v1");
if (base.protocol !== "https:" || !ALLOWED_HOSTS.has(base.hostname) || base.username || base.password || base.search || base.hash) {
  throw new Error(`Provide exact HTTPS API URL on an allowed Bulao host`);
}
const root = base.href.replace(/\/$/, "");
const routes = [
  ["GET", "/users/me/location"], ["PUT", "/users/me/location"],
  ["GET", "/users/me/locations"], ["POST", "/users/me/locations"],
  ["PATCH", "/users/me/locations/release-probe"], ["DELETE", "/users/me/locations/release-probe"],
  ["GET", "/search?q=Hyderabad"],
  ["GET", "/users/me/work-area"], ["PUT", "/users/me/work-area"],
];
async function request(method, path) {
  const response = await fetch(root + path, { method, redirect: "error", signal: AbortSignal.timeout(15000), headers: { Accept: "application/json" } });
  return { response, body: await response.json() };
}
const { response, body } = await request("GET", "/health/location");
if (!response.ok || body.data?.status !== "ready" || body.data?.contractVersion !== 3) {
  throw new Error(`Location schema/contract is not ready (HTTP ${response.status}). Apply migrations before releasing the client.`);
}
if (process.env.EXPECTED_REVISION && body.data?.revision !== process.env.EXPECTED_REVISION) {
  throw new Error("Deployed Worker revision does not match the release commit.");
}
for (const [method, path] of routes) {
  const { response, body } = await request(method, path);
  if (response.status !== 401 || body.error?.code !== "AUTH_REQUIRED") {
    throw new Error(`${method} ${path}: expected AUTH_REQUIRED/401, got ${response.status}. Route missing or protection changed.`);
  }
  console.log(`${method} ${path}: route present, authentication enforced`);
}
console.log("Location contract v3 and database schema ready. Authenticated save behavior requires a separate signed-in check.");
