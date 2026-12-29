import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/** Official Node.js runtime bundled into installers. Not the developer machine's Node. */
export const BUNDLED_NODE_VERSION = "22.24.0";

export function nodeDistTarget(platform = process.platform, arch = process.arch) {
  const os = platform === "win32" ? "win" : platform === "darwin" ? "darwin" : platform === "linux" ? "linux" : null;
  const cpu = arch === "arm64" ? "arm64" : arch === "x64" ? "x64" : null;
  if (!os || !cpu) {
    throw new Error(`No official Node.js build is defined for ${platform}/${arch}.`);
  }
  const folder = `node-v${BUNDLED_NODE_VERSION}-${os}-${cpu}`;
  const archive = os === "win" ? `${folder}.zip` : `${folder}.tar.gz`;
  return { os, cpu, folder, archive };
}

export async function fetchOfficialNode(destFile, platform = process.platform, arch = process.arch) {
  const target = nodeDistTarget(platform, arch);
  const cacheDir = path.join(process.cwd(), "dist", "runtime-cache");
  fs.mkdirSync(cacheDir, { recursive: true });
  const archivePath = path.join(cacheDir, target.archive);
  const base = `https://nodejs.org/dist/v${BUNDLED_NODE_VERSION}`;

  if (!fs.existsSync(archivePath)) {
    await download(`${base}/${target.archive}`, archivePath);
  }
  const sums = await downloadText(`${base}/SHASUMS256.txt`);
  const expected = sums
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .find((parts) => parts[1] === target.archive)?.[0];
  if (!expected) throw new Error(`No checksum published for ${target.archive}`);
  const actual = createHash("sha256").update(fs.readFileSync(archivePath)).digest("hex");
  if (actual !== expected) {
    fs.rmSync(archivePath, { force: true });
    throw new Error(`Checksum mismatch for ${target.archive}`);
  }

  const extractDir = path.join(cacheDir, target.folder);
  fs.rmSync(extractDir, { recursive: true, force: true });
  fs.mkdirSync(extractDir, { recursive: true });
  if (target.os === "win") {
    const unzip = spawnSync("powershell", ["-NoProfile", "-Command", `Expand-Archive -Force -Path '${archivePath}' -DestinationPath '${cacheDir}'`], {
      stdio: "inherit",
    });
    if (unzip.status !== 0) throw new Error("Could not extract the Windows Node.js archive.");
  } else {
    const untar = spawnSync("tar", ["-xzf", archivePath, "-C", cacheDir], { stdio: "inherit" });
    if (untar.status !== 0) throw new Error("Could not extract the Node.js archive.");
  }

  const binary = target.os === "win" ? path.join(extractDir, "node.exe") : path.join(extractDir, "bin", "node");
  if (!fs.existsSync(binary)) throw new Error(`Official Node.js binary missing at ${binary}`);
  fs.mkdirSync(path.dirname(destFile), { recursive: true });
  fs.copyFileSync(binary, destFile);
  if (target.os !== "win") fs.chmodSync(destFile, 0o755);
  return { version: BUNDLED_NODE_VERSION, archive: target.archive, binary: destFile };
}

async function download(url, dest) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed ${response.status} for ${url}`);
  fs.writeFileSync(dest, Buffer.from(await response.arrayBuffer()));
}

async function downloadText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Download failed ${response.status} for ${url}`);
  return response.text();
}
