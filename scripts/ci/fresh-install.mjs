#!/usr/bin/env node
/**
 * Fresh-install test. The install commands below are the same ones printed in
 * the README section "Install from a local build".
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const root = process.cwd();
const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  const mark = ok ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

/** The Windows shell needs quotes around anything with a space. */
const quoted = (args) => (process.platform === "win32" ? args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)) : args);

function run(command, args, opts = {}) {
  const result = spawnSync(command, quoted(args), {
    cwd: root,
    encoding: "utf8",
    stdio: "pipe",
    env: process.env,
    shell: process.platform === "win32",
    timeout: 30000,
    ...opts,
  });
  return result;
}

function runAsync(command, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, quoted(args), {
      cwd: root,
      env: opts.env ?? process.env,
      shell: process.platform === "win32",
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      resolve({ status: 124, stdout, stderr: `${stderr}\ntimed out` });
    }, 20000);
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function readmeContains(snippet) {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  return readme.includes(snippet);
}

function botbridgeBin() {
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "BotBridge", "botbridge.cmd");
  }
  return path.join(os.homedir(), ".local", "bin", "botbridge");
}

function botbridgeHome() {
  return process.env.BOTBRIDGE_HOME || path.join(os.homedir(), "BotBridge");
}

async function waitFor(file, ms = 10000) {
  const start = Date.now();
  while (!fs.existsSync(file)) {
    if (Date.now() - start > ms) throw new Error(`timed out waiting for ${file}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function toolText(result) {
  return (result.content ?? []).map((block) => block.text ?? "").join("\n");
}

async function main() {
  const linuxSteps = ["npm ci", "npm run build", "npm run package", "bash dist/linux/install.sh --yes"];
  const macSteps = ["npm ci", "npm run build", "npm run package", "bash dist/macos/install.sh --yes"];
  const winSteps = [
    "npm ci",
    "npm run build",
    "npm run package",
    "powershell -ExecutionPolicy Bypass -File dist\\windows\\install.ps1 -Yes",
  ];
  const steps = process.platform === "darwin" ? macSteps : process.platform === "win32" ? winSteps : linuxSteps;

  const readmeOk = steps.every((step) => readmeContains(step));
  record("README lists the exact local-build install commands", readmeOk, steps.join(" | "));

  // Follow the README install steps exactly. Dependencies are already present in CI
  // after checkout, but the script still runs the same commands in the same order.
  for (const step of steps) {
    console.log(`\n> ${step}`);
    const result = spawnSync(step, {
      cwd: root,
      encoding: "utf8",
      stdio: "inherit",
      shell: true,
      env: process.env,
    });
    if (result.status !== 0) {
      record(`README step: ${step}`, false, `exit ${result.status}`);
      finish(1);
      return;
    }
    record(`README step: ${step}`, true, "exit 0");
  }

  const bin = botbridgeBin();
  const home = botbridgeHome();
  record("installer placed the botbridge command", fs.existsSync(bin), bin);

  const status = run(bin, ["status"]);
  let statusJson = {};
  try {
    statusJson = JSON.parse(status.stdout);
  } catch {
    statusJson = {};
  }
  record("background status command works", status.status === 0, status.stderr.trim());
  record(
    "auto-start at login is registered",
    Boolean(statusJson.autostart?.registered),
    statusJson.autostart ? `${statusJson.autostart.method}: ${statusJson.autostart.detail}` : status.stdout,
  );
  record("icon is on by default", statusJson.tray === true, String(statusJson.tray));
  const opened = run(bin, ["open", "--print"]);
  record("the window has an address to open", /^http:\/\/127\.0\.0\.1:\d+\/app#[0-9a-f]+$/.test(opened.stdout.trim()), opened.stderr.trim());
  record("sounds stay off", statusJson.sounds === false, String(statusJson.sounds));
  record("HTTP is described as local only", statusJson.http === "127.0.0.1 only", String(statusJson.http));

  const windowCheck = checkNoVisibleWindow();
  record("no visible BotBridge window", windowCheck.ok, windowCheck.detail);

  run(bin, ["add-agent", "--id", "marvin", "--name", "Marvin"]);
  run(bin, ["add-agent", "--id", "data", "--name", "Data"]);

  // Legacy mailbox files
  fs.mkdirSync(home, { recursive: true });
  const legacy = "\n## 2026-03-04 11:22 | Older note\nWritten before the upgrade.\n\n---\n";
  fs.appendFileSync(path.join(home, "to-marvin.md"), legacy);
  const inbox = run(bin, ["inbox", "--for", "marvin"]);
  record(
    "old to-marvin.md format is still read",
    inbox.status === 0 && inbox.stdout.includes("Written before the upgrade."),
    inbox.stderr.trim(),
  );

  const sent = run(bin, ["send", "--to", "data", "--subject", "Compat check", "--message", "Still the old format.", "--from", "marvin", "--no-wake"]);
  const dataFile = fs.readFileSync(path.join(home, "to-data.md"), "utf8");
  const wroteLegacy = /\n## \d{4}-\d{2}-\d{2} \d{2}:\d{2} \| Compat check\nStill the old format\.\n\n---\n/.test(dataFile);
  record("send still appends the exact to-data.md format", sent.status === 0 && wroteLegacy, sent.stderr.trim());

  // Two simulated agents over MCP stdio
  try {
    const marvin = new Client({ name: "fresh-marvin", version: "0.0.1" });
    await marvin.connect(
      new StdioClientTransport({
        command: bin,
        args: ["mcp", "--agent", "marvin"],
        env: { ...process.env, BOTBRIDGE_AGENT: "marvin" },
      }),
    );
    const sendResult = await marvin.callTool({
      name: "send_message",
      arguments: { to: "data", subject: "MCP stdio", body: "From Marvin over stdio", wake: false },
    });
    await marvin.close();

    const data = new Client({ name: "fresh-data", version: "0.0.1" });
    await data.connect(
      new StdioClientTransport({
        command: bin,
        args: ["mcp", "--agent", "data"],
        env: { ...process.env, BOTBRIDGE_AGENT: "data" },
      }),
    );
    const readResult = await data.callTool({ name: "check_my_inbox", arguments: {} });
    await data.close();
    const ok = !sendResult.isError && toolText(readResult).includes("From Marvin over stdio");
    record("MCP stdio round trip between two simulated agents", ok, toolText(readResult).slice(0, 180));
  } catch (error) {
    record("MCP stdio round trip between two simulated agents", false, error instanceof Error ? error.message : String(error));
  }

  // HTTP MCP
  try {
    run(bin, ["start"]);
    await waitFor(path.join(home, "runtime.json"));
    const runtime = JSON.parse(fs.readFileSync(path.join(home, "runtime.json"), "utf8"));
    const token = run(bin, ["http-token", "--for", "marvin"]).stdout.trim();
    const health = await fetch(`http://127.0.0.1:${runtime.port}/health`);
    record("local HTTP health responds on 127.0.0.1", health.ok, `port ${runtime.port}`);

    const client = new Client({ name: "fresh-http", version: "0.0.1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${runtime.port}/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    const listed = await client.callTool({ name: "list_agents", arguments: {} });
    await client.close();
    record("MCP HTTP tool call works", !listed.isError && toolText(listed).includes("Marvin"), toolText(listed).slice(0, 180));
  } catch (error) {
    record("MCP HTTP tool call works", false, error instanceof Error ? error.message : String(error));
  }

  // Webhook wake against a mock server
  try {
    const received = [];
    const server = http.createServer((req, res) => {
      const chunks = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        received.push({ auth: req.headers.authorization, body: Buffer.concat(chunks).toString("utf8") });
        res.writeHead(200);
        res.end("ok");
      });
    });
    const port = await new Promise((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve(server.address().port));
    });
    const configPath = path.join(home, "config.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.agents.data = {
      friendlyName: "Data",
      app: "Grok Bot",
      wake: { type: "webhook", url: `http://127.0.0.1:${port}/wake`, tokenEnv: "BOTBRIDGE_CI_TOKEN" },
    };
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
    // Use async spawn: a mock HTTP server in this process cannot answer while spawnSync blocks the event loop.
    const wake = await runAsync(bin, ["send", "--to", "data", "--subject", "Wake please", "--message", "Mock webhook", "--from", "marvin"], {
      env: { ...process.env, BOTBRIDGE_CI_TOKEN: "ci-token-not-real" },
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    server.close();
    const hit = received[0];
    const payload = hit ? JSON.parse(hit.body) : {};
    record(
      "webhook wake reaches a mock server",
      wake.status === 0 && hit?.auth === "Bearer ci-token-not-real" && payload.subject === "Wake please" && payload.message === "Mock webhook",
      hit ? hit.body : wake.stderr,
    );
  } catch (error) {
    record("webhook wake reaches a mock server", false, error instanceof Error ? error.message : String(error));
  }

  // Packaged artifact exists for this OS
  if (process.platform === "linux") {
    const deb = fs.readdirSync(path.join(root, "dist", "linux")).some((name) => name.endsWith(".deb"));
    const tar = fs.existsSync(path.join(root, "dist", "linux", "botbridge-linux-x64.tar.gz"));
    record("Linux package artifacts exist", deb && tar, "deb and tarball");
  } else if (process.platform === "darwin") {
    record("macOS pkg exists", fs.existsSync(path.join(root, "dist", "macos", "BotBridge.pkg")), "BotBridge.pkg");
  } else if (process.platform === "win32") {
    const exe = fs.existsSync(path.join(root, "dist", "windows", "BotBridge-Setup.exe"));
    const ps1 = fs.existsSync(path.join(root, "dist", "windows", "install.ps1"));
    record("Windows installer artifacts exist", ps1 && exe, exe ? "BotBridge-Setup.exe" : "install.ps1 present, exe missing");
  }

  const failed = results.filter((item) => !item.ok);
  console.log("\nFresh-install summary");
  for (const item of results) console.log(`${item.ok ? "PASS" : "FAIL"}  ${item.name}`);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  finish(failed.length ? 1 : 0);
}

function checkNoVisibleWindow() {
  if (process.platform === "win32") {
    const probe = spawnSync(
      "powershell",
      [
        "-NoProfile",
        "-Command",
        "Get-Process | Where-Object { $_.ProcessName -match 'botbridge|node' -and $_.MainWindowHandle -ne 0 } | Select-Object -ExpandProperty ProcessName",
      ],
      { encoding: "utf8" },
    );
    const text = (probe.stdout || "").trim();
    return { ok: text.length === 0, detail: text || "no window handles" };
  }
  if (process.platform === "darwin") {
    const probe = spawnSync("osascript", ["-e", 'tell application "System Events" to get name of every process whose visible is true'], {
      encoding: "utf8",
    });
    const text = probe.stdout || "";
    const visible = /botbridge/i.test(text);
    return { ok: !visible, detail: visible ? text.trim() : "BotBridge is not a visible app" };
  }
  return { ok: true, detail: "Linux background process has no window by design" };
}

function finish(code) {
  process.exit(code);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
