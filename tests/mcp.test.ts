import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { afterEach, describe, expect, it } from "vitest";
import { ensureHome } from "../src/config.js";
import { agentHttpToken } from "../src/secrets.js";
import { sendMessage } from "../src/mailbox.js";
import { cleanHome, homeWithTwo } from "./helpers.js";

let home = "";
let daemon: ChildProcess | undefined;

afterEach(async () => {
  if (daemon && !daemon.killed) {
    daemon.kill("SIGTERM");
    daemon = undefined;
  }
  if (home) cleanHome(home);
  home = "";
});

function toolText(result: { content?: Array<{ type: string; text?: string }> }): string {
  return (result.content ?? []).map((block) => block.text ?? "").join("\n");
}

describe("MCP tools", () => {
  it("lets two simulated agents exchange mail over stdio", async () => {
    home = homeWithTwo();
    ensureHome();
    const cli = path.resolve("dist/botbridge.cjs");

    const marvin = new Client({ name: "marvin-sim", version: "0.0.1" });
    await marvin.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, "mcp", "--agent", "marvin"],
        env: { ...process.env, BOTBRIDGE_HOME: home, BOTBRIDGE_AGENT: "marvin" },
      }),
    );

    const tools = await marvin.listTools();
    const names = tools.tools.map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining(["send_message", "read_inbox", "check_my_inbox", "mark_read", "list_agents", "attach_file", "wake_agent"]));

    const sent = await marvin.callTool({
      name: "send_message",
      arguments: { to: "Data", subject: "Hello Data", body: "Can you see this?", wake: false },
    });
    expect(sent.isError).toBeFalsy();
    await marvin.close();

    const data = new Client({ name: "data-sim", version: "0.0.1" });
    await data.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, "mcp", "--agent", "data"],
        env: { ...process.env, BOTBRIDGE_HOME: home, BOTBRIDGE_AGENT: "data" },
      }),
    );
    const inbox = await data.callTool({ name: "check_my_inbox", arguments: { unreadOnly: true } });
    expect(toolText(inbox)).toContain("Can you see this?");
    const parsed = JSON.parse(toolText(inbox)) as Array<{ id: string }>;
    const marked = await data.callTool({ name: "mark_read", arguments: { messageId: parsed[0]!.id } });
    expect(marked.isError).toBeFalsy();
    await data.close();
  });

  it("stops two AIs doing the same job, and tells them to work as a team", async () => {
    home = homeWithTwo();
    ensureHome();
    const connect = async (agent: string) => {
      const client = new Client({ name: `${agent}-sim`, version: "0.0.1" });
      await client.connect(
        new StdioClientTransport({
          command: process.execPath,
          args: [path.resolve("dist/botbridge.cjs"), "mcp", "--agent", agent],
          env: { ...process.env, BOTBRIDGE_HOME: home, BOTBRIDGE_AGENT: agent },
        }),
      );
      return client;
    };
    const [marvin, data] = await Promise.all([connect("marvin"), connect("data")]);
    expect(marvin.getInstructions()).toContain("claim_job");

    // Both ask at once: exactly one gets it.
    const both = await Promise.all([marvin, data].map((client) => client.callTool({ name: "claim_job", arguments: { job: "Web page" } })));
    expect(both.filter((result) => result.isError)).toHaveLength(1);
    const [winner, loser] = both[0]!.isError ? [data, marvin] : [marvin, data];
    const again = await loser.callTool({ name: "claim_job", arguments: { job: " web  PAGE " } });
    expect(toolText(again)).toContain("already doing");
    expect((await loser.callTool({ name: "finish_job", arguments: { job: "Web page", result: "x" } })).isError).toBe(true);

    const other = await loser.callTool({ name: "claim_job", arguments: { job: "Newsletter" } });
    expect(JSON.parse(toolText(other)).othersUnderWay).toMatchObject([{ job: "Web page" }]);
    expect((await winner.callTool({ name: "finish_job", arguments: { job: "web page", result: "Saved on the Desktop" } })).isError).toBeFalsy();
    expect(toolText(await loser.callTool({ name: "team_jobs", arguments: {} }))).toContain("Saved on the Desktop");
    expect((await loser.callTool({ name: "claim_job", arguments: { job: "Web page" } })).isError).toBeFalsy();

    // A claim left for over a day can be taken over.
    const file = path.join(home, "team.json");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll(/"since": "[^"]+"/g, '"since": "2020-01-01T00:00:00.000Z"'));
    expect((await winner.callTool({ name: "claim_job", arguments: { job: "Newsletter" } })).isError).toBeFalsy();
    await Promise.all([marvin.close(), data.close()]);
  });

  it("serves the same tools over local HTTP", async () => {
    home = homeWithTwo();
    ensureHome();
    const cli = path.resolve("dist/botbridge.cjs");
    daemon = spawn(process.execPath, [cli, "serve"], {
      env: { ...process.env, BOTBRIDGE_HOME: home, CI: "1" },
      stdio: "ignore",
    });
    await sendMessage({ from: "marvin", to: "data", subject: "Private", body: "For Data only", wake: false });

    const runtimePath = path.join(home, "runtime.json");
    const started = Date.now();
    while (!fs.existsSync(runtimePath)) {
      if (Date.now() - started > 8000) throw new Error("daemon did not start");
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const runtime = JSON.parse(fs.readFileSync(runtimePath, "utf8")) as { port: number };
    const token = agentHttpToken("marvin");

    const health = await fetch(`http://127.0.0.1:${runtime.port}/health`);
    expect(health.ok).toBe(true);

    const denied = await fetch(`http://127.0.0.1:${runtime.port}/mcp`, { method: "POST" });
    expect(denied.status).toBe(401);

    const client = new Client({ name: "http-sim", version: "0.0.1" });
    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${runtime.port}/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
    });
    await client.connect(transport);
    const listed = await client.callTool({ name: "list_agents", arguments: {} });
    expect(toolText(listed)).toContain("Marvin");
    // The token decides who is asking. Naming another AI changes nothing.
    const other = await client.callTool({ name: "read_inbox", arguments: { agent: "data" } });
    expect(toolText(other)).not.toContain("For Data only");
    await client.callTool({ name: "send_message", arguments: { to: "data", subject: "Who", body: "am I", from: "human", wake: false } });
    const state = JSON.parse(fs.readFileSync(path.join(home, "state", "data.json"), "utf8")) as { messages: Array<{ subject: string; from: string }> };
    expect(state.messages.find((msg) => msg.subject === "Who")?.from).toBe("marvin");
    await client.close();

    const raw = fs.readFileSync(path.join(home, "secrets", "http.token"), "utf8").trim();
    const master = await fetch(`http://127.0.0.1:${runtime.port}/mcp`, { method: "POST", headers: { authorization: `Bearer ${raw}` } });
    expect(master.status).toBe(401);
  });
});
