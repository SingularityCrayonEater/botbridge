#!/usr/bin/env node
/**
 * Runs the installer people download (.pkg or .exe), checks BotBridge works, installs again on top,
 * then removes it the way the README says. Only for throwaway CI computers: it changes the real login.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

if (process.env.BOTBRIDGE_CI !== "1" || !process.env.GITHUB_ACTIONS) {
  console.error("This test installs and removes BotBridge on this computer, so it only runs on GitHub.");
  process.exit(1);
}

const windows = process.platform === "win32";
const home = os.homedir();
const local = process.env.LOCALAPPDATA ?? "";
const scriptBin = windows ? path.join(local, "BotBridge", "botbridge.cmd") : path.join(home, ".local", "bin", "botbridge");
const bin = windows ? scriptBin : "/usr/local/bin/botbridge";
const node = windows ? path.join(local, "BotBridge", "node.exe") : "/usr/local/botbridge/node";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failed = 0;

function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : ` - ${detail}`}`);
  if (!ok) failed += 1;
}

function run(command, args, timeout = 120_000) {
  const shell = command.endsWith(".cmd");
  const result = spawnSync(shell ? `"${command}"` : command, args, { encoding: "utf8", timeout, shell });
  return { ok: result.status === 0, text: `${result.stdout ?? ""}${result.stderr ?? ""}${result.error ?? ""}`.trim(), out: result.stdout ?? "" };
}

async function until(test, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) if (await test()) return true;
  return false;
}

async function answers() {
  try {
    const { port } = JSON.parse(fs.readFileSync(path.join(home, "BotBridge", "runtime.json"), "utf8"));
    return (await fetch(`http://127.0.0.1:${port}/health`)).ok;
  } catch {
    return false;
  }
}

const install = () =>
  windows
    ? run(path.resolve("dist/windows/BotBridge-Setup.exe"), ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"])
    : run("sudo", ["installer", "-pkg", path.resolve("dist/macos/BotBridge.pkg"), "-target", "/"]);

// Clear away the copy left by the install script test.
for (const args of [["setup", "--undo"], ["uninstall-autostart"], ["stop"]]) run(scriptBin, args);
await sleep(1500);
fs.rmSync(windows ? path.join(local, "BotBridge") : path.join(home, "Library", "Application Support", "BotBridge"), { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
if (!windows) fs.rmSync(scriptBin, { force: true });
check("starts with no BotBridge running", !(await answers()));

for (const round of ["first install", "install again on top"]) {
  const installed = install();
  check(`${round}: installer finishes`, installed.ok, installed.text);
  check(`${round}: its own Node is there`, fs.existsSync(node), node);
  const about = run(bin, ["about"]);
  check(`${round}: command works`, about.ok && about.text.includes("BotBridge"), about.text);
  check(`${round}: running in the background`, await until(answers));
  const status = run(bin, ["status"]);
  let autostart = false;
  try {
    autostart = JSON.parse(status.out).autostart.registered === true;
  } catch {
    // Reported below.
  }
  check(`${round}: starts at login`, autostart, status.text);
}

const opened = run(bin, ["open", "--print"]);
check("window opens", /^http:\/\/127\.0\.0\.1:\d+\/app#[0-9a-f]+$/.test(opened.out.trim()), opened.text);
if (!windows) {
  check("Mac app is in Applications", fs.existsSync("/Applications/BotBridge.app"));
  const plist = fs.readFileSync(path.join(home, "Library", "LaunchAgents", "com.botbridge.agent.plist"), "utf8");
  check("login start uses the installed copy", plist.includes("/usr/local/bin/botbridge"), plist);
  check("Mac app is running", await until(() => run("pgrep", ["-f", "/Applications/BotBridge.app"]).ok));
}

run(bin, ["add-agent", "--id", "keeper", "--name", "Keeper"]);
if (windows) {
  const removed = run(path.join(local, "BotBridge", "unins000.exe"), ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"]);
  check("uninstaller finishes", removed.ok, removed.text);
  check("scheduled task is gone", !run("schtasks", ["/Query", "/TN", "BotBridge"]).ok);
} else {
  for (const args of [["setup", "--undo"], ["uninstall-autostart"], ["stop"]]) run(bin, args);
  run("pkill", ["-f", "/Applications/BotBridge.app"]);
  run("sudo", ["rm", "-rf", "/Applications/BotBridge.app", "/usr/local/botbridge", "/usr/local/bin/botbridge"]);
  check("Mac forgets the installer", run("sudo", ["pkgutil", "--forget", "com.botbridge.pkg"]).ok);
}
check("program is removed", await until(() => !fs.existsSync(node) && !fs.existsSync(bin)), windows && fs.existsSync(path.dirname(node)) ? fs.readdirSync(path.dirname(node)).join(", ") : "");
check("nothing is left running", await until(async () => !(await answers())));
check("messages are kept", fs.existsSync(path.join(home, "BotBridge", "to-keeper.md")));

console.log(failed ? `\n${failed} installer checks failed` : "\nAll installer checks passed");
process.exit(failed ? 1 : 0);
