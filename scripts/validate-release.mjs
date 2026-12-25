import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  releaseAssetNames,
  releaseChecksum,
  releasePackageNames,
  releasePackages,
} from "./release-assets.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rootPackage = readJson("package.json");
const clientPackage = readJson("apps/client/package.json");
const tauriConfig = readJson("apps/client/src-tauri/tauri.conf.json");
const androidClientConfig = readJson("apps/client/src-tauri/tauri.android-client.conf.json");
const androidAgentConfig = readJson("apps/client/src-tauri/tauri.android-agent.conf.json");
const androidAssetLinks = readJson("apps/client/public/.well-known/assetlinks.json");
const openApi = readJson("openapi/mimorii.openapi.json");
const clientCargo = readFile("apps/client/src-tauri/Cargo.toml");
const clientCargoLock = readFile("apps/client/src-tauri/Cargo.lock");
const agentCargo = readFile("apps/agent-desktop/Cargo.toml");
const agentCargoLock = readFile("apps/agent-desktop/Cargo.lock");
const agentUiCargo = readFile("apps/agent-desktop-ui/Cargo.toml");
const agentUiCargoLock = readFile("apps/agent-desktop-ui/Cargo.lock");
const mobileAgentCargo = readFile("apps/agent-mobile/Cargo.toml");
const mobileAgentCargoLock = readFile("apps/agent-mobile/Cargo.lock");
const pushCargo = readFile("apps/client/src-tauri/plugins/push/Cargo.toml");
const nativeSignInCargo = readFile("apps/client/src-tauri/plugins/native-sign-in/Cargo.toml");
const tauriEntryPoint = readFile("apps/client/src-tauri/src/lib.rs");
const clientEntryPoint = readFile("apps/client/src/main.tsx");
const agentEntryPoint = readFile("apps/client/src/agent-main.tsx");
const viteConfig = readFile("apps/client/vite.config.ts");
const defaultCapability = readJson("apps/client/src-tauri/capabilities/default.json");
const androidBuild = readFile("scripts/build-android-app.mjs");
const androidProjectConfiguration = readFile("scripts/configure-android-project.mjs");
const apiBootstrap = readFile("apps/api/src/bootstrap.ts");
const releaseWorkflow = readFile(".github/workflows/release.yml");
const distributionDocumentation = readFile("docs/release-distribution.md");
const androidDocumentation = readFile("docs/android-apps.md");
const versions = new Map([
  ["package.json", rootPackage.version],
  ["apps/api/package.json", readJson("apps/api/package.json").version],
  ["apps/client/package.json", clientPackage.version],
  ["packages/contracts/package.json", readJson("packages/contracts/package.json").version],
  ["packages/mcp-views/package.json", readJson("packages/mcp-views/package.json").version],
  ["packages/tracker/package.json", readJson("packages/tracker/package.json").version],
  ["apps/agent-desktop/Cargo.toml", cargoPackageValue(agentCargo, "version")],
  [
    "apps/agent-desktop/Cargo.lock#mimorii-agent-desktop",
    cargoLockPackageVersion(agentCargoLock, "mimorii-agent-desktop"),
  ],
  ["apps/agent-desktop-ui/Cargo.toml", cargoPackageValue(agentUiCargo, "version")],
  [
    "apps/agent-desktop-ui/Cargo.lock#mimorii-agent-desktop-ui",
    cargoLockPackageVersion(agentUiCargoLock, "mimorii-agent-desktop-ui"),
  ],
  ["apps/agent-mobile/Cargo.toml", cargoPackageValue(mobileAgentCargo, "version")],
  [
    "apps/agent-mobile/Cargo.lock#tauri-plugin-agent-mobile",
    cargoLockPackageVersion(mobileAgentCargoLock, "tauri-plugin-agent-mobile"),
  ],
  ["apps/client/src-tauri/Cargo.toml", cargoPackageValue(clientCargo, "version")],
  [
    "apps/client/src-tauri/Cargo.lock#mimorii-client",
    cargoLockPackageVersion(clientCargoLock, "mimorii-client"),
  ],
  [
    "apps/client/src-tauri/Cargo.lock#tauri-plugin-agent-mobile",
    cargoLockPackageVersion(clientCargoLock, "tauri-plugin-agent-mobile"),
  ],
  ["apps/client/src-tauri/plugins/push/Cargo.toml", cargoPackageValue(pushCargo, "version")],
  [
    "apps/client/src-tauri/Cargo.lock#tauri-plugin-push",
    cargoLockPackageVersion(clientCargoLock, "tauri-plugin-push"),
  ],
  [
    "apps/client/src-tauri/plugins/native-sign-in/Cargo.toml",
    cargoPackageValue(nativeSignInCargo, "version"),
  ],
  [
    "apps/client/src-tauri/Cargo.lock#tauri-plugin-native-sign-in",
    cargoLockPackageVersion(clientCargoLock, "tauri-plugin-native-sign-in"),
  ],
  ["apps/client/src-tauri/tauri.conf.json", tauriConfig.version],
  ["openapi/mimorii.openapi.json", openApi.info?.version],
]);
const versionValues = new Set(versions.values());

