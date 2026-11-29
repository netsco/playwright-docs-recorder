/**
 * afterPack hook for electron-builder
 * Replaces the auto-detected node_modules with our production dependencies.
 *
 * With asar enabled: extracts the asar, replaces node_modules, repacks.
 * With asar disabled: replaces node_modules directly in the app directory.
 */

const fs = require('fs');
const path = require('path');

exports.default = async function(context) {
  const { appOutDir, packager, arch } = context;
  const platform = packager.platform.name;
  const useAsar = packager.config.asar !== false;

  // Determine the resources directory based on platform
  let resourcesDir;
  if (platform === 'mac') {
    const appName = packager.appInfo.productFilename;
    resourcesDir = path.join(appOutDir, `${appName}.app`, 'Contents', 'Resources');
  } else {
    resourcesDir = path.join(appOutDir, 'resources');
  }

  const sourceNodeModules = path.join(__dirname, '..', 'node_modules');

  console.log(`afterPack: Platform=${platform}, asar=${useAsar}, resourcesDir=${resourcesDir}`);

  if (useAsar) {
    await replaceInAsar(resourcesDir, sourceNodeModules, platform === 'mac' ? archName(arch) : null);
    if (platform === 'mac') {
      updateAsarIntegrity(path.join(resourcesDir, '..', 'Info.plist'), path.join(resourcesDir, 'app.asar'));
    }
  } else {
    replaceInAppDir(path.join(resourcesDir, 'app'), sourceNodeModules);
  }

  console.log('afterPack: Done');
};

// electron-builder's Arch enum: 0 ia32, 1 x64, 2 armv7l, 3 arm64, 4 universal.
function archName(arch) {
  return { 1: 'x64', 3: 'arm64' }[arch] || null;
}

/**
 * Release builds install sharp's native packages for both Mac architectures.
 * Keep only the ones matching this build so each DMG ships one set.
 */
function pruneOtherArchSharp(nodeModulesDir, keepArch) {
  const imgDir = path.join(nodeModulesDir, '@img');
  if (!keepArch || !fs.existsSync(imgDir)) return;
  for (const entry of fs.readdirSync(imgDir)) {
    const match = entry.match(/-darwin-(x64|arm64)$/);
    if (match && match[1] !== keepArch) {
      fs.rmSync(path.join(imgDir, entry), { recursive: true, force: true });
      console.log(`  Removed @img/${entry} (not ${keepArch})`);
    }
  }
  const kept = fs.readdirSync(imgDir).filter((e) => e.endsWith(`-darwin-${keepArch}`));
  if (kept.length === 0) {
    const message = `No sharp binaries for darwin-${keepArch}; screenshot editing will fail in this build. ` +
      `Install @img/sharp-darwin-${keepArch} and @img/sharp-libvips-darwin-${keepArch} before building.`;
    // Release builds must ship working binaries; local builds only warn.
    if (process.env.CI) throw new Error(message);
    console.warn(`  Warning: ${message}`);
  }
}

async function replaceInAsar(resourcesDir, sourceNodeModules, keepArch) {
  const asar = require('@electron/asar');
  const asarPath = path.join(resourcesDir, 'app.asar');
  const asarUnpackedDir = path.join(resourcesDir, 'app.asar.unpacked');
  const tempAppDir = path.join(resourcesDir, '_app_temp');

  if (!fs.existsSync(asarPath)) {
    console.log('afterPack: app.asar not found, skipping');
    return;
  }

  // Extract asar to temp directory
  console.log('  Extracting app.asar...');
  asar.extractAll(asarPath, tempAppDir);

  // Replace node_modules in extracted app
  const nodeModulesDir = path.join(tempAppDir, 'node_modules');
  if (fs.existsSync(nodeModulesDir)) {
    console.log('  Removing auto-detected node_modules...');
    fs.rmSync(nodeModulesDir, { recursive: true, force: true });
  }
  console.log('  Copying production dependencies...');
  copyRecursiveSync(sourceNodeModules, nodeModulesDir);
  pruneOtherArchSharp(nodeModulesDir, keepArch);

  // Remove old asar and unpacked directory
  fs.unlinkSync(asarPath);
  if (fs.existsSync(asarUnpackedDir)) {
    fs.rmSync(asarUnpackedDir, { recursive: true, force: true });
  }

  // Repack with native binaries unpacked
  console.log('  Repacking app.asar...');
  await asar.createPackageWithOptions(tempAppDir, asarPath, {
    unpack: '{*.node,*.dll,*.dylib,*.so}'
  });

  // Clean up temp directory
  fs.rmSync(tempAppDir, { recursive: true, force: true });
}

/**
 * electron-builder records the asar header hash in Info.plist before this hook
 * runs. Repacking changes the header, so refresh the hash (before signing) or
 * Electron's asar integrity check would reject the app if that fuse is enabled.
 */
function updateAsarIntegrity(infoPlistPath, asarPath) {
  const crypto = require('crypto');
  const { execFileSync } = require('child_process');
  const asar = require('@electron/asar');

  const { headerString } = asar.getRawHeader(asarPath);
  const hash = crypto.createHash('sha256').update(headerString).digest('hex');
  execFileSync('plutil', [
    '-replace', 'ElectronAsarIntegrity',
    '-json', JSON.stringify({ 'Resources/app.asar': { algorithm: 'SHA256', hash } }),
    infoPlistPath,
  ]);
  console.log(`  Updated ElectronAsarIntegrity hash: ${hash}`);
}

function replaceInAppDir(appDir, sourceNodeModules) {
  const nodeModulesDir = path.join(appDir, 'node_modules');

  console.log(`afterPack: appDir=${appDir}`);

  if (!fs.existsSync(appDir)) {
    console.log('afterPack: App directory not found, skipping');
    return;
  }

  console.log('afterPack: Replacing node_modules with production dependencies...');

  if (fs.existsSync(nodeModulesDir)) {
    console.log('  Removing auto-detected node_modules...');
    fs.rmSync(nodeModulesDir, { recursive: true, force: true });
  }

  console.log('  Copying production dependencies...');
  copyRecursiveSync(sourceNodeModules, nodeModulesDir);
}

function copyRecursiveSync(src, dest) {
  if (!fs.existsSync(src)) {
    console.warn(`  Warning: ${src} not found`);
    return;
  }

  // Resolve symlinks so no symlinks end up in the output
  const lstat = fs.lstatSync(src);
  if (lstat.isSymbolicLink()) {
    src = fs.realpathSync(src);
  }

  const stat = fs.statSync(src);

  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    const entries = fs.readdirSync(src);
    for (const entry of entries) {
      copyRecursiveSync(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}
