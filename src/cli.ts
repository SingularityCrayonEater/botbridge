import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { assertAgentId, ensureHome, resolveAgentId, saveConfig } from "./config.js";
import { daemonRunning, runDaemon } from "./daemon.js";
import { autostartOptions } from "./launch.js";
import { ensureAgent, listAgents, listInbox, markRead, readMessage, replyToMessage, sendMessage } from "./mailbox.js";
import { createBotBridgeServer } from "./mcp.js";
import { openWindow, windowAddress } from "./open.js";
import { layOutNote, type NoteFields } from "./note.js";
import { homePaths } from "./paths.js";
import { getPlatform } from "./platform/index.js";
import { agentHttpToken, ensureHttpToken } from "./secrets.js";
import { runSetup, undoSetup } from "./setup/setup.js";
import { APP_NAME, VERSION } from "./version.js";
import { wakeAgent } from "./wake.js";

interface Args {
  _: string[];
  flags: Record<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
  const _: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!;
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) flags[key] = true;
      else {
        flags[key] = next;
        i += 1;
      }
    } else {
      _.push(token);
    }
  }
  return { _, flags };
}

function flag(args: Args, name: string): string | undefined {
  const value = args.flags[name];
  return typeof value === "string" ? value : undefined;
}

function whose(args: Args): string {
  const who = flag(args, "for") ?? process.env.BOTBRIDGE_AGENT;
  if (!who) throw new Error("Say whose inbox with --for NAME.");
  return who;
}

function print(data: unknown): void {
  if (typeof data === "string") process.stdout.write(`${data}\n`);
  else process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
}

function help(): string {
  return `${APP_NAME} ${VERSION}
Local post office for AI assistants on this computer.

Everyday:
  botbridge open                      Open the BotBridge window, starting BotBridge if needed
  botbridge stop                      Stop it until the next login
  botbridge status                    Say whether it is running
  botbridge about                     Show the version

Messages:
  botbridge agents                    List the AIs that have a mailbox
  botbridge send --to NAME --subject TEXT --message TEXT [--from NAME]
  botbridge inbox [--for NAME] [--unread]
  botbridge read --for NAME --id ID   Show one message
  botbridge mark-read --for NAME --id ID
  botbridge reply --for NAME --id ID --message TEXT
    Extras for send and reply:
      --label TEXT, --job TEXT, --deadline TEXT, --notes TEXT
      --files A,B     Mention files or links, without sharing them
      --no-wake       Do not alert the other AI
    For send only:
      --attach FILE   Share a copy of a file

Setting up:
  botbridge setup                     Connect every AI app found
  botbridge setup --undo              Put all the AI apps' settings back
  botbridge install-autostart         Start BotBridge at every login
  botbridge uninstall-autostart       Stop doing that
  botbridge add-agent --id NAME [--name "Friendly name"]
  botbridge wake --agent NAME         Alert an AI that has a wake hook

Used by AI apps:
  botbridge mcp [--agent NAME]        Local connection over stdin and stdout
  botbridge http-token --for NAME     Access code for a local HTTP connection
  botbridge serve                     Run BotBridge in this terminal
  botbridge start                     Start the background process
`;
}