if (versionValues.size !== 1) {
  throw new Error(
    `Release versions must match:\n${[...versions].map(([path, version]) => `- ${path}: ${version}`).join("\n")}`
  );
}

const version = rootPackage.version;
const parsedVersion = parseSemver(version);
expectEqual(tauriConfig.productName, "Mimorii", "Tauri product name");
expectEqual(tauriConfig.mainBinaryName, "Mimorii", "Tauri main binary name");
expectEqual(tauriConfig.identifier, "app.mimorii.monitor", "Tauri application identifier");
expectEqual(tauriConfig.bundle?.android?.minSdkVersion, 24, "Android minimum SDK");
expectEqual(androidAgentConfig.productName, "Mimorii Agent", "Android agent product name");
expectEqual(
  androidAgentConfig.identifier,
  "app.mimorii.agent",
  "Android agent application identifier"
);
expectArrayEqual(
  tauriConfig.app?.security?.capabilities,
  ["default"],
  "Android client capabilities"
);
expectArrayEqual(defaultCapability.permissions, ["core:default"], "Shared application permissions");
if (
  !tauriConfig.app?.security?.csp?.includes("img-src 'self' asset: http://asset.localhost blob:")
) {
  throw new Error("Android Client CSP must allow authenticated blob image previews");
}
const androidClientCapability = androidClientConfig.app?.security?.capabilities?.[0];
expectEqual(
  androidClientCapability?.identifier,
  "android-client",
  "Android client capability identifier"
);
expectArrayEqual(
  androidClientCapability?.permissions,
  ["push:default", "native-sign-in:default", "pureportal-play-billing:default"],
  "Android client permissions"
);
const androidAgentCapability = androidAgentConfig.app?.security?.capabilities?.[0];
expectEqual(
  androidAgentConfig.app?.security?.capabilities?.length,
  1,
  "Android agent capability count"
);
expectEqual(
  androidAgentCapability?.identifier,
  "android-agent",
  "Android agent capability identifier"
);
expectArrayEqual(
  androidAgentCapability.permissions,
  [
    "agent-mobile:default",
    "barcode-scanner:allow-check-permissions",
    "barcode-scanner:allow-request-permissions",
    "barcode-scanner:allow-scan",
  ],
  "Android agent permissions"
);
expectArrayEqual(
  androidAssetLinks[0]?.relation,
  ["delegate_permission/common.get_login_creds"],
  "Android website credential relation"
);
expectEqual(
  androidAssetLinks[0]?.target?.namespace,
  "android_app",
  "Android website credential namespace"
);
expectEqual(
  androidAssetLinks[0]?.target?.package_name,
  "app.mimorii.monitor",
  "Android website credential package"
);
if (
  !androidAssetLinks[0]?.target?.sha256_cert_fingerprints?.[0]?.match(
    /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/
  )
) {
  throw new Error("Android website credential association needs a SHA-256 signing fingerprint");
}

