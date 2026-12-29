import path from "node:path";
import { getPlatform } from "./platform/index.js";

export function userHome(env: NodeJS.ProcessEnv = process.env): string {
  return getPlatform(env).userHome(env);
}

export function botbridgeHome(env: NodeJS.ProcessEnv = process.env): string {
  if (env.BOTBRIDGE_HOME && env.BOTBRIDGE_HOME.trim()) {
    return path.resolve(env.BOTBRIDGE_HOME);
  }
  const platform = getPlatform(env);
  return platform.defaultHome(platform.userHome(env), env);
}

export function homePaths(env: NodeJS.ProcessEnv = process.env) {
  const home = botbridgeHome(env);
  return {
    home,
    config: path.join(home, "config.json"),
    secretsDir: path.join(home, "secrets"),
    httpToken: path.join(home, "secrets", "http.token"),
    windowToken: path.join(home, "secrets", "window.token"),
    pendingDir: path.join(home, "pending"),
    logDir: path.join(home, "logs"),
    logFile: path.join(home, "logs", "botbridge.log"),
    messageLog: path.join(home, "message-log.md"),
    stateDir: path.join(home, "state"),
    attachmentsDir: path.join(home, "attachments"),
    backupsDir: path.join(home, "backups"),
    pictureNotes: path.join(home, "state", "pictures.txt"),
    teamFile: path.join(home, "team.json"),
    runtime: path.join(home, "runtime.json"),
    pidFile: path.join(home, "botbridge.pid"),
    lockDir: path.join(home, ".botbridge-lock"),
    setupManifest: path.join(home, "setup-manifest.json"),
    mailboxFile(agentId: string) {
      return path.join(home, `to-${agentId}.md`);
    },
    seenFile(agentId: string) {
      return path.join(home, "state", `seen-${agentId}.txt`);
    },
    stateFile(agentId: string) {
      return path.join(home, "state", `${agentId}.json`);
    },
  };
}
