import fs from "node:fs";
import path from "node:path";
import { homePaths } from "./paths.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function withHomeLock<T>(fn: () => Promise<T> | T, env: NodeJS.ProcessEnv = process.env): Promise<T> {
  const paths = homePaths(env);
  fs.mkdirSync(paths.home, { recursive: true });
  const started = Date.now();
  while (true) {
    try {
      fs.mkdirSync(paths.lockDir);
      fs.writeFileSync(path.join(paths.lockDir, "pid"), String(process.pid), "utf8");
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "EEXIST") throw error;
      try {
        const owner = Number(fs.readFileSync(path.join(paths.lockDir, "pid"), "utf8"));
        const age = Date.now() - fs.statSync(paths.lockDir).mtimeMs;
        if ((owner && !pidAlive(owner)) || age > 30000) {
          fs.rmSync(paths.lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {
        // Lock disappeared between checks.
      }
      if (Date.now() - started > 15000) {
        throw new Error("BotBridge could not lock the mailbox folder. Another copy may be stuck.");
      }
      await sleep(40);
    }
  }

  try {
    return await fn();
  } finally {
    fs.rmSync(paths.lockDir, { recursive: true, force: true });
  }
}