for (const target of ["aarch64", "armv7", "x86_64"]) {
  if (!androidBuild.includes(`"${target}"`)) {
    throw new Error(`Android release command is missing the ${target} target`);
  }
}
if (androidBuild.includes('"i686"')) {
  throw new Error("Android release command must not include the redundant i686 target");
}
for (const feature of ["client-app", "mobile-agent"]) {
  if (!androidBuild.includes('"--features"') || !androidBuild.includes(`"${feature}"`)) {
    throw new Error(`Android build must enable the ${feature} Cargo feature`);
  }
}
if (!androidBuild.includes("VITE_MIMORII_ANDROID_PRODUCT: product")) {
  throw new Error("Android builds must identify the selected product to the web client");
}
for (const config of ["tauri.android-client.conf.json", "tauri.android-agent.conf.json"]) {
  if (!androidBuild.includes(config)) {
    throw new Error(`Android build is missing its target capability config: ${config}`);
  }
}
if (
  !viteConfig.includes('order: "pre"') ||
  !viteConfig.includes("/src/agent-main.tsx") ||
  !agentEntryPoint.includes('from "./agent-app"') ||
  clientEntryPoint.includes("AgentApp") ||
  /AuthProvider|BrowserRouter|PushEndpointSync/.test(agentEntryPoint)
) {
  throw new Error("Android Agent must use a frontend entry isolated from the Client");
}
for (const [fragment, label] of [
  ['.replace(/namespace = "[^"]+"/', "Gradle namespace"],
  ["configureJavaPackage(", "Java package"],
  ["`package ${product.applicationId}", "main activity package"],
]) {
  if (!androidProjectConfiguration.includes(fragment)) {
    throw new Error(`Android project configuration must switch the ${label}`);
  }
}
if (
  !androidProjectConfiguration.includes("configureForegroundServicePermission") ||
  !androidProjectConfiguration.includes("android.permission.FOREGROUND_SERVICE")
) {
  throw new Error("Android Agent must remove WorkManager's unused foreground-service permission");
}
if (
  !androidProjectConfiguration.includes("copyAndroidIcons") ||
  !androidProjectConfiguration.includes('"roundIcon", "@mipmap/ic_launcher_round"')
) {
  throw new Error("Android builds must install the Mimorii launcher icons");
}
if (
  !androidProjectConfiguration.includes("configureCredentialAssociation") ||
  !androidProjectConfiguration.includes("https://mimorii.app/.well-known/assetlinks.json")
) {
  throw new Error("Android Client must declare the Mimorii credential association");
}
if (
  !apiBootstrap.includes('"/.well-known"') ||
  !apiBootstrap.includes('join(clientRoot, ".well-known")')
) {
  throw new Error("The website must serve Android credential association files");
}
for (const buildGeneratedFile of ["tauri.settings.gradle", "tauri.build.gradle.kts"]) {
  if (androidProjectConfiguration.includes(buildGeneratedFile)) {
    throw new Error(
      `Android initialization must not depend on build-generated ${buildGeneratedFile}`
    );
  }
}

for (const [label, command, expected] of [
  [
    "Android initialization",
    rootPackage.scripts?.["tauri:android:init"] ?? "",
    "node scripts/configure-android-project.mjs client",
  ],
  [
    "Android client build",
    rootPackage.scripts?.["tauri:android:client:build"] ?? "",
    "node scripts/build-android-app.mjs client",
  ],
  [
    "Android client signing",
    rootPackage.scripts?.["tauri:android:client:sign"] ?? "",
    "node scripts/sign-android-apk.mjs client",
  ],
  [
    "Android agent build",
    rootPackage.scripts?.["tauri:android:agent:build"] ?? "",
    "node scripts/build-android-app.mjs agent",
  ],
  [
    "Android agent signing",
    rootPackage.scripts?.["tauri:android:agent:sign"] ?? "",
    "node scripts/sign-android-apk.mjs agent",
  ],
]) {
  if (!command.includes(expected)) {
    throw new Error(`${label} must run ${expected}`);
  }
}

