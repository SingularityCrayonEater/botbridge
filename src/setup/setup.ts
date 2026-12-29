import fs from "node:fs";
import path from "node:path";
import { ensureHome, saveConfig, type BotBridgeConfig } from "../config.js";
import { launchCommand } from "../launch.js";
import { logLine } from "../log.js";
import { ensureAgent } from "../mailbox.js";
import { homePaths, userHome } from "../paths.js";
import { getPlatform } from "../platform/index.js";
import { clientCatalog, unsupportedClients, type ClientSpec } from "./clients.js";
import { mergeJsonConfig, mergeTomlConfig, removeJsonBotBridge, removeTomlBotBridge } from "./merge.js";

export interface SetupChange {
  clientId: string;
  appName: string;
  friendlyName: string;
  agentId: string;
  configPath: string;
  backupPath?: string;
  created: boolean;
  /** The first folder setup had to make for this file, so undo can remove it if it is empty. */
  createdFolder?: string;
  status: "added" | "updated" | "skipped" | "error";
  detail: string;
}

export interface SetupReport {
  changes: SetupChange[];
  skippedApps: Array<{ appName: string; limit: string }>;
  notes: string[];
}

export interface Manifest {
  createdAt: string;
  changes: SetupChange[];
}

interface CreatedRecord {
  paths: string[];
}

function createdRecordPath(env: NodeJS.ProcessEnv): string {
  return path.join(homePaths(env).home, "setup-created.json");
}

function loadCreated(env: NodeJS.ProcessEnv): Set<string> {
  const file = createdRecordPath(env);
  if (!fs.existsSync(file)) return new Set();
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as CreatedRecord;
  return new Set(parsed.paths ?? []);
}

function saveCreated(paths: Set<string>, env: NodeJS.ProcessEnv): void {
  fs.writeFileSync(createdRecordPath(env), `${JSON.stringify({ paths: [...paths] }, null, 2)}\n`, "utf8");
}

function stripBotBridge(raw: string): string {
  if (raw.includes("# BEGIN BotBridge") || raw.includes("[mcp_servers.botbridge]")) return removeTomlBotBridge(raw);
  return removeJsonBotBridge(raw);
}

function isEmptyConfig(raw: string): boolean {
  const trimmed = raw.trim();
  return !trimmed || trimmed === "{}" || trimmed === '{\n  "mcpServers": {}\n}' || trimmed === '{\n  "servers": {}\n}';
}

export function detectClients(env: NodeJS.ProcessEnv = process.env): ClientSpec[] {
  const platform = getPlatform(env);
  const home = userHome(env);
  return clientCatalog().filter((client) => client.platforms.includes(platform.id) && client.detect(home, env));
}

/** Folders from before 0.2 know Claude Desktop as "marvin". Keep that mailbox. */
export function agentIdFor(client: ClientSpec, config: BotBridgeConfig): string {
  return client.id === "claude-desktop" && config.agents.marvin ? "marvin" : client.agentId;
}

export function loadManifest(env: NodeJS.ProcessEnv = process.env): Manifest | undefined {
  const file = homePaths(env).setupManifest;
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Manifest) : undefined;
}

