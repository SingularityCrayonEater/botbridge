import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { launchCommand } from "../src/launch.js";
import { runSetup, undoSetup } from "../src/setup/setup.js";

const previous = { ...process.env };
let fakeUser = "";
let bbHome = "";

afterEach(() => {
  process.env.HOME = previous.HOME;
  process.env.USERPROFILE = previous.USERPROFILE;
  delete process.env.BOTBRIDGE_HOME;
  delete process.env.BOTBRIDGE_PLATFORM;
  delete process.env.BOTBRIDGE_COMMAND;
  if (fakeUser) fs.rmSync(fakeUser, { recursive: true, force: true });
  if (bbHome) fs.rmSync(bbHome, { recursive: true, force: true });
});

describe("setup merge and undo", () => {
  it("backs up, merges without removing other servers, and undoes", () => {
    fakeUser = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-user-"));
    bbHome = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-home-"));
    process.env.HOME = fakeUser;
    process.env.USERPROFILE = fakeUser;
    process.env.BOTBRIDGE_HOME = bbHome;
    process.env.BOTBRIDGE_PLATFORM = "linux";
    process.env.BOTBRIDGE_COMMAND = "/opt/botbridge/botbridge";

    const cursorDir = path.join(fakeUser, ".cursor");
    fs.mkdirSync(cursorDir, { recursive: true });
    const cursorConfig = path.join(cursorDir, "mcp.json");
    fs.writeFileSync(
      cursorConfig,
      JSON.stringify({ mcpServers: { other: { command: "keep-me", args: [] } } }, null, 2),
    );

    const report = runSetup(process.env);
    expect(report.changes.some((change) => change.clientId === "cursor" && change.status !== "error")).toBe(true);
    const merged = JSON.parse(fs.readFileSync(cursorConfig, "utf8")) as {
      mcpServers: Record<string, { command: string; env?: { BOTBRIDGE_AGENT?: string } }>;
    };
    expect(merged.mcpServers.other?.command).toBe("keep-me");
    expect(merged.mcpServers.botbridge?.command).toBe("/opt/botbridge/botbridge");
    expect(merged.mcpServers.botbridge?.env?.BOTBRIDGE_AGENT).toBe("cursor");
    expect(fs.existsSync(path.join(bbHome, "backups"))).toBe(true);

    const undone = undoSetup(process.env);
    expect(undone.changes.length).toBeGreaterThan(0);
    const restored = JSON.parse(fs.readFileSync(cursorConfig, "utf8")) as { mcpServers: Record<string, unknown> };
    expect(restored.mcpServers.other).toBeTruthy();
    expect(restored.mcpServers.botbridge).toBeUndefined();
  });

  it("undo removes the empty folders setup made, and only those", () => {
    fakeUser = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-user-"));
    bbHome = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-home-"));
    Object.assign(process.env, { HOME: fakeUser, USERPROFILE: fakeUser, BOTBRIDGE_HOME: bbHome, BOTBRIDGE_PLATFORM: "darwin", BOTBRIDGE_COMMAND: "/opt/botbridge/botbridge" });
    fs.mkdirSync(path.join(fakeUser, "Applications", "Claude.app"), { recursive: true });
    const library = path.join(fakeUser, "Library");
    const claude = path.join(library, "Application Support", "Claude");

    runSetup(process.env, ["claude-desktop"]);
    runSetup(process.env, ["claude-desktop"]);
    expect(fs.existsSync(path.join(claude, "claude_desktop_config.json"))).toBe(true);
    undoSetup(process.env);
    expect(fs.existsSync(library)).toBe(false);

    runSetup(process.env, ["claude-desktop"]);
    fs.writeFileSync(path.join(claude, "other.json"), "{}");
    undoSetup(process.env);
    expect(fs.readdirSync(claude)).toEqual(["other.json"]);
  });

  it("keeps a command path with spaces in one piece", () => {
    fakeUser = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge user "));
    const command = path.join(fakeUser, "botbridge.cmd");
    fs.writeFileSync(command, "");
    expect(launchCommand(["mcp"], { BOTBRIDGE_COMMAND: command })).toEqual({ command, args: ["mcp"] });
    expect(launchCommand(["mcp"], { BOTBRIDGE_COMMAND: "node cli.js" })).toEqual({ command: "node", args: ["cli.js", "mcp"] });
  });

  it("undo still removes BotBridge after setup is run twice", () => {
    fakeUser = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-user-"));
    bbHome = fs.mkdtempSync(path.join(os.tmpdir(), "botbridge-home-"));
    process.env.HOME = fakeUser;
    process.env.USERPROFILE = fakeUser;
    process.env.BOTBRIDGE_HOME = bbHome;
    process.env.BOTBRIDGE_PLATFORM = "linux";
    process.env.BOTBRIDGE_COMMAND = "/opt/botbridge/botbridge";

    fs.mkdirSync(path.join(fakeUser, ".cursor"), { recursive: true });
    fs.mkdirSync(path.join(fakeUser, ".codeium", "windsurf"), { recursive: true });
    runSetup(process.env, ["cursor"]);
    runSetup(process.env, ["windsurf"]);
    expect(undoSetup(process.env).changes.map((change) => change.clientId).sort()).toEqual(["cursor", "windsurf"]);
    runSetup(process.env);
    runSetup(process.env);
    undoSetup(process.env);
    const cursorConfig = path.join(fakeUser, ".cursor", "mcp.json");
    if (fs.existsSync(cursorConfig)) {
      const restored = JSON.parse(fs.readFileSync(cursorConfig, "utf8")) as { mcpServers?: Record<string, unknown> };
      expect(restored.mcpServers?.botbridge).toBeUndefined();
    }
  });
});
