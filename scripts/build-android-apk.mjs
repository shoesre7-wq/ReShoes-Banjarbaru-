import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const ANDROID_DIR = path.join(ROOT_DIR, 'android');
const ASSETS_DIR = path.join(ANDROID_DIR, 'app', 'src', 'main', 'assets');
const RES_DIR = path.join(ANDROID_DIR, 'app', 'src', 'main', 'res');
const LOGO_PATH = path.join(ROOT_DIR, 'public', 'images', 'reshoes-logo.png');

const args = process.argv.slice(2);

function hasFlag(flag) {
  return args.includes(flag);
}

function getArgValue(flag) {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

const skipWebBuild = hasFlag('--skip-web-build');
const prepareOnly = hasFlag('--prepare-only') || hasFlag('--sync-assets-only');
const includeRelease = hasFlag('--release');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
const versionName = getArgValue('--version-name') || pkg.version || '1.0.0';
const rawVersionCode =
  getArgValue('--version-code') || process.env.GITHUB_RUN_NUMBER || '1';
const parsedVersionCode = Number.parseInt(rawVersionCode, 10);
const versionCode = Number.isFinite(parsedVersionCode) && parsedVersionCode > 0 ? parsedVersionCode : 1;
const releaseTag = getArgValue('--tag') || `v${versionName}`;
const distDir = path.resolve(ROOT_DIR, getArgValue('--dist-dir') || 'dist');
const outApkArg = getArgValue('--out-apk');
const outDirArg = getArgValue('--out-dir');
const outApkPath = outApkArg ? path.resolve(ROOT_DIR, outApkArg) : null;
const outDir = path.resolve(ROOT_DIR, outDirArg || 'release-assets');

if (!process.env.ANDROID_HOME && process.env.ANDROID_SDK_ROOT) {
  process.env.ANDROID_HOME = process.env.ANDROID_SDK_ROOT;
} else if (process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT) {
  process.env.ANDROID_SDK_ROOT = process.env.ANDROID_HOME;
}

function runCommand(cmd, cmdArgs, cwd) {
  const result = spawnSync(cmd, cmdArgs, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: process.env,
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status}): ${cmd} ${cmdArgs.join(' ')}`);
  }
}

if (!skipWebBuild) {
  console.log('Building web bundle for Android WebView shell...');
  runCommand('npm', ['run', 'build'], ROOT_DIR);
}

if (!fs.existsSync(distDir) || !fs.existsSync(path.join(distDir, 'index.html'))) {
  throw new Error(`Web bundle not found at ${distDir}. Run "npm run build" first.`);
}

console.log(`Syncing web assets from ${distDir} to android/app/src/main/assets...`);
fs.rmSync(ASSETS_DIR, { recursive: true, force: true });
fs.mkdirSync(ASSETS_DIR, { recursive: true });
fs.cpSync(distDir, ASSETS_DIR, { recursive: true });

if (fs.existsSync(LOGO_PATH)) {
  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  for (const density of densities) {
    const mipmapDir = path.join(RES_DIR, `mipmap-${density}`);
    fs.mkdirSync(mipmapDir, { recursive: true });
    fs.copyFileSync(LOGO_PATH, path.join(mipmapDir, 'ic_launcher.png'));
  }
  console.log('Synced launcher icons from public/images/reshoes-logo.png.');
} else {
  console.warn('Warning: public/images/reshoes-logo.png not found; skipping mipmap icon sync.');
}

if (prepareOnly) {
  console.log(
    `Prepared Android shell assets at ${ASSETS_DIR} (versionName=${versionName}, versionCode=${versionCode}).`
  );
  process.exit(0);
}

function resolveGradleCommand() {
  const localWrapper = path.join(
    ANDROID_DIR,
    process.platform === 'win32' ? 'gradlew.bat' : 'gradlew'
  );
  if (fs.existsSync(localWrapper)) {
    return localWrapper;
  }
  try {
    execFileSync('gradle', ['--version'], { stdio: 'ignore' });
    return 'gradle';
  } catch {
    throw new Error(
      'Gradle is not installed in this environment. Install JDK 17, Android SDK 35, and Gradle (or run via GitHub Actions) to compile the binary APK.'
    );
  }
}

const gradleCmd = resolveGradleCommand();
const keystorePath = (process.env.ANDROID_KEYSTORE_PATH || '').trim();
const hasSignedRelease = keystorePath !== '' && fs.existsSync(keystorePath);

const gradleTasks = ['assembleDebug'];
if (hasSignedRelease || includeRelease) {
  gradleTasks.push('assembleRelease');
}

console.log(
  `Running Gradle (${gradleTasks.join(', ')}) for versionName=${versionName}, versionCode=${versionCode}...`
);
runCommand(
  gradleCmd,
  [
    ...gradleTasks,
    '--no-daemon',
    '--stacktrace',
    `-PversionName=${versionName}`,
    `-PversionCode=${versionCode}`,
  ],
  ANDROID_DIR
);

function findFirstApk(dirPath) {
  if (!fs.existsSync(dirPath)) return null;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    if (entry.isFile() && entry.name.endsWith('.apk')) {
      return full;
    }
  }
  return null;
}

const debugApk = findFirstApk(path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'debug'));
const releaseApk = findFirstApk(path.join(ANDROID_DIR, 'app', 'build', 'outputs', 'apk', 'release'));

if (!debugApk && !releaseApk) {
  throw new Error('Gradle completed without producing an APK file.');
}

const primarySourceApk = hasSignedRelease && releaseApk ? releaseApk : (debugApk || releaseApk);

if (outApkPath && primarySourceApk) {
  fs.mkdirSync(path.dirname(outApkPath), { recursive: true });
  fs.copyFileSync(primarySourceApk, outApkPath);
  console.log(`Copied Android APK -> ${outApkPath}`);
}

if (!outApkPath || outDirArg) {
  fs.mkdirSync(outDir, { recursive: true });
  if (hasSignedRelease && releaseApk) {
    const primaryOut = path.join(outDir, `reshoes-technician-${releaseTag}.apk`);
    fs.copyFileSync(releaseApk, primaryOut);
    console.log(`Copied signed release APK -> ${primaryOut}`);
    if (debugApk) {
      const debugOut = path.join(outDir, `reshoes-technician-${releaseTag}-debug.apk`);
      fs.copyFileSync(debugApk, debugOut);
      console.log(`Copied debug APK -> ${debugOut}`);
    }
  } else {
    if (debugApk) {
      const primaryOut = path.join(outDir, `reshoes-technician-${releaseTag}.apk`);
      fs.copyFileSync(debugApk, primaryOut);
      console.log(`Copied installable debug APK -> ${primaryOut}`);
    }
    if (releaseApk) {
      const unsignedOut = path.join(outDir, `reshoes-technician-${releaseTag}-release-unsigned.apk`);
      fs.copyFileSync(releaseApk, unsignedOut);
      console.log(`Copied unsigned release APK -> ${unsignedOut}`);
    }
  }
}
