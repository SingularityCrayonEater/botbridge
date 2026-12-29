import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../config.js";
import { homePaths } from "../paths.js";

export interface SnapshotResult {
  ok: boolean;
  path?: string;
  detail: string;
}

function installRoot(): string {
  const entry = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : process.cwd();
  // Packaged layout keeps the bundle in <root>/app or <root>/dist.
  if (path.basename(entry) === "app" || path.basename(entry) === "dist") return path.dirname(entry);
  return entry;
}

function helperCandidates(): string[] {
  const root = installRoot();
  return [
    path.join(root, "helpers", "macos", "edge-window"),
    path.join(process.cwd(), "helpers", "macos", "edge-window"),
    path.join(homePaths().home, "helpers", "edge-window"),
  ];
}

function sourceCandidates(): string[] {
  const root = installRoot();
  return [
    path.join(root, "helpers", "macos", "edge-window.swift"),
    path.join(process.cwd(), "helpers", "macos", "edge-window.swift"),
  ];
}

function ensureHelper(): string | undefined {
  for (const candidate of helperCandidates()) {
    if (fs.existsSync(candidate)) return candidate;
  }
  if (process.platform !== "darwin") return undefined;
  const source = sourceCandidates().find((candidate) => fs.existsSync(candidate));
  if (!source) return undefined;
  const output = path.join(homePaths().home, "helpers", "edge-window");
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const compiled = spawnSync("swiftc", ["-O", source, "-o", output], { encoding: "utf8" });
  if (compiled.status !== 0) return undefined;
  return output;
}

export function edgeSnapshotEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return process.platform === "darwin" && loadConfig(env).plugins.edgeSnapshot.enabled;
}

export function captureFrontEdgeWindow(env: NodeJS.ProcessEnv = process.env): SnapshotResult {
  if (process.platform !== "darwin") {
    return { ok: false, detail: "The Edge window snapshot is only available on a Mac." };
  }
  if (!loadConfig(env).plugins.edgeSnapshot.enabled) {
    return { ok: false, detail: "The Edge snapshot plugin is off. Turn it on only if you trust the AI that will ask for it." };
  }
  const helper = ensureHelper();
  if (!helper) {
    return { ok: false, detail: "The Edge window helper is not installed." };
  }
  const found = spawnSync(helper, [], { encoding: "utf8" });
  const windowId = (found.stdout || "").trim();
  if (found.status !== 0 || !/^\d+$/.test(windowId)) {
    return { ok: false, detail: "No front Microsoft Edge window was found. BotBridge does not fall back to a whole-screen capture." };
  }
  const outDir = path.join(homePaths(env).home, "snapshots");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `edge-${Date.now()}.png`);
  const shot = spawnSync("screencapture", ["-x", "-o", "-l", windowId, outFile], { encoding: "utf8" });
  if (shot.status !== 0 || !fs.existsSync(outFile)) {
    return { ok: false, detail: "The Edge window was found, but the silent capture failed." };
  }
  return { ok: true, path: outFile, detail: "Captured the front Microsoft Edge window." };
}
