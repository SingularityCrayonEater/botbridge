import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AutostartOptions, AutostartStatus, PlatformAdapter } from "./types.js";
import { ensureDir, run, writeFileAtomic, xmlEscape } from "./shared.js";

const LABEL = "com.botbridge.agent";

function plistPath(userHome: string): string {
  return path.join(userHome, "Library", "LaunchAgents", `${LABEL}.plist`);
}

/** launchctl always acts on the real login, so leave it alone when testing with another home folder. */
function realLogin(userHome: string): boolean {
  if (process.platform !== "darwin") return false;
  try {
    return fs.realpathSync(userHome) === fs.realpathSync(os.userInfo().homedir);
  } catch {
    return false;
  }
}

function plistBody(opts: AutostartOptions): string {
  const args = [opts.command, ...opts.args]
    .map((arg) => `    <string>${xmlEscape(arg)}</string>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key>
    <false/>
  </dict>
  <key>ProcessType</key>
  <string>Background</string>
  <key>StandardOutPath</key>
  <string>${xmlEscape(opts.logFile)}</string>
  <key>StandardErrorPath</key>
  <string>${xmlEscape(opts.logFile)}</string>
</dict>
</plist>
`;
}

export const darwin: PlatformAdapter = {
  id: "darwin",
  label: "macOS",
  userHome(env) {
    return env.HOME || os.homedir();
  },
  defaultHome(userHome) {
    return path.join(userHome, "BotBridge");
  },
  configDir(userHome) {
    return path.join(userHome, "Library", "Application Support");
  },
  detectHints(userHome) {
    return {
      applicationDirs: ["/Applications", path.join(userHome, "Applications")],
    };
  },
  async installAutostart(opts) {
    const file = plistPath(opts.userHome);
    ensureDir(path.dirname(file));
    ensureDir(path.dirname(opts.logFile));
    writeFileAtomic(file, plistBody(opts));
    const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
    if (uid !== undefined && realLogin(opts.userHome)) {
      run("launchctl", ["bootout", `gui/${uid}/${LABEL}`]);
      const loaded = run("launchctl", ["bootstrap", `gui/${uid}`, file]);
      if (loaded.status !== 0) {
        run("launchctl", ["load", "-w", file]);
      }
    }
    return this.autostartStatus(opts);
  },
  async uninstallAutostart(opts) {
    const file = plistPath(opts.userHome);
    const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
    if (uid !== undefined && realLogin(opts.userHome)) {
      run("launchctl", ["bootout", `gui/${uid}/${LABEL}`]);
      run("launchctl", ["unload", file]);
    }
    fs.rmSync(file, { force: true });
  },
  async autostartStatus(opts) {
    const file = plistPath(opts.userHome);
    const registered = fs.existsSync(file);
    return {
      registered,
      method: "LaunchAgent",
      detail: registered ? file : "LaunchAgent is not installed",
    } satisfies AutostartStatus;
  },
};
