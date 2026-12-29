import { spawn } from "node:child_process";
import { loadConfig, resolveAgentId, tokenFromWake } from "./config.js";
import { logLine } from "./log.js";
import { homePaths } from "./paths.js";

export interface WakePayload {
  from: string;
  subject: string;
  message: string;
  id?: string;
  to?: string;
}

export interface WakeResult {
  ok: boolean;
  skipped?: boolean;
  detail: string;
}

export async function wakeAgent(
  agentName: string,
  payload: WakePayload,
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<WakeResult> {
  const config = loadConfig(env);
  const agentId = resolveAgentId(agentName, config);
  if (!agentId) return { ok: false, detail: `No agent named ${agentName}` };
  if (config.paused) return { ok: true, skipped: true, detail: "BotBridge is paused" };
  if (config.agents[agentId]?.connected === false) return { ok: false, detail: `${agentName} is not connected` };
  const wake = config.agents[agentId]?.wake ?? null;
  if (!wake) return { ok: true, skipped: true, detail: "No wake hook configured" };

  if (wake.type === "webhook") {
    const token = tokenFromWake(wake, homePaths(env).home, env);
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const body = {
      from: payload.from,
      subject: payload.subject,
      message: payload.message,
      to: agentId,
      id: payload.id,
    };
    try {
      const response = await fetchImpl(wake.url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      const detail = `webhook ${response.status}`;
      logLine(`wake ${agentId}: ${detail}`, env);
      return { ok: response.ok, detail };
    } catch (error) {
      const detail = error instanceof Error ? error.message : "webhook failed";
      logLine(`wake ${agentId} failed: ${detail}`, env);
      return { ok: false, detail };
    }
  }

  if (!wake.command.length) return { ok: false, detail: "Wake command is empty" };
  const [command, ...args] = wake.command;
  const result = await runCommand(command!, args, {
    ...env,
    BOTBRIDGE_WAKE_AGENT: agentId,
    BOTBRIDGE_WAKE_FROM: payload.from,
    BOTBRIDGE_WAKE_SUBJECT: payload.subject,
  });
  logLine(`wake ${agentId}: command exit ${result}`, env);
  return { ok: result === 0, detail: `command exit ${result}` };
}

function runCommand(command: string, args: string[], env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env, stdio: "ignore", windowsHide: true });
    const timer = setTimeout(() => {
      child.kill();
      resolve(124);
    }, 15000);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code ?? 1);
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve(1);
    });
  });
}
