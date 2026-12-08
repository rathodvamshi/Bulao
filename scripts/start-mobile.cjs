#!/usr/bin/env node
/**
 * Cross-platform Expo startup launcher for Bulao Mobile.
 * Automatically configures environment flags to prevent Node.js 22
 * `TypeError: fetch failed` / `Body is unusable` and EPERM crashes on startup,
 * and enables offline mode for local LAN dev so Expo Go never stalls on
 * interactive Expo account login / "Proceed anonymously" prompts.
 */
const path = require('path');
const fs = require('fs');

const extraArgs = process.argv.slice(2);
const usesTunnel = extraArgs.includes('--tunnel');
const hasHostArg = extraArgs.some((arg) =>
  arg === '--lan' ||
  arg === '--tunnel' ||
  arg === '--localhost' ||
  arg === '--offline' ||
  arg === '--host' ||
  arg.startsWith('--host=')
);
const hasPortArg = extraArgs.some(
  (arg) => arg === '--port' || arg.startsWith('--port=') || arg === '-p'
);
const hasClientArg = extraArgs.includes('--go') || extraArgs.includes('--dev-client');

process.env.EXPO_NO_DEPENDENCY_VALIDATION = '1';
process.env.EXPO_NO_TELEMETRY = '1';
if (!usesTunnel && !process.env.EXPO_OFFLINE) {
  process.env.EXPO_OFFLINE = '1';
}

// Point Expo's internal settings/cache inside the project's mobile directory to avoid EPERM on user home directory
const localExpoDir = path.resolve(__dirname, '../mobile/.expo');
if (!fs.existsSync(localExpoDir)) {
  fs.mkdirSync(localExpoDir, { recursive: true });
}
process.env.__UNSAFE_EXPO_HOME_DIRECTORY = localExpoDir;

const cliPath = path.resolve(__dirname, '../mobile/node_modules/expo/bin/cli');

process.argv = [
  process.argv[0],
  cliPath,
  'start',
  ...(hasHostArg ? [] : ['--lan']),
  ...(hasClientArg ? [] : ['--go']),
  ...(hasPortArg ? [] : ['--port', '8082']),
  ...extraArgs,
];

require(cliPath);
