import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { loadConfig } from "./config.js";
import { logLine } from "./log.js";
import { createBotBridgeServer } from "./mcp.js";
import { agentHttpToken, sameSecret } from "./secrets.js";
import { createWindowHandler } from "./window.js";

export interface HttpHandle {
  port: number;
  close: () => Promise<void>;
}

function readBearer(req: IncomingMessage): string | undefined {
  const header = req.headers.authorization;
  if (!header) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match?.[1]?.trim();
}

export async function startHttpServer(env: NodeJS.ProcessEnv = process.env, onRemove: () => void = () => undefined): Promise<HttpHandle> {
  const config = loadConfig(env);
  const windowHandler = createWindowHandler(env, onRemove);
  // One handler per AI, chosen by its token.
  const handlers = new Map<string, { close: () => unknown; node: ReturnType<typeof toNodeHandler> }>();
  const handlerFor = (agentId: string) => {
    let found = handlers.get(agentId);
    if (!found) {
      const handler = createMcpHandler(() => createBotBridgeServer({ ...env, BOTBRIDGE_AGENT: agentId }));
      found = { close: () => handler.close(), node: toNodeHandler(handler) };
      handlers.set(agentId, found);
    }
    return found.node;
  };
  const validateHost = localhostHostValidation();
  const validateOrigin = localhostOriginValidation();

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (!validateHost(req, res) || !validateOrigin(req, res)) return;

    const url = req.url ?? "/";
    if (req.method === "GET" && (url === "/health" || url === "/")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, name: "botbridge", bind: "127.0.0.1" }));
      return;
    }

    if (windowHandler(req, res)) return;

    if (!url.startsWith("/mcp")) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not found" }));
      return;
    }

    const given = readBearer(req);
    const agentId = Object.keys(loadConfig(env).agents).find((id) => sameSecret(given, agentHttpToken(id, env)));
    if (!agentId) {
      res.writeHead(401, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }

    void handlerFor(agentId)(req, res);
  });

  const port = await listenLocal(server, config.http.port);
  logLine(`http mcp listening on 127.0.0.1:${port}`, env);
  return {
    port,
    close: () =>
      new Promise((resolve, reject) => {
        for (const handler of handlers.values()) void handler.close();
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

function listenLocal(server: ReturnType<typeof createServer>, preferred: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const tryPort = (port: number, attemptsLeft: number) => {
      const onError = (error: NodeJS.ErrnoException) => {
        server.off("error", onError);
        if (error.code === "EADDRINUSE" && attemptsLeft > 0) {
          tryPort(port + 1, attemptsLeft - 1);
          return;
        }
        reject(error);
      };
      server.once("error", onError);
      server.listen(port, "127.0.0.1", () => {
        server.off("error", onError);
        const address = server.address();
        if (address && typeof address === "object") resolve(address.port);
        else reject(new Error("BotBridge HTTP server did not bind a port."));
      });
    };
    tryPort(preferred, 10);
  });
}
