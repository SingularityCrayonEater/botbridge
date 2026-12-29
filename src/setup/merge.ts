export interface McpLaunch {
  command: string;
  args: string[];
  agentId: string;
}

const BEGIN = "# BEGIN BotBridge";
const END = "# END BotBridge";

export function mergeJsonConfig(raw: string | undefined, format: "json-mcpServers" | "json-servers-or-mcp", launch: McpLaunch): string {
  const data = raw && raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
  const key = format === "json-servers-or-mcp" && data.servers && !data.mcpServers ? "servers" : "mcpServers";
  const current = (data[key] as Record<string, unknown> | undefined) ?? {};
  current.botbridge = {
    command: launch.command,
    args: launch.args,
    env: { BOTBRIDGE_AGENT: launch.agentId },
  };
  data[key] = current;
  return `${JSON.stringify(data, null, 2)}\n`;
}

export function removeJsonBotBridge(raw: string): string {
  const data = JSON.parse(raw) as Record<string, unknown>;
  for (const key of ["mcpServers", "servers"]) {
    const current = data[key] as Record<string, unknown> | undefined;
    if (current && "botbridge" in current) {
      delete current.botbridge;
      data[key] = current;
    }
  }
  return `${JSON.stringify(data, null, 2)}\n`;
}

export function mergeTomlConfig(raw: string | undefined, launch: McpLaunch): string {
  const block = tomlBlock(launch);
  const existing = raw ?? "";
  if (existing.includes(BEGIN) && existing.includes(END)) {
    return existing.replace(new RegExp(`${escapeReg(BEGIN)}[\\s\\S]*?${escapeReg(END)}\\n?`), `${block}\n`);
  }
  if (/\[mcp_servers\.botbridge\]/.test(existing)) {
    return existing;
  }
  const prefix = existing && !existing.endsWith("\n") ? `${existing}\n` : existing;
  return `${prefix}${prefix ? "\n" : ""}${block}\n`;
}

export function removeTomlBotBridge(raw: string): string {
  if (raw.includes(BEGIN) && raw.includes(END)) {
    return raw.replace(new RegExp(`\\n?${escapeReg(BEGIN)}[\\s\\S]*?${escapeReg(END)}\\n?`), "\n").replace(/^\n+/, "");
  }
  return raw;
}

function tomlBlock(launch: McpLaunch): string {
  const args = launch.args.map((arg) => JSON.stringify(arg)).join(", ");
  return `${BEGIN}
[mcp_servers.botbridge]
command = ${JSON.stringify(launch.command)}
args = [${args}]

[mcp_servers.botbridge.env]
BOTBRIDGE_AGENT = ${JSON.stringify(launch.agentId)}
${END}`;
}

function escapeReg(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
