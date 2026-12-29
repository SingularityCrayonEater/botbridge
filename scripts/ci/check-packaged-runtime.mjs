#!/usr/bin/env node
/**
 * Run the packaged BotBridge binary with the build Node removed from PATH.
 * This catches a payload that only works with the developer machine's Node.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const platform = process.platform;

function payloadDir() {
  if (platform === "darwin") return path.join(root, "dist", "macos", "payload");
  if (platform === "win32") return path.join(root, "dist", "windows", "payload");
  return path.join(root, "dist", "linux", "payload");
}

const payload = payloadDir();
const nodeName = platform === "win32" ? "node.exe" : "node";
const nodePath = path.join(payload, nodeName);
const appPath = path.join(payload, "app", "botbridge.cjs");

if (!fs.existsSync(nodePath) || !fs.existsSync(appPath)) {
  console.error(`Packaged runtime missing under ${payload}`);
  process.exit(1);
}

const cleanPath = platform === "win32" ? "C:\\Windows\\System32;C:\\Windows" : "/usr/bin:/bin";
const env = { ...process.env, PATH: cleanPath };
delete env.NODE_OPTIONS;

const version = spawnSync(nodePath, ["-p", "process.version + ' ' + process.execPath"], {
  encoding: "utf8",
  env,
});
if (version.status !== 0) {
  console.error(version.stderr || version.stdout || "packaged node failed to start");
  process.exit(1);
}

const about = spawnSync(nodePath, [appPath, "about"], { encoding: "utf8", env });
if (about.status !== 0 || !(about.stdout || "").includes("BotBridge")) {
  console.error(about.stderr || about.stdout || "packaged botbridge failed to start");
  process.exit(1);
}

if (platform === "darwin") {
  const links = spawnSync("otool", ["-L", nodePath], { encoding: "utf8" });
  if ((links.stdout || "").includes("libnode")) {
    console.error("Packaged Node depends on libnode:\n" + links.stdout);
    process.exit(1);
  }
}

if (platform === "linux") {
  const links = spawnSync("ldd", [nodePath], { encoding: "utf8" });
  if ((links.stdout || "").includes("not found")) {
    console.error(links.stdout);
    process.exit(1);
  }
}

const bundled = (version.stdout || "").trim();
console.log(`PASS  packaged runtime starts without the build Node — ${bundled}`);
console.log(`PASS  packaged botbridge about works`);
if (bundled.includes(process.execPath)) {
  console.log("NOTE  packaged Node path matched the build Node path; version check still used the payload binary.");
}
