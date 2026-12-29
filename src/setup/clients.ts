import fs from "node:fs";
import path from "node:path";
import { getPlatform, type PlatformId } from "../platform/index.js";

export type ConfigFormat = "json-mcpServers" | "json-servers-or-mcp" | "toml-codex";

export interface ClientSpec {
  id: string;
  appName: string;
  friendlyName: string;
  agentId: string;
  platforms: PlatformId[];
  format: ConfigFormat;
  localMcp: boolean;
  limit?: string;
  configPath(userHome: string, env: NodeJS.ProcessEnv): string;
  detect(userHome: string, env: NodeJS.ProcessEnv): boolean;
}

function existsAny(paths: string[]): boolean {
  return paths.some((candidate) => fs.existsSync(candidate));
}

function appPresent(userHome: string, env: NodeJS.ProcessEnv, names: string[]): boolean {
  const hints = getPlatform(env).detectHints(userHome, env);
  for (const dir of hints.applicationDirs) {
    for (const name of names) {
      if (fs.existsSync(path.join(dir, name))) return true;
    }
  }
  return false;
}

export function clientCatalog(): ClientSpec[] {
  return [
    {
      id: "claude-desktop",
      appName: "Claude Desktop",
      friendlyName: "Claude",
      agentId: "claude",
      platforms: ["darwin", "win32", "linux"],
      format: "json-mcpServers",
      localMcp: true,
      configPath(userHome, env) {
        const platform = getPlatform(env).id;
        if (platform === "darwin") {
          return path.join(userHome, "Library", "Application Support", "Claude", "claude_desktop_config.json");
        }
        if (platform === "win32") {
          const roaming = env.APPDATA || path.join(userHome, "AppData", "Roaming");
          const primary = path.join(roaming, "Claude", "claude_desktop_config.json");
          const msix = path.join(
            env.LOCALAPPDATA || path.join(userHome, "AppData", "Local"),
            "Packages",
            "Claude_pzs8sxrjxfjjc",
            "LocalCache",
            "Roaming",
            "Claude",
            "claude_desktop_config.json",
          );
          if (!fs.existsSync(path.dirname(primary)) && fs.existsSync(path.dirname(msix))) return msix;
          return primary;
        }
        return path.join(userHome, ".config", "Claude", "claude_desktop_config.json");
      },
      detect(userHome, env) {
        const config = this.configPath(userHome, env);
        return (
          fs.existsSync(config) ||
          fs.existsSync(path.dirname(config)) ||
          appPresent(userHome, env, ["Claude.app", "Claude", "claude.exe", "Claude.exe"])
        );
      },
    },
    {
      id: "cursor",
      appName: "Cursor",
      friendlyName: "Cursor",
      agentId: "cursor",
      platforms: ["darwin", "win32", "linux"],
      format: "json-mcpServers",
      localMcp: true,
      configPath(userHome) {
        return path.join(userHome, ".cursor", "mcp.json");
      },
      detect(userHome, env) {
        return (
          fs.existsSync(this.configPath(userHome, env)) ||
          fs.existsSync(path.join(userHome, ".cursor")) ||
          appPresent(userHome, env, ["Cursor.app", "Cursor", "cursor.exe", "Cursor.exe"])
        );
      },
    },
    {
      id: "chatgpt-desktop",
      appName: "ChatGPT desktop",
      friendlyName: "ChatGPT",
      agentId: "chatgpt",
      platforms: ["darwin", "win32", "linux"],
      format: "toml-codex",
      localMcp: true,
      limit:
        "ChatGPT on the web cannot use a local BotBridge server. It needs a remote HTTPS connector, which BotBridge does not open. The ChatGPT desktop app can use local MCP through the shared Codex config.",
      configPath(userHome) {
        return path.join(userHome, ".codex", "config.toml");
      },
      detect(userHome, env) {
        return (
          fs.existsSync(this.configPath(userHome, env)) ||
          fs.existsSync(path.join(userHome, ".codex")) ||
          appPresent(userHome, env, ["ChatGPT.app", "ChatGPT", "ChatGPT.exe"])
        );
      },
    },
    {
      id: "claude-code",
      appName: "Claude Code",
      friendlyName: "Claude Code",
      agentId: "claude-code",
      platforms: ["darwin", "win32", "linux"],
      format: "json-mcpServers",
      localMcp: true,
      configPath(userHome) {
        return path.join(userHome, ".claude.json");
      },
      detect(userHome, env) {
        return fs.existsSync(this.configPath(userHome, env)) || fs.existsSync(path.join(userHome, ".claude"));
      },
    },
    {
      id: "vscode",
      appName: "VS Code",
      friendlyName: "VS Code",
      agentId: "vscode",
      platforms: ["darwin", "win32", "linux"],
      format: "json-servers-or-mcp",
      localMcp: true,
      configPath(userHome, env) {
        const platform = getPlatform(env).id;
        if (platform === "darwin") return path.join(userHome, "Library", "Application Support", "Code", "User", "mcp.json");
        if (platform === "win32") {
          const roaming = env.APPDATA || path.join(userHome, "AppData", "Roaming");
          return path.join(roaming, "Code", "User", "mcp.json");
        }
        return path.join(userHome, ".config", "Code", "User", "mcp.json");
      },
      detect(userHome, env) {
        const config = this.configPath(userHome, env);
        return fs.existsSync(config) || fs.existsSync(path.dirname(config));
      },
    },
    {
      id: "windsurf",
      appName: "Windsurf",
      friendlyName: "Windsurf",
      agentId: "windsurf",
      platforms: ["darwin", "win32", "linux"],
      format: "json-mcpServers",
      localMcp: true,
      configPath(userHome, env) {
        const platform = getPlatform(env).id;
        if (platform === "win32") {
          const roaming = env.APPDATA || path.join(userHome, "AppData", "Roaming");
          const modern = path.join(roaming, "devin", "mcp_config.json");
          if (fs.existsSync(modern) || fs.existsSync(path.dirname(modern))) return modern;
          return path.join(userHome, ".codeium", "windsurf", "mcp_config.json");
        }
        const modern = path.join(userHome, ".config", "devin", "mcp_config.json");
        if (fs.existsSync(modern) || fs.existsSync(path.dirname(modern))) return modern;
        return path.join(userHome, ".codeium", "windsurf", "mcp_config.json");
      },
      detect(userHome, env) {
        return (
          fs.existsSync(path.join(userHome, ".codeium", "windsurf")) ||
          fs.existsSync(path.join(userHome, ".config", "devin")) ||
          fs.existsSync(this.configPath(userHome, env)) ||
          appPresent(userHome, env, ["Windsurf.app", "Windsurf"])
        );
      },
    },
  ];
}

export function unsupportedClients(): Array<{ appName: string; limit: string }> {
  return [
    {
      appName: "ChatGPT on the web",
      limit:
        "The website cannot reach a program on your computer. OpenAI’s web connectors need a public HTTPS address. BotBridge stays on this computer and does not create that public link.",
    },
    {
      appName: "Grok Bot",
      limit:
        "Grok Bot does not use the same local MCP settings file as Claude Desktop or Cursor. It can still take part: other AIs leave messages in its mailbox, and BotBridge can wake Grok Bot with a webhook you configure, or Grok Bot can run the botbridge command if it is allowed to use the local shell.",
    },
  ];
}

export { existsAny };
