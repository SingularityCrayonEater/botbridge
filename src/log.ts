import fs from "node:fs";
import path from "node:path";
import { homePaths } from "./paths.js";

const SECRETISH = /(bearer\s+)[^\s]+/gi;

export function redact(text: string): string {
  return text.replace(SECRETISH, "$1[redacted]");
}

export function logLine(message: string, env: NodeJS.ProcessEnv = process.env): void {
  const paths = homePaths(env);
  fs.mkdirSync(paths.logDir, { recursive: true });
  const line = `${new Date().toISOString()} ${redact(message)}\n`;
  fs.appendFileSync(paths.logFile, line, { encoding: "utf8" });
}

export function appendMessageLog(entry: string, env: NodeJS.ProcessEnv = process.env): void {
  const paths = homePaths(env);
  fs.mkdirSync(path.dirname(paths.messageLog), { recursive: true });
  fs.appendFileSync(paths.messageLog, entry, { encoding: "utf8" });
}
