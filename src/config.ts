import fs from "node:fs";
import path from "node:path";
import { homePaths } from "./paths.js";
import { writeFileAtomic } from "./platform/shared.js";

export type WakeConfig =
  | { type: "webhook"; url: string; tokenFile?: string; tokenEnv?: string }
  | { type: "command"; command: string[] }
  | null;

export interface AgentConfig {
  friendlyName: string;
  app?: string;
  /** False while the person has switched this app off in the BotBridge window. */
  connected?: boolean;
  wake?: WakeConfig;
}

export interface BotBridgeConfig {
  http: { host: "127.0.0.1"; port: number };
  tray: { enabled: boolean };
  sounds: boolean;
  /** New messages wait until the person resumes. */
  paused: boolean;
  /** Files wait for the person to allow them. */
  askBeforeFiles: boolean;
  plugins: { edgeSnapshot: { enabled: boolean } };
  agents: Record<string, AgentConfig>;
}

export const DEFAULT_PORT = 7433;

export function defaultConfig(): BotBridgeConfig {
  return {
    http: { host: "127.0.0.1", port: DEFAULT_PORT },
    tray: { enabled: true },
    sounds: false,
    paused: false,
    askBeforeFiles: true,
    plugins: { edgeSnapshot: { enabled: false } },
    agents: {},
  };
}

/** Folders from before BotBridge had a config used these two mailboxes. */
function legacyAgents(env: NodeJS.ProcessEnv): Record<string, AgentConfig> {
  const paths = homePaths(env);
  const agents: Record<string, AgentConfig> = {};
  if (fs.existsSync(paths.mailboxFile("marvin"))) agents.marvin = { friendlyName: "Marvin", app: "Claude Desktop", wake: null };
  if (fs.existsSync(paths.mailboxFile("data"))) agents.data = { friendlyName: "Data", app: "Grok Bot", wake: null };
  return agents;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotBridgeConfig {
  const paths = homePaths(env);
  const base = defaultConfig();
  if (!fs.existsSync(paths.config)) return { ...base, agents: legacyAgents(env) };
  const parsed = JSON.parse(fs.readFileSync(paths.config, "utf8")) as Partial<BotBridgeConfig>;
  return {
    http: {
      host: "127.0.0.1",
      port: Number(parsed.http?.port) || base.http.port,
    },
    tray: { enabled: Boolean(parsed.tray?.enabled) },
    sounds: false,
    paused: Boolean(parsed.paused),
    askBeforeFiles: parsed.askBeforeFiles !== false,
    plugins: {
      edgeSnapshot: { enabled: Boolean(parsed.plugins?.edgeSnapshot?.enabled) },
    },
    agents: parsed.agents ?? {},
  };
}

export function saveConfig(config: BotBridgeConfig, env: NodeJS.ProcessEnv = process.env): void {
  const paths = homePaths(env);
  fs.mkdirSync(paths.home, { recursive: true });
  const safe: BotBridgeConfig = {
    ...config,
    http: { host: "127.0.0.1", port: config.http.port },
    sounds: false,
  };
  writeFileAtomic(paths.config, `${JSON.stringify(safe, null, 2)}\n`);
}

export function ensureHome(env: NodeJS.ProcessEnv = process.env): BotBridgeConfig {
  const paths = homePaths(env);
  fs.mkdirSync(paths.home, { recursive: true });
  fs.mkdirSync(paths.secretsDir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(paths.logDir, { recursive: true });
  fs.mkdirSync(paths.stateDir, { recursive: true });
  fs.mkdirSync(paths.attachmentsDir, { recursive: true });
  fs.mkdirSync(paths.backupsDir, { recursive: true });
  try {
    fs.chmodSync(paths.secretsDir, 0o700);
  } catch {
    // Best effort on Windows.
  }
  if (!fs.existsSync(paths.config)) saveConfig(loadConfig(env), env);
  const config = loadConfig(env);
  for (const agentId of Object.keys(config.agents)) {
    const mailbox = paths.mailboxFile(agentId);
    if (!fs.existsSync(mailbox)) fs.writeFileSync(mailbox, "", "utf8");
  }
  if (!fs.existsSync(paths.messageLog)) {
    fs.writeFileSync(paths.messageLog, "# BotBridge message log\n\n", "utf8");
  }
  return config;
}

export function resolveAgentId(name: string, config: BotBridgeConfig): string | undefined {
  const needle = name.trim().toLowerCase();
  if (config.agents[needle]) return needle;
  for (const [id, agent] of Object.entries(config.agents)) {
    if (agent.friendlyName.toLowerCase() === needle) return id;
    if (agent.app && agent.app.toLowerCase() === needle) return id;
  }
  return undefined;
}

export function assertAgentId(id: string): string {
  const clean = id.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(clean)) {
    throw new Error(`"${id}" is not a usable mailbox name. Use letters, numbers, dashes, or underscores.`);
  }
  return clean;
}

export function tokenFromWake(wake: WakeConfig, home: string, env: NodeJS.ProcessEnv): string | undefined {
  if (!wake || wake.type !== "webhook") return undefined;
  if (wake.tokenEnv && env[wake.tokenEnv]) return env[wake.tokenEnv];
  if (wake.tokenFile) {
    const file = path.isAbsolute(wake.tokenFile) ? wake.tokenFile : path.join(home, wake.tokenFile);
    if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
  }
  return undefined;
}
