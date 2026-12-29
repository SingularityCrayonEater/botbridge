import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureAgent } from "../src/mailbox.js";

export function tempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-"));
  process.env.BOTBRIDGE_HOME = dir;
  return dir;
}

/** A folder with two AIs in it. */
export function homeWithTwo(): string {
  const dir = tempHome();
  ensureAgent("marvin", "Marvin", "Claude Desktop");
  ensureAgent("data", "Data", "Grok Bot");
  return dir;
}

export function cleanHome(dir: string): void {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 });
  delete process.env.BOTBRIDGE_HOME;
}

/** Wait for BotBridge to finish closing, so it is not still writing when its folder is removed. */
export async function stopDaemon(daemon: ChildProcess | undefined): Promise<void> {
  if (!daemon || daemon.exitCode !== null || daemon.signalCode !== null) return;
  const gone = new Promise((resolve) => daemon.once("exit", resolve));
  daemon.kill("SIGTERM");
  await gone;
}
