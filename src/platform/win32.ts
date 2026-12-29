import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AutostartOptions, AutostartStatus, PlatformAdapter } from "./types.js";
import { ensureDir, run, writeFileAtomic } from "./shared.js";

const TASK_NAME = "BotBridge";

function startupVbs(userHome: string, env: NodeJS.ProcessEnv): string {
  const appData = env.APPDATA || path.join(userHome, "AppData", "Roaming");
  return path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "BotBridge.vbs");
}

function hiddenLauncher(userHome: string): string {
  return path.join(userHome, "BotBridge", "bin", "botbridge-hidden.vbs");
}

export function vbsBody(command: string, args: string[]): string {
  const quoted = [command, ...args].map((part) => `""${part.replaceAll('"', '""')}""`).join(" ")
    // Windows reads this file in an old text format, so spell out accents and other letters by number.
    .replace(/[^\x20-\x7e]/g, (letter) => `" & ChrW(${letter.charCodeAt(0)}) & "`);
  return `Set sh = CreateObject("Wscript.Shell")\r\nsh.Run "${quoted}", 0, False\r\n`;
}

export const win32: PlatformAdapter = {
  id: "win32",
  label: "Windows",
  userHome(env) {
    return env.USERPROFILE || env.HOME || os.homedir();
  },
  defaultHome(userHome) {
    return path.join(userHome, "BotBridge");
  },
  configDir(userHome, env) {
    return env.APPDATA || path.join(userHome, "AppData", "Roaming");
  },
  detectHints(userHome, env) {
    const local = env.LOCALAPPDATA || path.join(userHome, "AppData", "Local");
    return {
      applicationDirs: [local, env.ProgramFiles || "C:\\Program Files", path.join(local, "Programs")],
    };
  },
  async installAutostart(opts) {
    const launcher = hiddenLauncher(opts.userHome);
    ensureDir(path.dirname(launcher));
    writeFileAtomic(launcher, vbsBody(opts.command, opts.args));

    let scheduled = false;
    if (process.platform === "win32") {
      const created = run("schtasks", [
        "/Create",
        "/TN",
        TASK_NAME,
        "/SC",
        "ONLOGON",
        "/RL",
        "LIMITED",
        "/TR",
        `wscript.exe "${launcher}"`,
        "/F",
      ]);
      scheduled = created.status === 0;
    }

    const startup = startupVbs(opts.userHome, opts.env);
    ensureDir(path.dirname(startup));
    writeFileAtomic(startup, vbsBody(opts.command, opts.args));

    const status = await this.autostartStatus(opts);
    if (scheduled) {
      return { ...status, method: "Task Scheduler", registered: true };
    }
    return status;
  },
  async uninstallAutostart(opts) {
    if (process.platform === "win32") {
      run("schtasks", ["/Delete", "/TN", TASK_NAME, "/F"]);
    }
    fs.rmSync(startupVbs(opts.userHome, opts.env), { force: true });
    fs.rmSync(hiddenLauncher(opts.userHome), { force: true });
  },
  async autostartStatus(opts) {
    const startup = startupVbs(opts.userHome, opts.env);
    let scheduled = false;
    if (process.platform === "win32") {
      const query = run("schtasks", ["/Query", "/TN", TASK_NAME]);
      scheduled = query.status === 0;
    }
    const startupPresent = fs.existsSync(startup);
    const registered = scheduled || startupPresent;
    return {
      registered,
      method: scheduled ? "Task Scheduler" : "Startup folder",
      detail: registered
        ? scheduled
          ? "Task Scheduler logon task BotBridge"
          : startup
        : "Windows autostart is not installed",
    } satisfies AutostartStatus;
  },
};
