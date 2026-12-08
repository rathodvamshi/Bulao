import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { sendOtp, verifyOtp, runLocationTests } from "./verify-location-flow.mjs";

const rl = readline.createInterface({ input, output });

/**
 * Reads user input silently without echoing characters to stdout.
 * Guarantees that sensitive values (such as OTPs) are not visible on screen.
 */
function readSilent(promptText) {
  return new Promise((resolve) => {
    output.write(promptText);

    if (!input.isTTY) {
      // Non-interactive fallback (e.g. piped input)
      rl.question("").then(resolve);
      return;
    }

    let buf = "";
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");

    const onData = (char) => {
      if (char === "\n" || char === "\r" || char === "\u0004") {
        input.setRawMode(false);
        input.pause();
        input.removeListener("data", onData);
        output.write("\n");
        resolve(buf.trim());
      } else if (char === "\u0003") {
        // Ctrl+C
        input.setRawMode(false);
        input.pause();
        input.removeListener("data", onData);
        output.write("\nAborted.\n");
        process.exit(1);
      } else if (char === "\b" || char === "\x7f") {
        // Backspace
        buf = buf.slice(0, -1);
      } else {
        buf += char;
      }
    };

    input.on("data", onData);
  });
}

try {
  console.log("==================================================================");
  console.log("Bulao Staging Authenticated Location Verification");
  console.log("Target: https://bulao-api-staging.codecheck369.workers.dev");
  console.log("==================================================================");
  console.log("\nCAUTION: The test sequence will overwrite saved addresses and");
  console.log("exercise 5-address eviction and replace work-area preferences on the signed-in account.\n");

  const confirmation = await rl.question(
    'Type "DISPOSABLE" to confirm this is a dedicated throwaway test account: '
  );

  if (confirmation.trim() !== "DISPOSABLE") {
    console.error('\nABORTED: Explicit confirmation "DISPOSABLE" was not provided.');
    process.exit(1);
  }

  let phone = process.argv[2];
  if (!phone) {
    phone = await rl.question("\nEnter 10-digit mobile number: ");
  }
  phone = phone.trim().replace(/\D/g, "");
  if (phone.length === 12 && phone.startsWith("91")) phone = phone.slice(2);
  if (phone.length !== 10) {
    console.error("Please enter a valid 10-digit mobile number.");
    process.exit(1);
  }

  console.log("\nDispatching OTP via staging API...");
  const otpRes = await sendOtp(phone);
  console.log("OTP dispatched successfully.");

  // Silent OTP entry - input is not echoed to terminal
  const code = await readSilent("Enter the 4-digit OTP code (input hidden): ");
  if (!code || code.length !== 4 || !/^\d{4}$/.test(code)) {
    console.error("Invalid OTP format. Must be 4 digits.");
    process.exit(1);
  }

  console.log("Verifying OTP...");
  const authData = await verifyOtp(phone, otpRes.requestId, code);
  console.log("Authenticated successfully.");

  const results = await runLocationTests(authData.token, { confirmedDisposable: true });
  const allPassed = results.every((r) => r.passed);
  console.log("\n==================================================================");
  console.log(allPassed ? "AUTHENTICATED STAGING TESTS COMPLETED SUCCESSFULLY!" : "FAILURES DETECTED IN AUTHENTICATED TESTS.");
  console.log("==================================================================");
  process.exit(allPassed ? 0 : 1);
} catch (err) {
  console.error("\nExecution failed:", err.message);
  process.exit(1);
} finally {
  rl.close();
}
