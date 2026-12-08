const path = require('path');
const os = require('os');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');
const config = getDefaultConfig(projectRoot);

function resolvePkg(name, fromDir) {
  try {
    return path.dirname(require.resolve(`${name}/package.json`, { paths: [fromDir] }));
  } catch {
    return null;
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function blockDir(dirPath) {
  // Anchor at the start of the path so Metro rejects non-matching paths in O(1)
  // without quadratic backtracking across deep pnpm paths.
  // Keep empty RegExp flags so Metro can combine all blockList patterns.
  const resolved = path.resolve(dirPath);
  const escaped = escapeRegExp(resolved)
    .replace(/\\\\/g, '[/\\\\]')
    .replace(/^([a-zA-Z]):/, (_, d) => `[${d.toLowerCase()}${d.toUpperCase()}]:`);
  return new RegExp(`^${escaped}(?:[/\\\\]|$)`);
}

const runtimeDir = resolvePkg('@expo/metro-runtime', projectRoot);
const whatwgFetchDir = runtimeDir ? resolvePkg('whatwg-fetch', runtimeDir) : null;
const cssInteropDir = resolvePkg('react-native-css-interop', projectRoot);
const svgDir = resolvePkg('react-native-svg', projectRoot);
const whatwgFetchEntry = whatwgFetchDir && runtimeDir
  ? require.resolve('whatwg-fetch', { paths: [runtimeDir] })
  : null;
const cssInteropJsxRuntimeEntry = cssInteropDir
  ? require.resolve('react-native-css-interop/jsx-runtime', { paths: [projectRoot] })
  : null;
const svgEntry = svgDir
  ? require.resolve('react-native-svg', { paths: [projectRoot] })
  : null;

// Metro 0.83 on Windows can read these pnpm junctions' package.json files but
// misses the target files. Watch only those two package roots and resolve them
// directly; exclude backend so Metro doesn't crawl server files.
const backendDir = path.resolve(workspaceRoot, 'backend').toLowerCase();
const baseWatchFolders = (config.watchFolders || []).filter(
  (folder) => path.resolve(folder).toLowerCase() !== backendDir
);
config.watchFolders = Array.from(
  new Set([...baseWatchFolders, ...[whatwgFetchDir, cssInteropDir, svgDir].filter(Boolean)])
);

// Optimize worker threads for faster builds on multi-core systems
config.maxWorkers = Math.min(8, Math.max(2, Math.floor(os.cpus().length - 1)));

// Turbocharge bundling: inline requires delays loading modules until needed (50%+ startup speed boost)
config.transformer = {
  ...config.transformer,
  getTransformOptions: async () => ({
    transform: {
      experimentalImportSupport: false,
      inlineRequires: true,
    },
  }),
};

const defaultBlockList = Array.isArray(config.resolver.blockList)
  ? config.resolver.blockList
  : config.resolver.blockList
    ? [config.resolver.blockList]
    : [];

config.resolver.blockList = [
  ...defaultBlockList,
  blockDir(path.join(workspaceRoot, 'backend')),
  blockDir(path.join(workspaceRoot, '.git')),
  blockDir(path.join(workspaceRoot, '.pnpm-store')),
  blockDir(path.join(workspaceRoot, 'Bulao_design')),
  blockDir(path.join(workspaceRoot, 'docs')),
  blockDir(path.join(workspaceRoot, 'dist')),
  blockDir(path.join(workspaceRoot, 'tmp')),
  blockDir(path.join(workspaceRoot, 'output')),
  blockDir(path.join(workspaceRoot, '.idea')),
  blockDir(path.join(workspaceRoot, '.vscode')),
  blockDir(path.join(workspaceRoot, 'scripts')),
  blockDir(path.join(projectRoot, 'android')),
  blockDir(path.join(projectRoot, 'ios')),
  blockDir(path.join(projectRoot, 'dist')),
  blockDir(path.join(projectRoot, 'dist-posting')),
  blockDir(path.join(projectRoot, 'dist-provider')),
];

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const physicalEntry = moduleName === 'whatwg-fetch'
    ? whatwgFetchEntry
    : moduleName === 'react-native-css-interop/jsx-runtime'
      ? cssInteropJsxRuntimeEntry
      : moduleName === 'react-native-svg'
        ? svgEntry
        : null;
  if (physicalEntry) return { type: 'sourceFile', filePath: physicalEntry };
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = withNativeWind(config, {
  input: path.resolve(projectRoot, 'global.css'),
  configPath: path.resolve(projectRoot, 'tailwind.config.js'),
});