for (const scriptName of Object.keys(rootPackage.scripts ?? {})) {
  if (/^tauri:(?:ubuntu|windows)(?::|$)/.test(scriptName)) {
    throw new Error(`Obsolete desktop client release script remains: ${scriptName}`);
  }
}
for (const relativePath of [
  "scripts/build-ubuntu-client.mjs",
  "scripts/build-windows-client.mjs",
  "scripts/stage-ubuntu-installer.mjs",
  "scripts/stage-windows-installers.mjs",
  "apps/client/src-tauri/tauri.windows.conf.json",
]) {
  if (existsSync(join(repoRoot, relativePath))) {
    throw new Error(`Obsolete desktop client release path remains: ${relativePath}`);
  }
}

if (
  !clientCargo.includes(
    'tauri-plugin-agent-mobile = { path = "../../agent-mobile", optional = true }'
  ) ||
  cargoFeature(clientCargo, "mobile-agent") !==
    "dep:tauri-plugin-agent-mobile,dep:tauri-plugin-barcode-scanner" ||
  !clientCargo.includes('tauri-plugin-barcode-scanner = { version = "2.4", optional = true }') ||
  cargoFeature(clientCargo, "client-app") !==
    "dep:tauri-plugin-push,dep:tauri-plugin-native-sign-in,dep:pureportal-billing,dep:tauri-plugin-pureportal-play-billing" ||
  !clientCargo.includes('tauri-plugin-push = { path = "plugins/push", optional = true }') ||
  !clientCargo.includes(
    'tauri-plugin-native-sign-in = { path = "plugins/native-sign-in", optional = true }'
  )
) {
  throw new Error("Android Client and Agent native plugins must use separate Cargo features");
}
if (
  !tauriEntryPoint.includes('#[cfg(feature = "mobile-agent")]') ||
  !tauriEntryPoint.includes("builder.plugin(tauri_plugin_agent_mobile::init())") ||
  !tauriEntryPoint.includes("builder.plugin(tauri_plugin_barcode_scanner::init())") ||
  !tauriEntryPoint.includes('#[cfg(feature = "client-app")]') ||
  !tauriEntryPoint.includes("builder.plugin(tauri_plugin_push::init())") ||
  !tauriEntryPoint.includes("builder.plugin(tauri_plugin_native_sign_in::init())")
) {
  throw new Error("Android Client and Agent must initialize only their native plugin");
}

