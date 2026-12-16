import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const failures = [];
const assert = (cond, msg) => {
  if (!cond) failures.push(msg);
};

function walkFiles(dir, exts) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (["node_modules", ".git", ".expo", "android", "ios", "dist"].includes(entry.name)) continue;
      out.push(...walkFiles(rel, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(rel);
    }
  }
  return out;
}

// 1. Secrets hygiene
const wrangler = read("backend/wrangler.toml");
assert(
  !/^\s*(MSG91_AUTH_KEY|MSG91_TOKEN_AUTH|CLOUDINARY_API_SECRET|AUTH_HASH_KEY|EXPO_PUSH_ACCESS_TOKEN|MSG91_WEBHOOK_SECRET)\s*=/m.test(wrangler),
  "backend/wrangler.toml must not contain plaintext secrets",
);
assert(read(".gitignore").includes("backend/secrets.json"), ".gitignore must exclude backend/secrets.json");

// 2. EAS production config isolation
for (const easFile of ["eas.json", "mobile/eas.json"]) {
  const eas = JSON.parse(read(easFile));
  const prodUrl = eas?.build?.production?.env?.EXPO_PUBLIC_API_BASE_URL || "";
  assert(
    prodUrl.startsWith("https://") && !prodUrl.includes("staging"),
    `${easFile} production EXPO_PUBLIC_API_BASE_URL must not point to staging (got: ${prodUrl})`,
  );
}

// 3. No dev/mock bypass via !== "production" in backend runtime
for (const file of walkFiles("backend/src", [".ts"])) {
  const src = read(file);
  assert(!/APP_ENV\s*!==\s*["']production["']/.test(src), `${file}: use explicit APP_ENV === "development", never !== "production"`);
}

// 4. Mobile must not call Nominatim directly or weaken WebView security
for (const file of [...walkFiles("mobile/app", [".ts", ".tsx"]), ...walkFiles("mobile/src", [".ts", ".tsx"])]) {
  const src = read(file);
  assert(!src.includes("nominatim.openstreetmap.org"), `${file}: mobile must not call Nominatim directly; use backend /search or /reverse-geocode`);
}
const universalMap = read("mobile/src/components/map/UniversalMap.tsx");
assert(!universalMap.includes('mixedContentMode="always"'), "UniversalMap must not enable mixedContentMode=\"always\"");
assert(!universalMap.includes('originWhitelist={["*"]}'), "UniversalMap must not allow wildcard originWhitelist");
assert(!universalMap.includes(".leaflet-control-attribution { display: none"), "UniversalMap must preserve map attribution");

// 5. Public active job helper consolidation & rateLimit expiry
const profilesSrc = read("backend/src/modules/profiles/routes.ts");
assert(profilesSrc.includes("fetchPublicActiveJobsForProvider"), "profiles/routes.ts must reuse fetchPublicActiveJobsForProvider");
const sessionSrc = read("backend/src/modules/auth/session.ts");
assert(sessionSrc.includes("expires_at"), "auth/session.ts rateLimit() must persist expires_at");

// 6. Unused risky packages & permissions
const mobilePkg = JSON.parse(read("mobile/package.json"));
assert(!mobilePkg.dependencies?.["@msg91comm/sendotp-react-native"], "Remove unused @msg91comm/sendotp-react-native from mobile/package.json");
const appConfig = read("mobile/app.config.js");
assert(!appConfig.includes("READ_EXTERNAL_STORAGE") && !appConfig.includes("WRITE_EXTERNAL_STORAGE"), "Remove deprecated Android external storage permissions from app.config.js");

// 7. Applicant phone privacy & logout QueryClient cache isolation
const jobsRoutesSrc = read("backend/src/modules/jobs/routes.ts");
assert(
  jobsRoutesSrc.includes("u.suspended=0 AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.user_id=i.owner_id AND b.target_id=i.worker_id) OR (b.user_id=i.worker_id AND b.target_id=i.owner_id)) THEN u.phone"),
  "jobs/routes.ts must enforce suspended=0 and blocks check before exposing applicant phone",
);
const rootLayoutSrc = read("mobile/app/_layout.tsx");
assert(
  rootLayoutSrc.includes("lastUserIdRef.current && lastUserIdRef.current !== currentUserId"),
  "mobile/app/_layout.tsx must clear QueryClient cache on logout as well as user switch",
);

if (failures.length) {
  console.error("Architecture safeguard failures:\n- " + failures.join("\n- "));
  process.exit(1);
}
console.log("Architecture safeguards passed.");
