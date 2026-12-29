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