if (new Set(releaseAssetNames).size !== releaseAssetNames.length) {
  throw new Error("Release asset filenames must be unique");
}
for (const name of releaseAssetNames) {
  if (/v?\d+\.\d+\.\d+/i.test(name)) {
    throw new Error(`Release asset filename must be versionless: ${name}`);
  }
}
for (const reference of [
  "v2.tauri.app/develop/plugins/develop-mobile",
  "developer.android.com/develop/background-work/background-tasks/persistent",
  "developer.android.com/about/versions/15/behavior-changes-all",
]) {
  if (!androidDocumentation.includes(reference)) {
    throw new Error(`Android architecture documentation is missing ${reference}`);
  }
}
if (releasePackages.androidAgent === releasePackages.androidClient) {
  throw new Error("Android agent and client filenames must be distinct");
}
if (!releasePackages.linuxAgent.includes("ubuntu-debian")) {
  throw new Error("Linux agent filename must identify Ubuntu and Debian support");
}
if (!releasePackages.windowsAgent.endsWith(".msi")) {
  throw new Error("Windows agent releases must use the MSI installer");
}
if (!releasePackageNames.every((name) => name.startsWith("mimorii-"))) {
  throw new Error("Every release package must identify the Mimorii product");
}
if (!releaseChecksum.includes("sha256")) {
  throw new Error("The release checksum manifest must identify its digest algorithm");
}
for (const command of ["name linuxAgent", "name windowsAgent", "prepare release-assets"]) {
  if (!releaseWorkflow.includes(`release-assets.mjs ${command}`)) {
    throw new Error(`Release workflow must run release-assets.mjs ${command}`);
  }
}
if (!releaseWorkflow.includes('gh release delete-asset "$RELEASE_TAG"')) {
  throw new Error("Release updates must remove obsolete GitHub assets");
}
for (const requirement of [
  "musl-tools",
  "--target x86_64-unknown-linux-musl",
  "target/x86_64-unknown-linux-musl/release/mimorii-agent-desktop",
]) {
  if (!releaseWorkflow.includes(requirement)) {
    throw new Error(`Ubuntu/Debian agent build is missing ${requirement}`);
  }
}
for (const obsolete of [
  "-setup.exe",
  "mimorii-agent-windows-x64.zip",
  "ubuntu_client_artifacts",
  "windows_client_artifacts",
]) {
  if (releaseWorkflow.includes(obsolete)) {
    throw new Error(`Release workflow still references an obsolete client asset: ${obsolete}`);
  }
}
if (!releaseWorkflow.includes("build-windows-agent-installer.mjs")) {
  throw new Error("Windows installer release is missing build-windows-agent-installer.mjs");
}
const latestReleaseBase = "https://github.com/pureportal/mimorii/releases/latest/download";
for (const name of releaseAssetNames) {
  if (!distributionDocumentation.includes(`${latestReleaseBase}/${name}`)) {
    throw new Error(`Release documentation is missing the stable download URL for ${name}`);
  }
}

const trackedAndroidFiles = git(["ls-files", "--", "apps/client/src-tauri/gen/android"]);
if (trackedAndroidFiles) {
  throw new Error("Generated Android files must not be tracked by Git");
}
if (!readFile(".gitignore").split(/\r?\n/).includes("apps/client/src-tauri/gen/")) {
  throw new Error(".gitignore must exclude the generated Tauri mobile project");
}

