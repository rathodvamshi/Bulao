import { readFileSync } from "node:fs";
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const requireMatch = (file, pattern, message) => {
  if (!pattern.test(read(file))) throw new Error(message);
};
for (const file of ["backend/migrations/0034_app_feedback.sql", "backend/migrations/0035_job_reposts.sql", "backend/migrations/0036_location_history.sql", "mobile/app/work-area.tsx", "scripts/check-location-release.mjs"]) read(file);
requireMatch("backend/src/app.ts", /app\.route\("\/api\/v1", locations\)/, "Location router must be mounted at /api/v1");
requireMatch("backend/src/app.ts", /allowMethods:\s*\[[^\]]*"PUT"/, "CORS PUT is required");
requireMatch("backend/src/modules/users/locations.ts", /contractVersion: 3/, "Location contract v3 is required");
requireMatch("backend/src/modules/users/locations.ts", /locations\.put\("\/users\/me\/work-area"/, "Work-area endpoint missing");
requireMatch("backend/migrations/0037_location_context.sql", /CREATE TABLE worker_location_preferences/, "Work preferences migration missing");
requireMatch("backend/migrations/0037_location_context.sql", /round\(latitude,5\)/, "Pin-aware saved-place identity missing");
requireMatch("backend/migrations/0037_location_context.sql", /CREATE UNIQUE INDEX user_locations_pin_identity/, "Expansion index missing");
if (/DROP INDEX/.test(read("backend/migrations/0037_location_context.sql"))) throw new Error("Expansion must remain compatible with the running v2 Worker");
requireMatch("backend/postdeploy/location-pin-identity.sql", /DROP INDEX IF EXISTS user_locations_address_identity/, "Post-deployment identity cleanup missing");
read("scripts/check-location-revision.mjs");
requireMatch("backend/src/modules/jobs/matcher.ts", /from "@bulao\/domain"/, "Matcher must use shared distance calculation");
console.log("Location implementation preflight passed; runtime behavior is covered separately.");
