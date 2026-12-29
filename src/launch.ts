import fs from "node:fs";
import path from "node:path";
import { homePaths, userHome } from "./paths.js";

export interface LaunchCommand {
  command: string;
  args: string[];
}

/** How other apps should start BotBridge. Packaged installs set BOTBRIDGE_COMMAND. */
export function launchCommand(extraArgs: string[], env: NodeJS.ProcessEnv = process.env): LaunchCommand {
  if (env.BOTBRIDGE_COMMAND) {
    // A plain path may contain spaces, as in C:\Users\Jo Smith.
    const parts = fs.existsSync(env.BOTBRIDGE_COMMAND) ? [env.BOTBRIDGE_COMMAND] : splitCommand(env.BOTBRIDGE_COMMAND);
    return { command: parts[0] ?? env.BOTBRIDGE_COMMAND, args: [...parts.slice(1), ...extraArgs] };
  }
  const entry = process.argv[1] ? path.resolve(process.argv[1]) : process.execPath;
  if (entry.endsWith(".cjs") || entry.endsWith(".js") || entry.endsWith(".mjs")) {
    return { command: process.execPath, args: [entry, ...extraArgs] };
  }
  return { command: entry, args: extraArgs };
}

export function autostartOptions(env: NodeJS.ProcessEnv = process.env) {
  const launch = launchCommand(["serve"], env);
  return { userHome: userHome(env), env, command: launch.command, args: launch.args, logFile: homePaths(env).logFile };
}

function splitCommand(value: string): string[] {
  const matches = value.match(/"[^"]+"|\S+/g) ?? [value];
  return matches.map((part) => part.replace(/^"|"$/g, ""));
}
