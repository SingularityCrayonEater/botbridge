import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ensureHome, loadConfig, resolveAgentId, saveConfig, type BotBridgeConfig } from "./config.js";
import { withHomeLock } from "./lock.js";
import { appendMessageLog, logLine } from "./log.js";
import { entryKey, formatMailboxEntry, formatStamp, parseMailbox } from "./markdown.js";
import { layOutNote, type NoteFields } from "./note.js";
import { homePaths } from "./paths.js";
import { writeFileAtomic } from "./platform/shared.js";
import { wakeAgent } from "./wake.js";

export interface AttachmentRecord {
  name: string;
  /** Missing until the person allows the file. */
  storedPath?: string;
  status: "waiting" | "shared" | "refused";
  /** Where the file came from. Shown to the person, not to the recipient. */
  source?: string;
}

export interface MessageRecord {
  id: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  stamp: string;
  read: boolean;
  attachments: AttachmentRecord[];
  source: "botbridge" | "mailbox-file";
  /** Written while BotBridge was paused; not delivered yet. */
  held?: boolean;
}

interface AgentState {
  messages: MessageRecord[];
}

function newId(): string {
  return randomBytes(8).toString("hex");
}

function readState(agentId: string, env: NodeJS.ProcessEnv): AgentState {
  const file = homePaths(env).stateFile(agentId);
  if (!fs.existsSync(file)) return { messages: [] };
  return JSON.parse(fs.readFileSync(file, "utf8")) as AgentState;
}

function writeState(agentId: string, state: AgentState, env: NodeJS.ProcessEnv): void {
  const file = homePaths(env).stateFile(agentId);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeFileAtomic(file, `${JSON.stringify(state, null, 2)}\n`);
}

function syncMailboxUnlocked(agentId: string, env: NodeJS.ProcessEnv): AgentState {
  const paths = homePaths(env);
  const mailbox = paths.mailboxFile(agentId);
  if (!fs.existsSync(mailbox)) fs.writeFileSync(mailbox, "", "utf8");
  const parsed = parseMailbox(fs.readFileSync(mailbox, "utf8"));
  const state = readState(agentId, env);
  const known = new Set(state.messages.map((msg) => entryKey(msg.stamp, msg.subject, msg.body)));
  for (const entry of parsed) {
    const key = entryKey(entry.stamp, entry.subject, entry.body);
    if (known.has(key)) continue;
    state.messages.push({
      id: createHash("sha256").update(`${agentId}\n${key}`).digest("hex").slice(0, 16),
      from: "unknown",
      to: agentId,
      subject: entry.subject,
      body: entry.body,
      stamp: entry.stamp,
      read: false,
      attachments: [],
      source: "mailbox-file",
    });
    known.add(key);
  }
  writeState(agentId, state, env);
  return state;
}

function copyFiles(destDir: string, files: string[]): Array<{ name: string; dest: string; source: string }> {
  const copied: Array<{ name: string; dest: string; source: string }> = [];
  for (const file of files) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`Attachment not found: ${file}`);
    // Follow links, so the person sees the file that would really be shared.
    const source = fs.realpathSync(file);
    fs.mkdirSync(destDir, { recursive: true });
    const base = path.basename(source).replace(/[^\p{L}\p{N}_.\- ()]/gu, "_");
    let name = base;
    for (let n = 2; fs.existsSync(path.join(destDir, name)); n += 1) name = `${n}-${base}`;
    const dest = path.join(destDir, name);
    fs.copyFileSync(source, dest);
    copied.push({ name, dest, source });
  }
  return copied;
}

/** Stop one message from looking like several in the markdown mailbox. */
function cleanBody(body: string): string {
  return body
    .replace(/\r\n?/g, "\n")
    .replace(/^---$/gm, "- - -")
    .replace(/\n+$/g, "");
}

function bodyWithAttachments(body: string, attachments: AttachmentRecord[]): string {
  if (attachments.length === 0) return body;
  const waiting = attachments.some((item) => item.status === "waiting");
  const lines = attachments.map((item) => `- ${item.storedPath ?? item.name}`).join("\n");
  return `${body}\n\n${waiting ? "Files offered (you only get these if the person allows them)" : "Attachments"}:\n${lines}`.trim();
}

function displayName(id: string, config: BotBridgeConfig): string {
  return config.agents[id]?.friendlyName ?? id;
}

