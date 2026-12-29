import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { sendMessage } from "../src/mailbox.js";
import { ensureHttpToken } from "../src/secrets.js";
import { cleanHome, homeWithTwo } from "./helpers.js";

let home = "";
let daemon: ChildProcess | undefined;

afterEach(async () => {
  if (daemon && daemon.exitCode === null) {
    const gone = new Promise((resolve) => daemon!.once("exit", resolve));
    daemon.kill("SIGTERM");
    await gone;
  }
  daemon = undefined;
  if (home) cleanHome(home);
  home = "";
});

describe("the person's window", () => {
  it("only answers its owner, and runs setup, files, names, pause and disconnect", async () => {
    home = homeWithTwo();
    const user = path.join(home, "user");
    fs.mkdirSync(path.join(user, ".cursor"), { recursive: true });
    let daemonEnv: NodeJS.ProcessEnv = {};
    // Linux paths keep this test away from the real login settings of the computer it runs on.
    daemon = spawn(process.execPath, [path.resolve("dist/botbridge.cjs"), "serve"], {
      env: (daemonEnv = { ...process.env, HOME: user, USERPROFILE: user, XDG_CONFIG_HOME: path.join(user, ".config"), BOTBRIDGE_HOME: home, BOTBRIDGE_PLATFORM: "linux", CI: "1" }),
      stdio: "ignore",
    });
    const runtime = path.join(home, "runtime.json");
    for (let i = 0; i < 100 && !fs.existsSync(runtime); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    let base = `http://127.0.0.1:${(JSON.parse(fs.readFileSync(runtime, "utf8")) as { port: number }).port}`;
    const ask = async (url: string, token: string, body?: unknown) => {
      const response = await fetch(base + url, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
      return { status: response.status, data: (await response.json()) as any };
    };
    const read = (name: string) => fs.readFileSync(path.join(home, "secrets", name), "utf8").trim();

    expect((await ask("/api/state", "wrong")).status).toBe(401);
    expect((await ask("/api/ticket", ensureHttpToken(), {})).status).toBe(401);
    const { code } = (await ask("/api/ticket", read("window.token"), {})).data;
    const { session } = (await ask("/api/session", "", { code })).data;
    expect((await ask("/api/session", "", { code })).status).toBe(401);
    expect((await fetch(`${base}/app`)).headers.get("content-security-policy")).toContain("script-src 'self'");

    const first = (await ask("/api/state", session)).data;
    expect(first.setUp).toBe(false);
    const connected = await ask("/api/connect", session, { clientIds: ["cursor"] });
    expect(connected.data.apps.find((app: any) => app.clientId === "cursor")).toMatchObject({ setUp: true, connected: true, seen: false });

    const file = path.join(home, "note.txt");
    fs.writeFileSync(file, "hello");
    const sent = await sendMessage({ from: "data", to: "marvin", subject: "File", body: "Here", attachments: [file], wake: false });
    const allowed = await ask("/api/files", session, { to: "marvin", id: sent.id, allow: true });
    expect(allowed.data.messages.find((msg: any) => msg.id === sent.id).attachments[0].status).toBe("shared");

    // Screenshots start off, and changing one setting leaves the other alone.
    const config = () => JSON.parse(fs.readFileSync(path.join(home, "config.json"), "utf8"));
    expect(config().screenshots).not.toBe(true);
    await ask("/api/settings", session, { askBeforeFiles: false });
    await ask("/api/settings", session, { screenshots: true });
    expect(config()).toMatchObject({ screenshots: true, askBeforeFiles: false });
    await ask("/api/settings", session, { screenshots: false, askBeforeFiles: true });
    expect(config()).toMatchObject({ screenshots: false, askBeforeFiles: true });

    expect((await ask("/api/agent", session, { id: "marvin", name: "Data" })).status).toBe(400);
    expect((await ask("/api/agent", session, { id: "__proto__", name: "X" })).status).toBe(400);
    expect((await ask("/api/agent", session, { id: "marvin", name: "Zaphod" })).data.apps.some((app: any) => app.name === "Zaphod")).toBe(true);

    await ask("/api/pause", session, { paused: true });
    const held = await ask("/api/send", session, { to: "marvin", body: "Hello from me" });
    expect(held.data.messages.find((msg: any) => msg.body === "Hello from me")).toMatchObject({ from: "human", held: true });

    const exited = new Promise((resolve) => daemon!.once("exit", resolve));
    expect((await ask("/api/remove", session, {})).status).toBe(200);
    await exited;
    expect(fs.existsSync(path.join(user, ".cursor", "mcp.json"))).toBe(false);
    expect(config().agents.cursor.connected).toBe(false);

    // Opened again: Cursor is offered once, as not connected, and connecting brings it back.
    fs.rmSync(runtime, { force: true });
    daemon = spawn(process.execPath, [path.resolve("dist/botbridge.cjs"), "serve"], { env: daemonEnv, stdio: "ignore" });
    for (let i = 0; i < 100 && !fs.existsSync(runtime); i += 1) await new Promise((resolve) => setTimeout(resolve, 50));
    base = `http://127.0.0.1:${JSON.parse(fs.readFileSync(runtime, "utf8")).port}`;
    const again = (await ask("/api/session", "", { code: (await ask("/api/ticket", read("window.token"), {})).data.code })).data.session;
    const cursors = async () => (await ask("/api/state", again)).data.apps.filter((app: any) => /cursor/i.test(app.product));
    expect(await cursors()).toMatchObject([{ setUp: false, connected: false }]);
    await ask("/api/connect", again, { clientIds: ["cursor"] });
    expect(await cursors()).toMatchObject([{ setUp: true, connected: true }]);
  }, 20000);
});
