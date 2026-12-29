import { pictureNotes, screenshotsAvailable } from "./screenshot.js";
import { teamJobs } from "./team.js";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { ensureHome, saveConfig } from "./config.js";
import { withHomeLock } from "./lock.js";
import { allMessages, decideFiles, sendMessage, setPaused } from "./mailbox.js";
import { homePaths } from "./paths.js";
import { getPlatform } from "./platform/index.js";
import { ensureWindowToken, sameSecret } from "./secrets.js";
import { agentIdFor, detectClients, loadManifest, runSetup, undoSetup } from "./setup/setup.js";
import css from "./ui/app.css";
import js from "./ui/app.js";
import html from "./ui/index.html";

const FILES: Record<string, [string, string]> = {
  "/app": ["text/html; charset=utf-8", html],
  "/app.css": ["text/css; charset=utf-8", css],
  "/app.js": ["text/javascript; charset=utf-8", js],
};

const WHERE = {
  darwin: "To open this window again, click the BotBridge icon at the top right of your screen.",
  win32: "To open this window again, choose BotBridge in the Start menu.",
  linux: "To open this window again, run: botbridge open",
};

/** An AI app counts as ready once it has started BotBridge since it was last set up. */
function seenSince(agentId: string, since: number, env: NodeJS.ProcessEnv): boolean {
  const file = homePaths(env).seenFile(agentId);
  return fs.existsSync(file) && fs.statSync(file).mtimeMs >= since;
}

async function windowState(env: NodeJS.ProcessEnv) {
  const config = ensureHome(env);
  const manifest = loadManifest(env);
  const since = manifest ? Date.parse(manifest.createdAt) : 0;
  const setUpIds = new Set(manifest?.changes.filter((change) => change.status !== "error").map((change) => change.clientId));
  const found = detectClients(env).map((client) => {
    const id = agentIdFor(client, config);
    const agent = setUpIds.has(client.id) ? config.agents[id] : undefined;
    return {
      clientId: client.id,
      product: client.appName,
      agentId: agent ? id : undefined,
      name: agent?.friendlyName ?? client.friendlyName,
      setUp: Boolean(agent),
      connected: Boolean(agent) && agent?.connected !== false,
      seen: Boolean(agent) && seenSince(id, since, env),
    };
  });
  const listed = new Set(found.map((app) => app.agentId));
  // An app found on this computer but disconnected is already in the list, with a Connect button.
  const offered = new Set(detectClients(env).map((client) => agentIdFor(client, config)));
  const others = Object.entries(config.agents)
    .filter(([id, agent]) => !listed.has(id) && !(agent.connected === false && offered.has(id)))
    .map(([id, agent]) => ({
      clientId: undefined,
      product: agent.app ?? agent.friendlyName,
      agentId: id,
      name: agent.friendlyName,
      setUp: true,
      connected: agent.connected !== false,
      seen: true,
    }));
  const messages = (await allMessages(env))
    .map((message, index) => ({ message, index }))
    .sort((a, b) => b.message.stamp.localeCompare(a.message.stamp) || b.index - a.index)
    .slice(0, 200)
    .map((item) => item.message);
  return {
    setUp: setUpIds.size > 0,
    paused: config.paused,
    askBeforeFiles: config.askBeforeFiles,
    screenshots: screenshotsAvailable() ? config.screenshots : undefined,
    lastPicture: pictureNotes(env).at(-1),
    whereToFind: WHERE[getPlatform(env).id],
    apps: [...found, ...others],
    jobs: teamJobs(env).filter((job) => !job.doneAt).map(({ job, owner }) => ({ job, owner })),
    messages,
  };
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > 1_000_000) throw new Error("That message is too long.");
    chunks.push(chunk as Buffer);
  }
  const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Unexpected request.");
  return data as Record<string, unknown>;
}

function changeConfig(env: NodeJS.ProcessEnv, change: (config: ReturnType<typeof ensureHome>) => void) {
  return withHomeLock(() => {
    const config = ensureHome(env);
    change(config);
    saveConfig(config, env);
  }, env);
}

