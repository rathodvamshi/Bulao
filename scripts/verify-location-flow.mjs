// Authenticated test script for location save, deduplication, and LRU replacement.
const ALLOWED_STAGING_HOST = "bulao-api-staging.codecheck369.workers.dev";
const base = new URL(process.env.STAGING_API || process.argv[2] || `https://${ALLOWED_STAGING_HOST}/api/v1`);

// Guard: Require HTTPS and exact approved staging hostname. No localhost or wildcards.
if (base.protocol !== "https:") {
  throw new Error(`REFUSED: Must use HTTPS protocol. Got: ${base.protocol}`);
}
if (base.hostname !== ALLOWED_STAGING_HOST) {
  throw new Error(`REFUSED: Host "${base.hostname}" is not authorized. Target must match exact staging host "${ALLOWED_STAGING_HOST}".`);
}
if (base.username || base.password || base.search || base.hash) {
  throw new Error("REFUSED: URL must not contain credentials, query parameters, or hash fragments.");
}

const root = base.href.replace(/\/$/, "");

export async function request(method, path, body, token) {
  const headers = { "Content-Type": "application/json", "Accept": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const response = await fetch(root + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error", // Strictly reject redirects
    signal: AbortSignal.timeout(15000),
  });
  const data = await response.json();
  return { response, data };
}

export async function sendOtp(phone) {
  const { response, data } = await request("POST", "/auth/send-otp", { phone });
  if (!response.ok) {
    throw new Error(`Send OTP failed (HTTP ${response.status}): ${data.error?.message || "OTP dispatch rejected."}`);
  }
  return data.data; // { requestId, attemptsRemaining, nextResendAfter }
}

export async function verifyOtp(phone, requestId, otp) {
  const { response, data } = await request("POST", "/auth/verify-otp", { phone, requestId, otp });
  if (!response.ok) {
    throw new Error(`Verify OTP failed (HTTP ${response.status}): ${data.error?.message || "Invalid or expired OTP."}`);
  }
  return data.data; // { token, user }
}