function publish(message: MessageRecord, config: BotBridgeConfig, env: NodeJS.ProcessEnv): void {
  fs.appendFileSync(
    homePaths(env).mailboxFile(message.to),
    formatMailboxEntry(message.stamp, message.subject, message.body),
    "utf8",
  );
  appendMessageLog(
    `## ${message.stamp} | ${displayName(message.from, config)} → ${displayName(message.to, config)} | ${message.subject}\n${message.body}\n\n---\n`,
    env,
  );
  logLine(`delivered ${message.id} from ${message.from} to ${message.to}`, env);
}

function storeUnlocked(message: MessageRecord, config: BotBridgeConfig, env: NodeJS.ProcessEnv): void {
  const state = syncMailboxUnlocked(message.to, env);
  if (config.paused) message.held = true;
  else publish(message, config, env);
  state.messages.push(message);
  writeState(message.to, state, env);
}

function wakeFor(message: MessageRecord, env: NodeJS.ProcessEnv) {
  return wakeAgent(message.to, { from: message.from, subject: message.subject, message: message.body, id: message.id }, env);
}

export async function sendMessage(
  input: {
    from: string;
    to: string;
    subject: string;
    body: string;
    attachments?: string[];
    wake?: boolean;
  },
  env: NodeJS.ProcessEnv = process.env,
): Promise<MessageRecord> {
  const config = ensureHome(env);
  const to = resolveAgentId(input.to, config);
  if (!to) throw new Error(`No mailbox named "${input.to}". Use list_agents to see who is registered.`);
  const from = resolveAgentId(input.from, config) ?? (input.from.replace(/\s+/g, " ").trim() || "human");
  for (const id of [from, to]) {
    if (config.agents[id]?.connected === false) {
      throw new Error(`${displayName(id, config)} is switched off in BotBridge. The person can connect it in the BotBridge window.`);
    }
  }

  const record = await withHomeLock(() => {
    const id = newId();
    const paths = homePaths(env);
    const ask = config.askBeforeFiles;
    const destDir = ask ? path.join(paths.pendingDir, id) : path.join(paths.attachmentsDir, to, id);
    const attachments: AttachmentRecord[] = copyFiles(destDir, input.attachments ?? []).map((file) =>
      ask
        ? { name: file.name, source: file.source, status: "waiting" }
        : { name: file.name, source: file.source, status: "shared", storedPath: file.dest },
    );
    const message: MessageRecord = {
      id,
      from,
      to,
      subject: input.subject.replace(/[\r\n]+/g, " ").trim(),
      body: bodyWithAttachments(cleanBody(input.body), attachments),
      stamp: formatStamp(new Date()),
      read: false,
      attachments,
      source: "botbridge",
    };
    storeUnlocked(message, config, env);
    return message;
  }, env);

  if (input.wake !== false) await wakeFor(record, env);
  return record;
}

/** The person's answer about the files waiting on one message. */
export async function decideFiles(
  agentId: string,
  messageId: string,
  allow: boolean,
  env: NodeJS.ProcessEnv = process.env,
): Promise<void> {
  const config = ensureHome(env);
  if (!config.agents[agentId]) throw new Error("That mailbox does not exist.");
  const delivered = await withHomeLock(() => {
    const paths = homePaths(env);
    const state = readState(agentId, env);
    const message = state.messages.find((msg) => msg.id === messageId);
    const waiting = message?.attachments.filter((item) => item.status === "waiting") ?? [];
    if (!message || waiting.length === 0) throw new Error("There are no files waiting on that message.");
    const pending = path.join(paths.pendingDir, message.id);
    const destDir = path.join(paths.attachmentsDir, agentId, message.id);
    for (const item of waiting) {
      if (allow) {
        fs.mkdirSync(destDir, { recursive: true });
        item.storedPath = path.join(destDir, item.name);
        fs.renameSync(path.join(pending, item.name), item.storedPath);
      }
      item.status = allow ? "shared" : "refused";
    }
    fs.rmSync(pending, { recursive: true, force: true });
    writeState(agentId, state, env);
    logLine(`files on ${messageId} ${allow ? "allowed" : "refused"}`, env);
    if (!allow) return undefined;
    // The recipient may have read the first message already, so tell it where the files are.
    const note: MessageRecord = {
      id: newId(),
      from: message.from,
      to: agentId,
      subject: `Files ready: ${message.subject}`,
      body: bodyWithAttachments("", waiting),
      stamp: formatStamp(new Date()),
      read: false,
      attachments: waiting.map((item) => ({ ...item })),
      source: "botbridge",
    };
    storeUnlocked(note, config, env);
    return note;
  }, env);
  if (delivered) await wakeFor(delivered, env);
}