const noteFields = (args: ReturnType<typeof parseArgs>): NoteFields => ({
  label: flag(args, "label"),
  job: flag(args, "job"),
  files: flag(args, "files"),
  deadline: flag(args, "deadline"),
  notes: flag(args, "notes"),
});

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0] ?? "help";

  if (command === "help" || args.flags.help) {
    print(help());
    return;
  }

  if (command === "about") {
    print(
      `${APP_NAME} ${VERSION}\nA local post office for AI assistants on this computer.`,
    );
    return;
  }

  if (command === "mcp") {
    const agent = flag(args, "agent");
    if (agent) process.env.BOTBRIDGE_AGENT = agent;
    const caller = process.env.BOTBRIDGE_AGENT;
    if (caller && ensureHome(process.env).agents[caller]) {
      fs.writeFileSync(homePaths().seenFile(caller), new Date().toISOString(), "utf8");
    }
    // stdout is the MCP channel. Do not print banners there.
    serveStdio(() => createBotBridgeServer(process.env));
    return;
  }

  if (command === "open") {
    ensureHome(process.env);
    await startBackground();
    if (args.flags.print) print(await windowAddress());
    else await openWindow();
    return;
  }

  if (command === "add-agent") {
    const id = assertAgentId(flag(args, "id") ?? "");
    const name = flag(args, "name") ?? id;
    const config = ensureHome(process.env);
    if (resolveAgentId(id, config) || resolveAgentId(name, config)) throw new Error("That name is already used.");
    ensureAgent(id, name, undefined);
    print({ ok: true, id, friendlyName: name });
    return;
  }

  if (command === "http-token") {
    const id = resolveAgentId(flag(args, "for") ?? "", ensureHome(process.env));
    if (!id) throw new Error("http-token needs --for and the name of an AI in BotBridge.");
    print(agentHttpToken(id));
    return;
  }

  if (command === "serve") {
    await runDaemon(process.env);
    return;
  }

  if (command === "setup") {
    if (args.flags.undo) {
      print(undoSetup(process.env));
      return;
    }
    ensureHome(process.env);
    const report = runSetup(process.env);
    await installAutostart();
    await startBackground();
    print(report);
    return;
  }

  if (command === "install-autostart") {
    print(await installAutostart());
    return;
  }

  if (command === "uninstall-autostart") {
    const platform = getPlatform();
    await platform.uninstallAutostart(autostartOptions());
    print({ ok: true });
    return;
  }

  if (command === "start") {
    await startBackground();
    print({ ok: true, running: true });
    return;
  }

  if (command === "stop") {
    stopBackground();
    print({ ok: true });
    return;
  }

  if (command === "status") {
    const config = ensureHome(process.env);
    const platform = getPlatform();
    const autostart = await platform.autostartStatus(autostartOptions());
    let runtime: unknown = null;
    const paths = homePaths();
    if (fs.existsSync(paths.runtime)) runtime = JSON.parse(fs.readFileSync(paths.runtime, "utf8"));
    print({
      version: VERSION,
      home: paths.home,
      platform: platform.label,
      running: daemonRunning(),
      http: "127.0.0.1 only",
      tray: config.tray.enabled,
      sounds: false,
      autostart,
      runtime,
    });
    return;
  }

  if (command === "send") {
    const to = flag(args, "to");
    const subject = flag(args, "subject");
    if (!to || !subject) throw new Error("send needs --to, --subject, and --message");
    const attach = flag(args, "attach");
    const sent = await sendMessage({
      from: flag(args, "from") ?? process.env.BOTBRIDGE_AGENT ?? "human",
      to,
      ...layOutNote(subject, flag(args, "message") ?? flag(args, "body"), noteFields(args)),
      attachments: attach ? [attach] : [],
      wake: args.flags["no-wake"] ? false : true,
    });
    print({ ok: true, id: sent.id, to: sent.to });
    return;
  }

  if (command === "inbox") {
    const who = whose(args);
    print(await listInbox(who, { unreadOnly: Boolean(args.flags.unread) }));
    return;
  }

  if (command === "read") {
    const who = whose(args);
    const id = flag(args, "id");
    if (!id) throw new Error("read needs --id");
    print(await readMessage(who, id));
    return;
  }

  if (command === "mark-read") {
    const who = whose(args);
    const id = flag(args, "id");
    if (!id) throw new Error("mark-read needs --id");
    print(await markRead(who, id));
    return;
  }

  if (command === "reply") {
    const who = whose(args);
    const id = flag(args, "id");
    if (!id) throw new Error("reply needs --id and --message");
    print(await replyToMessage({ agent: who, messageId: id, body: flag(args, "message") ?? flag(args, "body"), fields: noteFields(args), wake: !args.flags["no-wake"] }));
    return;
  }

  if (command === "agents") {
    ensureHome(process.env);
    print(listAgents());
    return;
  }

  if (command === "wake") {
    const agent = flag(args, "agent");
    if (!agent) throw new Error("wake needs --agent");
    print(await wakeAgent(agent, { from: "human", subject: "Wake", message: "Please check your BotBridge inbox." }));
    return;
  }

  throw new Error(`Unknown command: ${command}\n\n${help()}`);
}

async function installAutostart() {
  ensureHome(process.env);
  ensureHttpToken(process.env);
  const platform = getPlatform();
  return platform.installAutostart(autostartOptions());
}

async function startBackground(): Promise<void> {
  // Starting at login may have started it already. Give that a moment, so there are not two.
  const wait = process.platform !== "win32" && (await getPlatform().autostartStatus(autostartOptions())).registered ? 10 : 1;
  for (let i = 0; i < wait; i += 1) {
    if (daemonRunning()) return;
    if (wait > 1) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  // Start this same program directly: Node refuses to run the Windows botbridge.cmd this way.
  const child = spawn(process.execPath, [path.resolve(process.argv[1]!), "serve"], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: process.env,
  });
  child.unref();
}

function stopBackground(): void {
  const paths = homePaths();
  if (!fs.existsSync(paths.pidFile)) return;
  const pid = Number(fs.readFileSync(paths.pidFile, "utf8"));
  if (pid) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Already stopped.
    }
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${message}\n`);
  process.exit(1);
});
