import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { homePaths } from "./paths.js";
import { ensureWindowToken } from "./secrets.js";

/** The Mac menu bar app, when it is installed next to BotBridge or in Applications. */
export function macApp(): string | undefined {
  if (process.platform !== "darwin") return undefined;
  const beside = process.argv[1] ? path.join(path.dirname(fs.realpathSync(process.argv[1])), "..", "BotBridge.app") : "";
  return [beside, "/Applications/BotBridge.app"].find((item) => item && fs.existsSync(item));
}

export function launch(command: string, args: string[]): void {
  const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
  child.on("error", () => undefined);
  child.unref();
}

/** An address that opens the window once, within a minute. */
export async function windowAddress(env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const paths = homePaths(env);
  const token = ensureWindowToken(env);
  for (let tries = 0; tries < 50; tries += 1) {
    try {
      const { port } = JSON.parse(fs.readFileSync(paths.runtime, "utf8")) as { port: number };
      const response = await fetch(`http://127.0.0.1:${port}/api/ticket`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
      if (response.ok) return `http://127.0.0.1:${port}/app#${((await response.json()) as { code: string }).code}`;
    } catch {
      // Still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error("BotBridge did not start. Try: botbridge start");
}

export async function openWindow(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const app = macApp();
  if (app) return launch("open", [app]);
  const address = await windowAddress(env);
  if (process.platform === "darwin") launch("open", [address]);
  else if (process.platform === "win32") launch("rundll32", ["url.dll,FileProtocolHandler", address]);
  else launch("xdg-open", [address]);
}
