import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AutostartOptions, AutostartStatus, PlatformAdapter } from "./types.js";
import { ensureDir, run, writeFileAtomic } from "./shared.js";

function systemdUnit(userHome: string, env: NodeJS.ProcessEnv): string {
  const config = env.XDG_CONFIG_HOME || path.join(userHome, ".config");
  return path.join(config, "systemd", "user", "botbridge.service");
}

function xdgAutostart(userHome: string, env: NodeJS.ProcessEnv): string {
  const config = env.XDG_CONFIG_HOME || path.join(userHome, ".config");
  return path.join(config, "autostart", "botbridge.desktop");
}

function unitBody(opts: AutostartOptions): string {
  const exec = [opts.command, ...opts.args].map(shellQuote).join(" ");
  return `[Unit]
Description=BotBridge local AI post office
After=default.target

[Service]
Type=simple
ExecStart=${exec}
Restart=on-failure
RestartSec=3
StandardOutput=append:${opts.logFile}
StandardError=append:${opts.logFile}

[Install]
WantedBy=default.target
`;
}

function desktopBody(opts: AutostartOptions): string {
  const exec = [opts.command, ...opts.args].map(desktopQuote).join(" ");
  return `[Desktop Entry]
Type=Application
Name=BotBridge
Comment=Local post office for AI assistants
Exec=${exec}
Terminal=false
NoDisplay=true
X-GNOME-Autostart-enabled=true
`;
}

function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(value)) return value;
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

function desktopQuote(value: string): string {
  if (!/[\s"]/.test(value)) return value;
  return `"${value.replaceAll('"', '\\"')}"`;
}

function userSystemdAvailable(): boolean {
  if (process.platform !== "linux") return false;
  const result = run("systemctl", ["--user", "show-environment"]);
  return result.status === 0;
}

export const linux: PlatformAdapter = {
  id: "linux",
  label: "Linux",
  userHome(env) {
    return env.HOME || os.homedir();
  },
  defaultHome(userHome) {
    return path.join(userHome, "BotBridge");
  },
  configDir(userHome, env) {
    return env.XDG_CONFIG_HOME || path.join(userHome, ".config");
  },
  detectHints(userHome) {
    return {
      applicationDirs: ["/usr/bin", "/usr/local/bin", path.join(userHome, ".local", "bin"), "/opt"],
    };
  },
  async installAutostart(opts) {
    ensureDir(path.dirname(opts.logFile));
    const unit = systemdUnit(opts.userHome, opts.env);
    ensureDir(path.dirname(unit));
    writeFileAtomic(unit, unitBody(opts));

    let systemdEnabled = false;
    if (userSystemdAvailable()) {
      run("systemctl", ["--user", "daemon-reload"]);
      const enabled = run("systemctl", ["--user", "enable", "--now", "botbridge.service"]);
      systemdEnabled = enabled.status === 0;
    }

    if (!systemdEnabled) {
      const desktop = xdgAutostart(opts.userHome, opts.env);
      ensureDir(path.dirname(desktop));
      writeFileAtomic(desktop, desktopBody(opts));
    }

    return this.autostartStatus(opts);
  },
  async uninstallAutostart(opts) {
    if (userSystemdAvailable()) {
      run("systemctl", ["--user", "disable", "--now", "botbridge.service"]);
    }
    fs.rmSync(systemdUnit(opts.userHome, opts.env), { force: true });
    fs.rmSync(xdgAutostart(opts.userHome, opts.env), { force: true });
  },
  async autostartStatus(opts) {
    const unit = systemdUnit(opts.userHome, opts.env);
    const desktop = xdgAutostart(opts.userHome, opts.env);
    let enabled = false;
    if (userSystemdAvailable() && fs.existsSync(unit)) {
      const check = run("systemctl", ["--user", "is-enabled", "botbridge.service"]);
      enabled = check.status === 0;
    }
    if (enabled) {
      return { registered: true, method: "systemd user service", detail: unit };
    }
    if (fs.existsSync(unit) && !fs.existsSync(desktop)) {
      // Unit file is present. On machines without a user bus yet, login still
      // needs the XDG fallback; treat a lone unit as registered only when enabled.
      return {
        registered: fs.existsSync(unit),
        method: "systemd user service",
        detail: `${unit} (written; user systemd was not available to enable it)`,
      };
    }
    if (fs.existsSync(desktop)) {
      return { registered: true, method: "XDG autostart", detail: desktop };
    }
    if (fs.existsSync(unit)) {
      return { registered: true, method: "systemd user service", detail: unit };
    }
    return { registered: false, method: "none", detail: "Linux autostart is not installed" };
  },
};
