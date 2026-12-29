import fs from "node:fs";
import { ensureHome, loadConfig } from "./config.js";
import { startHttpServer, type HttpHandle } from "./http.js";
import { logLine } from "./log.js";
import { syncAllMailboxes } from "./mailbox.js";
import { homePaths } from "./paths.js";
import { launch, macApp } from "./open.js";
import { getPlatform } from "./platform/index.js";
import { autostartOptions } from "./launch.js";

export async function runDaemon(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  ensureHome(env);
  const paths = homePaths(env);

  if (fs.existsSync(paths.pidFile)) {
    const existing = Number(fs.readFileSync(paths.pidFile, "utf8"));
    if (existing && existing !== process.pid && pidAlive(existing)) {
      logLine(`daemon already running as pid ${existing}`, env);
      return;
    }
  }

  fs.writeFileSync(paths.pidFile, String(process.pid), "utf8");
  const http = await startHttpServer(env, () => {
    // The person disconnected BotBridge: let the reply go out, then stop for good.
    setTimeout(() => {
      void getPlatform(env)
        .uninstallAutostart(autostartOptions(env))
        .finally(() => process.exit(0));
    }, 500);
  });
  fs.writeFileSync(
    paths.runtime,
    `${JSON.stringify({ pid: process.pid, host: "127.0.0.1", port: http.port, mcp: `http://127.0.0.1:${http.port}/mcp` }, null, 2)}\n`,
    "utf8",
  );
  logLine(`daemon started pid ${process.pid}`, env);
  const app = macApp();
  if (app && loadConfig(env).tray.enabled && !env.CI) launch("open", ["-g", app, "--args", "--background"]);

  const watcher = fs.watch(paths.home, { persistent: true }, (_event, filename) => {
    if (!filename || !filename.toString().startsWith("to-") || !filename.toString().endsWith(".md")) return;
    void syncAllMailboxes(env).catch((error) => {
      logLine(`mailbox sync failed: ${error instanceof Error ? error.message : "unknown"}`, env);
    });
  });

  const shutdown = async () => {
    watcher.close();
    await closeQuietly(http);
    try {
      if (fs.existsSync(paths.pidFile) && fs.readFileSync(paths.pidFile, "utf8").trim() === String(process.pid)) {
        fs.rmSync(paths.pidFile, { force: true });
      }
    } catch {
      // Ignore shutdown races.
    }
    logLine("daemon stopped", env);
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function closeQuietly(http: HttpHandle): Promise<void> {
  try {
    await http.close();
  } catch {
    // Already closed.
  }
}

export function daemonRunning(env: NodeJS.ProcessEnv = process.env): boolean {
  const paths = homePaths(env);
  if (!fs.existsSync(paths.pidFile)) return false;
  const pid = Number(fs.readFileSync(paths.pidFile, "utf8"));
  return Boolean(pid && pidAlive(pid));
}