const baseSha = argumentValue("--base");
const headSha = git(["rev-parse", "HEAD"]);
const tag = `v${version}`;
const tagCommit = optionalGit(["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]);
let release = false;
let previousVersion = null;

if (baseSha && !/^0{40}$/.test(baseSha)) {
  if (!/^[0-9a-f]{40}$/i.test(baseSha)) {
    throw new Error(`Release base must be a full commit SHA: ${baseSha}`);
  }
  previousVersion = JSON.parse(git(["show", `${baseSha}:package.json`])).version;
  const comparison = compareSemver(parsedVersion, parseSemver(previousVersion));
  if (version !== previousVersion && comparison <= 0) {
    throw new Error(`Project version must increase from ${previousVersion}; received ${version}`);
  }
  release = comparison > 0 || tagCommit === null;
}

if (release) {
  if (tagCommit && tagCommit !== headSha) {
    throw new Error(`Tag ${tag} already points to ${tagCommit}, not ${headSha}`);
  }
}

writeOutputs({
  prerelease: String(parsedVersion.prerelease.length > 0),
  release: String(release),
  sha: headSha,
  tag,
  version,
});

if (previousVersion === null) {
  console.log(`Release configuration is valid for v${version}`);
} else if (release && version === previousVersion) {
  console.log(`Release v${version} remains untagged; publishing will be retried`);
} else if (release) {
  console.log(`Release v${version} detected from v${previousVersion}`);
} else {
  console.log(`Project version remains v${version}; publishing is skipped`);
}

function argumentValue(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  const value = process.argv[index + 1]?.trim();
  if (!value) throw new Error(`${name} requires a value`);
  return value;
}

function readFile(relativePath) {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

function readJson(relativePath) {
  return JSON.parse(readFile(relativePath));
}

function cargoPackageValue(manifest, name) {
  const packageHeader = manifest.match(/^\[package\]\s*$/m);
  if (packageHeader?.index === undefined) throw new Error("Cargo package section is missing");
  const packageContent = manifest.slice(packageHeader.index + packageHeader[0].length);
  const nextSectionOffset = packageContent.search(/^\[/m);
  const packageSection = packageContent.slice(
    0,
    nextSectionOffset === -1 ? packageContent.length : nextSectionOffset
  );
  const value = packageSection.match(new RegExp(`^${name}\\s*=\\s*"([^"]+)"`, "m"))?.[1];
  if (!value) throw new Error(`Cargo package field is missing: ${name}`);
  return value;
}

function cargoFeature(manifest, name) {
  const match = manifest.match(new RegExp(`^${name}\\s*=\\s*\\[([^\\]]*)\\]`, "m"));
  return match ? [...match[1].matchAll(/"([^"]+)"/g)].map((entry) => entry[1]).join(",") : null;
}

function cargoLockPackageVersion(lockFile, packageName) {
  const packageSection = lockFile
    .split(/^\[\[package\]\]\s*$/m)
    .find((section) => section.match(/^name\s*=\s*"([^"]+)"/m)?.[1] === packageName);
  if (!packageSection) throw new Error(`Cargo lock package is missing: ${packageName}`);
  const packageVersion = packageSection.match(/^version\s*=\s*"([^"]+)"/m)?.[1];
  if (!packageVersion) throw new Error(`Cargo lock package version is missing: ${packageName}`);
  return packageVersion;
}

function parseSemver(value) {
  if (typeof value !== "string") throw new Error(`Release version must be a string: ${value}`);
  if (value.includes("+")) {
    throw new Error("Release versions cannot contain build metadata because they are image tags");
  }
  const match = value.match(
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/
  );
  if (!match) throw new Error(`Release version is not valid semantic versioning: ${value}`);
  const prerelease = match[4]?.split(".") ?? [];
  for (const identifier of prerelease) {
    if (/^\d+$/.test(identifier) && identifier.length > 1 && identifier.startsWith("0")) {
      throw new Error(`Numeric prerelease identifiers cannot contain leading zeroes: ${value}`);
    }
  }
  return {
    major: BigInt(match[1]),
    minor: BigInt(match[2]),
    patch: BigInt(match[3]),
    prerelease,
  };
}

function compareSemver(left, right) {
  for (const field of ["major", "minor", "patch"]) {
    if (left[field] > right[field]) return 1;
    if (left[field] < right[field]) return -1;
  }
  if (left.prerelease.length === 0 && right.prerelease.length > 0) return 1;
  if (left.prerelease.length > 0 && right.prerelease.length === 0) return -1;
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const leftIdentifier = left.prerelease[index];
    const rightIdentifier = right.prerelease[index];
    if (leftIdentifier === undefined) return -1;
    if (rightIdentifier === undefined) return 1;
    if (leftIdentifier === rightIdentifier) continue;
    const leftNumeric = /^\d+$/.test(leftIdentifier);
    const rightNumeric = /^\d+$/.test(rightIdentifier);
    if (leftNumeric && rightNumeric) {
      return BigInt(leftIdentifier) > BigInt(rightIdentifier) ? 1 : -1;
    }
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return leftIdentifier > rightIdentifier ? 1 : -1;
  }
  return 0;
}

function git(args) {
  return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
}

function optionalGit(args) {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status === 0) return result.stdout.trim();
  if (result.status === 128) return null;
  throw new Error(result.stderr.trim() || `git exited with status ${result.status}`);
}

function expectEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(
      `${label} must be ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`
    );
  }
}

function expectArrayEqual(actual, expected, label) {
  if (!Array.isArray(actual) || JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `${label} must be ${JSON.stringify(expected)}, received ${JSON.stringify(actual)}`
    );
  }
}

function writeOutputs(outputs) {
  const githubOutput = process.env.GITHUB_OUTPUT?.trim();
  if (!githubOutput) return;
  appendFileSync(
    githubOutput,
    Object.entries(outputs)
      .map(([name, value]) => `${name}=${value}`)
      .join("\n") + "\n"
  );
}
