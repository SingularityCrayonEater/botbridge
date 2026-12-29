import http from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { ensureHome, loadConfig, saveConfig } from "../src/config.js";
import { wakeAgent } from "../src/wake.js";
import { cleanHome, homeWithTwo } from "./helpers.js";

let home = "";
let server: http.Server | undefined;

afterEach(async () => {
  if (server) {
    await new Promise<void>((resolve) => server!.close(() => resolve()));
    server = undefined;
  }
  if (home) cleanHome(home);
  home = "";
});

describe("wake hooks", () => {
  it("POSTs the legacy JSON payload with a bearer token to a mock server", async () => {
    home = homeWithTwo();
    ensureHome();

    const received: { headers: http.IncomingHttpHeaders; body: string }[] = [];
    server = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk as Buffer));
      req.on("end", () => {
        received.push({ headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
        res.writeHead(200);
        res.end("ok");
      });
    });
    const port = await new Promise<number>((resolve) => {
      server!.listen(0, "127.0.0.1", () => {
        const address = server!.address();
        resolve(typeof address === "object" && address ? address.port : 0);
      });
    });

    const config = loadConfig();
    config.agents.data = {
      friendlyName: "Data",
      app: "Grok Bot",
      wake: { type: "webhook", url: `http://127.0.0.1:${port}/wake`, tokenEnv: "BOTBRIDGE_TEST_TOKEN" },
    };
    saveConfig(config);
    process.env.BOTBRIDGE_TEST_TOKEN = "test-token-not-a-real-secret";

    const result = await wakeAgent("data", { from: "marvin", subject: "Ping", message: "Please check mail." });
    expect(result.ok).toBe(true);
    expect(received).toHaveLength(1);
    expect(received[0]?.headers.authorization).toBe("Bearer test-token-not-a-real-secret");
    expect(JSON.parse(received[0]!.body)).toMatchObject({
      from: "marvin",
      subject: "Ping",
      message: "Please check mail.",
    });
    delete process.env.BOTBRIDGE_TEST_TOKEN;
  });

  it("runs a local wake command", async () => {
    home = homeWithTwo();
    const config = ensureHome();
    config.agents.marvin = {
      friendlyName: "Marvin",
      wake: { type: "command", command: [process.execPath, "-e", "process.exit(0)"] },
    };
    saveConfig(config);
    const result = await wakeAgent("marvin", { from: "data", subject: "Hi", message: "Hello" });
    expect(result.ok).toBe(true);
  });
});
