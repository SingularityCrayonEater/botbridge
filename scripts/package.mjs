import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fetchOfficialNode } from "./fetch-node.mjs";

const root = process.cwd();
const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const platform = process.platform;

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

/** The Mac icon and window, as an app that has no Dock icon. */
function buildMacApp(stage) {
  const contents = path.join(stage, "BotBridge.app", "Contents");
  fs.mkdirSync(path.join(contents, "MacOS"), { recursive: true });
  fs.writeFileSync(
    path.join(contents, "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>BotBridge</string>
  <key>CFBundleIdentifier</key><string>com.botbridge.app</string>
  <key>CFBundleExecutable</key><string>BotBridge</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${version.split("-")[0]}</string>
  <key>CFBundleVersion</key><string>${version.split("-")[0]}</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
`,
  );
  const arch = process.arch === "arm64" ? "arm64" : "x86_64";
  run("swiftc", ["-O", "-target", `${arch}-apple-macos13.0`, path.join(root, "helpers", "macos", "BotBridgeApp.swift"), "-o", path.join(contents, "MacOS", "BotBridge")]);
  run("codesign", ["--force", "--sign", "-", path.join(stage, "BotBridge.app")]);
}

async function stagePayload(stage) {
  fs.rmSync(stage, { recursive: true, force: true });
  fs.mkdirSync(path.join(stage, "app"), { recursive: true });
  copyFile(path.join(root, "dist", "botbridge.cjs"), path.join(stage, "app", "botbridge.cjs"));
  const nodeName = platform === "win32" ? "node.exe" : "node";
  // The official Node, so the installer works on computers other than this one.
  await fetchOfficialNode(path.join(stage, nodeName));
  copyTree(path.join(root, "helpers"), path.join(stage, "helpers"));
  copyTree(path.join(root, "compat"), path.join(stage, "compat"));
  copyFile(path.join(root, "config.example.json"), path.join(stage, "config.example.json"));
  copyFile(path.join(root, "LICENSE"), path.join(stage, "LICENSE"));
}

function copyTree(from, to) {
  if (!fs.existsSync(from)) return;
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dest = path.join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dest);
    else copyFile(src, dest);
  }
}

function run(command, args, opts = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...opts });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

if (!fs.existsSync(path.join(root, "dist", "botbridge.cjs"))) {
  throw new Error("Run npm run build before packaging.");
}

if (platform === "linux") {
  const out = path.join(root, "dist", "linux");
  const stage = path.join(out, "payload");
  fs.mkdirSync(out, { recursive: true });
  await stagePayload(stage);
  copyFile(path.join(root, "packaging", "linux", "install.sh"), path.join(out, "install.sh"));
  fs.chmodSync(path.join(out, "install.sh"), 0o755);
  copyFile(path.join(root, "packaging", "linux", "install.sh"), path.join(stage, "install.sh"));
  run("tar", ["-czf", path.join(out, "botbridge-linux-x64.tar.gz"), "-C", stage, "."]);
  run("bash", [path.join(root, "packaging", "linux", "build-deb.sh"), stage, out, version]);
  console.log(`Linux packages written to ${out}`);
} else if (platform === "darwin") {
  const out = path.join(root, "dist", "macos");
  const stage = path.join(out, "payload");
  fs.mkdirSync(out, { recursive: true });
  await stagePayload(stage);
  buildMacApp(stage);
  const helperSrc = path.join(root, "helpers", "macos", "edge-window.swift");
  const helperOut = path.join(stage, "helpers", "macos", "edge-window");
  const compiled = spawnSync("swiftc", ["-O", helperSrc, "-o", helperOut], { stdio: "inherit" });
  if (compiled.status !== 0) {
    console.warn("Swift helper was not compiled. The optional Edge snapshot can compile it later.");
  }
  copyFile(path.join(root, "packaging", "macos", "install.sh"), path.join(out, "install.sh"));
  fs.chmodSync(path.join(out, "install.sh"), 0o755);
  run("bash", [path.join(root, "packaging", "macos", "build-pkg.sh"), stage, out, version]);
  console.log(`macOS packages written to ${out}`);
} else if (platform === "win32") {
  const out = path.join(root, "dist", "windows");
  const stage = path.join(out, "payload");
  fs.mkdirSync(out, { recursive: true });
  await stagePayload(stage);
  copyFile(path.join(root, "packaging", "windows", "install.ps1"), path.join(out, "install.ps1"));
  copyFile(path.join(root, "packaging", "windows", "install.ps1"), path.join(stage, "install.ps1"));
  const built = spawnSync(
    "powershell",
    ["-ExecutionPolicy", "Bypass", "-File", path.join(root, "packaging", "windows", "build-installer.ps1"), stage, out, version],
    { stdio: "inherit" },
  );
  if (built.status !== 0) {
    console.warn("Windows .exe installer was not built. install.ps1 is still available.");
  }
  console.log(`Windows packages written to ${out}`);
} else {
  throw new Error(`No packager for ${platform} yet. The code is structured so another platform adapter can be added.`);
}