function changeAgent(body: Record<string, unknown>, env: NodeJS.ProcessEnv) {
  return changeConfig(env, (config) => {
    const id = String(body.id);
    const agent = Object.hasOwn(config.agents, id) ? config.agents[id] : undefined;
    if (!agent) throw new Error("That AI app is not in BotBridge.");
    if (typeof body.connected === "boolean") agent.connected = body.connected;
    if (typeof body.name === "string") {
      const name = body.name.replace(/\s+/g, " ").trim().slice(0, 24);
      if (!name) throw new Error("Please give it a name.");
      const taken = Object.entries(config.agents).some(
        ([other, item]) => other !== id && [other, item.friendlyName.toLowerCase(), item.app?.toLowerCase()].includes(name.toLowerCase()),
      );
      if (taken || ["you", "human", "unknown"].includes(name.toLowerCase())) throw new Error(`“${name}” is already used. Please pick another name.`);
      agent.friendlyName = name;
    }
  });
}

/** Handles the person's window. Returns false when the address is not one of ours. */
export function createWindowHandler(env: NodeJS.ProcessEnv, onRemove: () => void) {
  const token = ensureWindowToken(env);
  const codes = new Map<string, number>();
  const sessions = new Set<string>();

  return (req: IncomingMessage, res: ServerResponse): boolean => {
    const url = (req.url ?? "/").split("?")[0]!;
    const headers = {
      "cache-control": "no-store",
      "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    };
    const file = Object.hasOwn(FILES, url) ? FILES[url] : undefined;
    if (req.method === "GET" && file) {
      res.writeHead(200, { ...headers, "content-type": file[0] });
      res.end(file[1]);
      return true;
    }
    if (!url.startsWith("/api/")) return false;

    const reply = (status: number, data: unknown) => {
      res.writeHead(status, { ...headers, "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? "")?.[1];

    void (async () => {
      if (url === "/api/ticket" && req.method === "POST") {
        if (!sameSecret(bearer, token)) return reply(401, { error: "unauthorized" });
        const code = randomBytes(24).toString("hex");
        codes.set(code, Date.now() + 60_000);
        return reply(200, { code });
      }
      if (url === "/api/session" && req.method === "POST") {
        const code = String((await readJson(req)).code);
        const expires = codes.get(code) ?? 0;
        codes.delete(code);
        if (expires < Date.now()) return reply(401, { error: "unauthorized" });
        const session = randomBytes(24).toString("hex");
        sessions.add(session);
        return reply(200, { session });
      }
      if (!bearer || !sessions.has(bearer)) return reply(401, { error: "unauthorized" });
      if (req.method === "GET" && url === "/api/state") return reply(200, await windowState(env));
      if (req.method !== "POST") return reply(404, { error: "not found" });

      const body = await readJson(req);
      if (url === "/api/send") {
        const text = String(body.body ?? "").trim();
        if (!text) throw new Error("Please write a message first.");
        const line = text.split("\n")[0]!;
        await sendMessage({ from: "human", to: String(body.to), subject: line.length > 60 ? `${line.slice(0, 60)}…` : line, body: text }, env);
      } else if (url === "/api/files") await decideFiles(String(body.to), String(body.id), body.allow === true, env);
      else if (url === "/api/pause") await setPaused(body.paused === true, env);
      else if (url === "/api/agent") await changeAgent(body, env);
      else if (url === "/api/settings") await changeConfig(env, (config) => {
        if (typeof body.askBeforeFiles === "boolean") config.askBeforeFiles = body.askBeforeFiles;
        if (typeof body.screenshots === "boolean") config.screenshots = body.screenshots;
      });
      else if (url === "/api/connect") {
        const report = runSetup(env, Array.isArray(body.clientIds) ? body.clientIds.map(String) : []);
        const failed = report.changes.filter((change) => change.status === "error");
        if (failed.length > 0) throw new Error(`Could not connect ${failed.map((change) => change.appName).join(" or ")}. Its settings were not changed.`);
      } else if (url === "/api/remove") {
        const failed = undoSetup(env).changes.filter((change) => change.status === "error");
        if (failed.length > 0) throw new Error(`Could not change the settings of ${failed.map((change) => change.appName).join(" or ")}. Please try again.`);
        reply(200, { ok: true });
        onRemove();
        return;
      } else return reply(404, { error: "not found" });
      reply(200, await windowState(env));
    })().catch((error) => reply(400, { error: error instanceof Error ? error.message : "Something went wrong." }));
    return true;
  };
}