/** Connect the AI apps found on this computer, or only the ones named. */
export function runSetup(env: NodeJS.ProcessEnv = process.env, onlyClientIds?: string[]): SetupReport {
  const startConfig = ensureHome(env);
  const home = userHome(env);
  const paths = homePaths(env);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupRoot = path.join(paths.backupsDir, stamp);
  const launchBase = launchCommand(["mcp"], env);
  const changes: SetupChange[] = [];
  const notes: string[] = [];
  const created = loadCreated(env);

  for (const client of detectClients(env)) {
    if (onlyClientIds && !onlyClientIds.includes(client.id)) continue;
    const agentId = agentIdFor(client, startConfig);
    ensureAgent(agentId, client.friendlyName, client.appName, env);
    const configPath = client.configPath(home, env);
    const launch = {
      command: launchBase.command,
      args: [...launchBase.args, "--agent", agentId],
      agentId,
    };

    try {
      const existed = fs.existsSync(configPath);
      const before = existed ? fs.readFileSync(configPath, "utf8") : undefined;
      const createdByUs = !existed || created.has(configPath);
      if (before !== undefined) {
        if (client.format !== "toml-codex") JSON.parse(before);
      }
      fs.mkdirSync(backupRoot, { recursive: true });
      let backupPath: string | undefined;
      if (existed && before !== undefined) {
        backupPath = path.join(backupRoot, `${client.id}-${path.basename(configPath)}`);
        fs.writeFileSync(backupPath, before, "utf8");
      }

      const createdFolder = firstMissingFolder(path.dirname(configPath));
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      const next =
        client.format === "toml-codex"
          ? mergeTomlConfig(before, launch)
          : mergeJsonConfig(before, client.format, launch);
      fs.writeFileSync(configPath, next, "utf8");
      changes.push({
        clientId: client.id,
        appName: client.appName,
        friendlyName: client.friendlyName,
        agentId,
        configPath,
        backupPath,
        created: createdByUs,
        createdFolder,
        status: existed ? "updated" : "added",
        detail: `Added BotBridge for ${client.friendlyName}. Existing settings were kept.`,
      });
      if (createdByUs) created.add(configPath);
      logLine(`setup merged ${client.id} at ${configPath}`, env);
    } catch (error) {
      changes.push({
        clientId: client.id,
        appName: client.appName,
        friendlyName: client.friendlyName,
        agentId,
        configPath,
        created: false,
        status: "error",
        detail: error instanceof Error ? error.message : "Could not update this config.",
      });
    }
  }

  // Keep what earlier runs recorded, including each app's first backup, so undo covers everything.
  const earlier = loadManifest(env)?.changes.filter((change) => change.status !== "error") ?? [];
  const merged = new Map(earlier.map((change) => [change.clientId, change]));
  for (const change of changes) {
    const old = merged.get(change.clientId);
    if (change.status === "error" && old) continue;
    merged.set(change.clientId, old ? { ...change, backupPath: old.backupPath, created: old.created, createdFolder: old.createdFolder ?? change.createdFolder } : change);
  }
  const manifest: Manifest = { createdAt: new Date().toISOString(), changes: [...merged.values()] };
  fs.writeFileSync(paths.setupManifest, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  saveCreated(created, env);

  if (changes.length === 0) {
    notes.push("No supported AI apps were found yet. You can run botbridge setup again after installing one.");
  }
  notes.push("Restart each AI app after setup so it loads BotBridge.");
  for (const item of unsupportedClients()) notes.push(`${item.appName}: ${item.limit}`);

  const config = ensureHome(env);
  for (const change of changes) {
    const agent = config.agents[change.agentId];
    if (agent && change.status !== "error") agent.connected = true;
  }
  saveConfig(config, env);

  return { changes, skippedApps: unsupportedClients(), notes };
}

/** Worked out here because mkdir on Windows reports it in a different path style, which would not match later. */
function firstMissingFolder(folder: string): string | undefined {
  let first: string | undefined;
  for (let dir = folder; !fs.existsSync(dir) && dir !== path.dirname(dir); dir = path.dirname(dir)) first = dir;
  return first;
}

/** Remove folders setup made, from the inside out, stopping at the first one with anything in it. */
function removeEmptyFolders(from: string, first: string | undefined): void {
  if (!first) return;
  for (let dir = from; dir === first || dir.startsWith(first + path.sep); dir = path.dirname(dir)) {
    try {
      fs.rmdirSync(dir);
    } catch {
      return;
    }
  }
}

export function undoSetup(env: NodeJS.ProcessEnv = process.env): SetupReport {
  const paths = homePaths(env);
  if (!fs.existsSync(paths.setupManifest)) {
    return { changes: [], skippedApps: [], notes: ["There is no setup record to undo."] };
  }
  const manifest = JSON.parse(fs.readFileSync(paths.setupManifest, "utf8")) as Manifest;
  const changes: SetupChange[] = [];

  for (const change of manifest.changes) {
    if (change.status === "error") continue;
    try {
      if (!fs.existsSync(change.configPath)) {
        changes.push({ ...change, status: "skipped", detail: "Config file is already gone." });
        continue;
      }
      const current = fs.readFileSync(change.configPath, "utf8");
      const backup = change.backupPath && fs.existsSync(change.backupPath) ? fs.readFileSync(change.backupPath, "utf8") : undefined;
      const backupIsClean = backup !== undefined && !backup.includes("botbridge") && !backup.includes("BotBridge");

      if (backupIsClean && backup !== undefined) {
        const client = clientCatalog().find((item) => item.id === change.clientId);
        const launchBase = launchCommand(["mcp"], env);
        const launch = {
          command: launchBase.command,
          args: [...launchBase.args, "--agent", change.agentId],
          agentId: change.agentId,
        };
        const expected =
          client?.format === "toml-codex"
            ? mergeTomlConfig(backup, launch)
            : mergeJsonConfig(backup, client?.format === "json-servers-or-mcp" ? "json-servers-or-mcp" : "json-mcpServers", launch);
        if (current === expected) {
          fs.writeFileSync(change.configPath, backup, "utf8");
          changes.push({ ...change, status: "updated", detail: "Restored the backup taken before setup." });
          continue;
        }
      }

      const stripped = stripBotBridge(current);
      if (change.created && isEmptyConfig(stripped)) {
        fs.rmSync(change.configPath, { force: true });
        removeEmptyFolders(path.dirname(change.configPath), change.createdFolder);
        changes.push({ ...change, status: "updated", detail: "Removed the settings file that setup had created." });
      } else {
        fs.writeFileSync(change.configPath, stripped.endsWith("\n") ? stripped : `${stripped}\n`, "utf8");
        changes.push({ ...change, status: "updated", detail: "Removed BotBridge and left your other settings in place." });
      }
    } catch (error) {
      changes.push({
        ...change,
        status: "error",
        detail: error instanceof Error ? error.message : "Could not undo this file.",
      });
    }
  }

  // These apps can no longer reach BotBridge, so do not list them as connected. Their messages stay.
  const config = ensureHome(env);
  for (const change of changes) {
    const agent = config.agents[change.agentId];
    if (agent && change.status !== "error") agent.connected = false;
  }
  saveConfig(config, env);

  fs.rmSync(paths.setupManifest, { force: true });
  fs.rmSync(createdRecordPath(env), { force: true });
  logLine("setup undo finished", env);
  return { changes, skippedApps: [], notes: ["Setup changes were undone. Restart the AI apps afterwards."] };
}
