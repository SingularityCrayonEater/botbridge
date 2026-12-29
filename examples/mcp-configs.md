# Copy-paste MCP settings

Replace `/FULL/PATH/TO/botbridge` with the installed command.

## Claude Desktop

```json
{
  "mcpServers": {
    "botbridge": {
      "command": "/FULL/PATH/TO/botbridge",
      "args": ["mcp", "--agent", "claude"],
      "env": { "BOTBRIDGE_AGENT": "claude" }
    }
  }
}
```

## Cursor

```json
{
  "mcpServers": {
    "botbridge": {
      "type": "stdio",
      "command": "/FULL/PATH/TO/botbridge",
      "args": ["mcp", "--agent", "cursor"],
      "env": { "BOTBRIDGE_AGENT": "cursor" }
    }
  }
}
```

## ChatGPT desktop

```toml
[mcp_servers.botbridge]
command = "/FULL/PATH/TO/botbridge"
args = ["mcp", "--agent", "chatgpt"]

[mcp_servers.botbridge.env]
BOTBRIDGE_AGENT = "chatgpt"
```

ChatGPT on the web cannot use this local connection.
