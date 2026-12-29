import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import { homePaths } from "./paths.js";

function ensureToken(file: string, env: NodeJS.ProcessEnv): string {
  fs.mkdirSync(homePaths(env).secretsDir, { recursive: true, mode: 0o700 });
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
  const token = randomBytes(24).toString("hex");
  fs.writeFileSync(file, `${token}\n`, { encoding: "utf8", mode: 0o600 });
  return token;
}

export function ensureHttpToken(env: NodeJS.ProcessEnv = process.env): string {
  return ensureToken(homePaths(env).httpToken, env);
}

/** Opens the BotBridge window. Never given to an AI. */
export function ensureWindowToken(env: NodeJS.ProcessEnv = process.env): string {
  return ensureToken(homePaths(env).windowToken, env);
}

/** Each AI has its own HTTP token, so the token says who is calling. */
export function agentHttpToken(agentId: string, env: NodeJS.ProcessEnv = process.env): string {
  return createHmac("sha256", ensureHttpToken(env)).update(agentId).digest("hex");
}

export function sameSecret(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