export async function setPaused(paused: boolean, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const released = await withHomeLock(() => {
    const config = ensureHome(env);
    config.paused = paused;
    saveConfig(config, env);
    const out: MessageRecord[] = [];
    if (paused) return out;
    for (const agentId of Object.keys(config.agents)) {
      const state = readState(agentId, env);
      const held = state.messages.filter((msg) => msg.held);
      for (const message of held) {
        publish(message, config, env);
        delete message.held;
        out.push(message);
      }
      if (held.length > 0) writeState(agentId, state, env);
    }
    return out;
  }, env);
  for (const message of released) await wakeFor(message, env);
}

/** Every message in every mailbox, for the person's own window. */
export async function allMessages(env: NodeJS.ProcessEnv = process.env): Promise<MessageRecord[]> {
  const config = ensureHome(env);
  return withHomeLock(
    () => Object.keys(config.agents).flatMap((agentId) => syncMailboxUnlocked(agentId, env).messages),
    env,
  );
}

export async function listInbox(
  agentName: string,
  opts: { unreadOnly?: boolean } = {},
  env: NodeJS.ProcessEnv = process.env,
): Promise<MessageRecord[]> {
  const config = ensureHome(env);
  const agentId = resolveAgentId(agentName, config);
  if (!agentId) throw new Error(`No mailbox named "${agentName}".`);
  return withHomeLock(() => {
    const state = syncMailboxUnlocked(agentId, env);
    return state.messages.filter((msg) => !msg.held && (opts.unreadOnly ? !msg.read : true));
  }, env);
}

export async function readMessage(
  agentName: string,
  messageId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<MessageRecord> {
  const messages = await listInbox(agentName, {}, env);
  const found = messages.find((msg) => msg.id === messageId);
  if (!found) throw new Error(`No message ${messageId} in that inbox.`);
  return found;
}

export async function markRead(
  agentName: string,
  messageId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<MessageRecord> {
  const config = ensureHome(env);
  const agentId = resolveAgentId(agentName, config);
  if (!agentId) throw new Error(`No mailbox named "${agentName}".`);
  return withHomeLock(() => {
    const state = syncMailboxUnlocked(agentId, env);
    const found = state.messages.find((msg) => msg.id === messageId && !msg.held);
    if (!found) throw new Error(`No message ${messageId} in that inbox.`);
    found.read = true;
    writeState(agentId, state, env);
    logLine(`marked ${messageId} read for ${agentId}`, env);
    return found;
  }, env);
}

export async function replyToMessage(
  input: { agent: string; messageId: string; body?: string; fields?: NoteFields; from?: string; attachments?: string[]; wake?: boolean },
  env: NodeJS.ProcessEnv = process.env,
): Promise<MessageRecord> {
  const original = await readMessage(input.agent, input.messageId, env);
  // A reply has its own label, so drop the one on the message it answers.
  const topic = input.fields?.label ? original.subject.replace(/^[A-Z][A-Z ]* \| /, "") : original.subject;
  const note = layOutNote(topic.startsWith("Re:") ? topic : `Re: ${topic}`, input.body, input.fields ?? {});
  if (original.from === "unknown") throw new Error("BotBridge does not know who wrote that message. Use send_message instead.");
  const to = original.from;
  return sendMessage(
    {
      from: input.from ?? input.agent,
      to,
      ...note,
      attachments: input.attachments,
      wake: input.wake,
    },
    env,
  );
}

export function listAgents(env: NodeJS.ProcessEnv = process.env): Array<{
  id: string;
  friendlyName: string;
  app?: string;
  unread: number;
  wakeConfigured: boolean;
}> {
  const config = ensureHome(env);
  return Object.entries(config.agents).map(([id, agent]) => {
    const state = fs.existsSync(homePaths(env).stateFile(id))
      ? readState(id, env)
      : { messages: [] as MessageRecord[] };
    // Count unread from state; callers that need a fresh file sync should listInbox.
    return {
      id,
      friendlyName: agent.friendlyName,
      app: agent.app,
      unread: state.messages.filter((msg) => !msg.read && !msg.held).length,
      wakeConfigured: Boolean(agent.wake),
    };
  });
}

export async function syncAllMailboxes(env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const config = loadConfig(env);
  await withHomeLock(() => {
    for (const agentId of Object.keys(config.agents)) syncMailboxUnlocked(agentId, env);
  }, env);
}

export function ensureAgent(id: string, friendlyName: string, app: string | undefined, env: NodeJS.ProcessEnv = process.env): BotBridgeConfig {
  const config = ensureHome(env);
  if (!config.agents[id]) {
    config.agents[id] = { friendlyName, app, wake: null };
    fs.writeFileSync(homePaths(env).mailboxFile(id), "", { encoding: "utf8", flag: "a" });
    saveConfig(config, env);
  }
  return config;
}