export async function runLocationTests(token, options = {}) {
  if (options.confirmedDisposable !== true) {
    throw new Error("REFUSED: Explicit confirmation that the account is disposable is required before running address-replacement tests.");
  }

  console.log("\n==================================================================");
  console.log("CONFIRMED: Executing on dedicated disposable staging account.");
  console.log("Target: https://" + ALLOWED_STAGING_HOST);
  console.log("==================================================================\n");

  const results = [];

  const record = (name, passed, details) => {
    results.push({ name, passed, details });
    console.log(`${passed ? "✓ PASS" : "✗ FAIL"}: ${name}`);
    if (details) console.log(`   ${details}`);
  };

  const testAddresses = {
    A: { area: "Madhapur", address: "Plot 101, Kavuri Hills, Madhapur, Hyderabad, Telangana 500081", latitude: 17.4399, longitude: 78.3908 },
    B: { area: "Gachibowli", address: "Plot 202, Telecom Nagar, Gachibowli, Hyderabad, Telangana 500032", latitude: 17.4401, longitude: 78.3489 },
    C: { area: "Kondapur", address: "Plot 303, Silpa Park, Kondapur, Hyderabad, Telangana 500084", latitude: 17.4699, longitude: 78.3578 },
    D: { area: "Hitec City", address: "Plot 404, Cyber Towers, Hitec City, Hyderabad, Telangana 500081", latitude: 17.4504, longitude: 78.3808 },
    E: { area: "Jubilee Hills", address: "Road 36, Jubilee Hills, Hyderabad, Telangana 500033", latitude: 17.4319, longitude: 78.4073 },
    F: { area: "Banjara Hills", address: "Road 12, Banjara Hills, Hyderabad, Telangana 500034", latitude: 17.4156, longitude: 78.4357 },
  };

  try {
    // 1. Save A & verify active location
    console.log("1. Saving location A via PUT /users/me/location...");
    const resA = await request("PUT", "/users/me/location", testAddresses.A, token);
    if (!resA.response.ok) {
      record("Save location A", false, `HTTP ${resA.response.status}: ${resA.data.error?.message || "Failed"}`);
      return results;
    }
    const currentA = await request("GET", "/users/me/location", null, token);
    const saveAPassed = currentA.response.ok && currentA.data.data?.location?.address === testAddresses.A.address;
    record("Save location A & verify active location", saveAPassed, `Active location confirmed: ${saveAPassed}`);

    // 2. Duplicate prevention
    console.log("\n2. Testing duplicate prevention by re-saving A with whitespace/case variations...");
    const variantA = {
      ...testAddresses.A,
      address: `  ${testAddresses.A.address.toLowerCase()}  `,
    };
    const resA2 = await request("PUT", "/users/me/location", variantA, token);
    const countA = (resA2.data.data?.locations || []).filter((p) =>
      p.address.trim().toLowerCase() === testAddresses.A.address.trim().toLowerCase()
    ).length;
    record("Duplicate prevention on repeated save", countA === 1, `Saved copies found: ${countA} (expected: 1)`);

    // 3. Fill capacity with B, C, D, E (total 5 distinct locations)
    console.log("\n3. Adding distinct locations B, C, D, E to reach 5-item capacity...");
    for (const key of ["B", "C", "D", "E"]) {
      const res = await request("PUT", "/users/me/location", testAddresses[key], token);
      if (!res.response.ok) throw new Error(`Failed saving ${key}: HTTP ${res.response.status}`);
    }

    const resBeforeF = await request("GET", "/users/me/locations", null, token);
    const placesBeforeF = resBeforeF.data.data?.locations || [];
    record("Capacity reaches 5 locations", placesBeforeF.length === 5, `Total saved items: ${placesBeforeF.length} (expected: 5)`);

    // 4. Re-select A to refresh its recency
    console.log("\n4. Re-selecting address A to refresh its usage order...");
    const refreshed = await request("PUT", "/users/me/location", testAddresses.A, token);
    if (!refreshed.response.ok) throw new Error("Could not refresh A recency");

    // 5. Save F (6th distinct address)
    console.log("\n5. Saving address F (triggering LRU eviction)...");
    const resF = await request("PUT", "/users/me/location", testAddresses.F, token);
    const placesAfterF = resF.data.data?.locations || [];

    const hasF = placesAfterF.some((p) => p.address === testAddresses.F.address);
    const hasA = placesAfterF.some((p) => p.address === testAddresses.A.address);
    const hasB = placesAfterF.some((p) => p.address === testAddresses.B.address);
    const countTotal = placesAfterF.length;

    console.log(`\nCurrent saved locations list (count=${countTotal}):`);
    placesAfterF.forEach((p, idx) => console.log(`   ${idx + 1}. [${p.area}] ${p.address}`));

    const lruPassed = countTotal === 5 && hasF && hasA && !hasB;
    record(
      "LRU Eviction (B evicted, A and F retained, capacity strictly 5)",
      lruPassed,
      `hasF=${hasF}, hasA=${hasA}, hasB=${hasB} (expected false), total=${countTotal}`
    );

    // Confirm two different pins in the same named area are not collapsed.
    const shifted = { ...testAddresses.A, latitude: testAddresses.A.latitude + 0.01,
      source: "manual", capturedAt: Date.now(), city: "Hyderabad" };
    const moved = await request("PUT", "/users/me/location", shifted, token);
    const sameAddressPins = (moved.data.data?.locations ?? []).filter((p) => p.address === testAddresses.A.address);
    record("Same address label preserves different pins", moved.response.ok && sameAddressPins.length === 2);
    record("Location source retained", moved.data.data?.location?.source === "manual");

    const work = { ...testAddresses.C, radiusKm: 5, enabled: false };
    const savedWork = await request("PUT", "/users/me/work-area", work, token);
    const browse = await request("PUT", "/users/me/location", testAddresses.F, token);
    const workAfter = await request("GET", "/users/me/work-area", null, token);
    record("Browsing does not move work base or re-enable paused alerts",
      savedWork.response.ok && browse.response.ok && workAfter.response.ok &&
      workAfter.data.data?.workArea?.latitude === work.latitude &&
      workAfter.data.data?.workArea?.longitude === work.longitude &&
      workAfter.data.data?.workArea?.radiusKm === 5 && workAfter.data.data?.workArea?.enabled === false);
    const invalidRadius = await request("PUT", "/users/me/work-area", { ...work, radiusKm: 100 }, token);
    record("Rejects unsupported travel radius", invalidRadius.response.status === 400);

  } catch (err) {
    record("Authenticated flow test execution", false, err.message);
  }

  return results;
}
