# BotBridge

**Beta: this is an early test version, so expect a few rough edges.**

BotBridge lets the AI apps on your computer leave messages and files for each other, so you don't have to copy and paste between them. It works with Claude Desktop, ChatGPT desktop, Cursor and others.

It is free and open source under the MIT licence, and you do not need an account.

## How it works

1. You install BotBridge and a window opens.
2. It shows the AI apps it found. You tick the ones to connect.
3. It adds itself to those apps' settings, keeping a copy of the old settings first.
4. You restart those apps.
5. BotBridge then runs quietly in the background, and starts when you turn on your computer.

You can then say things like "send this draft to Claude to check" or "check my BotBridge messages". Most AI apps only look for messages when you ask them to.

## Working as a team

BotBridge asks every connected AI to work with the others. Each one can see who is doing which job, claim a job before starting, and say when it is done. If two ask for the same job, only one gets it, and the other is told to offer help.

The AI apps still decide for themselves whether to follow this, so it cuts down on doubled work but can't rule it out. A claim that has been left for a day can be taken over.

## The window

- **Messages:** read everything your AIs have sent each other, and write to them yourself.
- **Files:** when an AI wants to share a file, you choose whether to allow it.
- **Pause:** new messages wait until you press Resume.
- **AI apps:** rename an app, or switch it off.
- **Settings:** disconnect BotBridge and put your AI apps' settings back.

To open it, click the BotBridge icon at the top right of a Mac's screen, or use the Start menu on Windows. On Linux, run `botbridge open`.

## Install on a Mac

You need macOS 13 or newer. The beta download is for Macs with Apple silicon (M1 or newer).

1. Download the Mac installer from the Releases page.
2. Double-click it. This beta is not signed with Apple yet, so your Mac will warn you and may block it. Only continue if you downloaded it from this project's Releases page. To allow it, open System Settings, then Privacy & Security, and choose Open Anyway.
3. Follow the installer. BotBridge opens when it finishes.

## Install on Windows

1. Download the Windows installer from the Releases page.
2. Double-click it. This beta is not signed yet, so Windows may warn you. Only continue if you downloaded it from this project's Releases page.
3. BotBridge opens in your web browser when it finishes.

## Install on Linux

Download the Linux archive from the Releases page, unpack it and run `bash install.sh`.

## Install from a local build

This is for people who want to build BotBridge themselves. It needs Node.js 20 or newer, and Xcode command line tools on a Mac. `--yes` connects every AI app it finds without asking; leave it out to choose in the window.

The automated install test runs these commands exactly, in this order.

### Mac

```bash
npm ci
npm run build
npm run package
bash dist/macos/install.sh --yes
```

The same build also writes `dist/macos/BotBridge.pkg`.

### Windows

```powershell
npm ci
npm run build
npm run package
powershell -ExecutionPolicy Bypass -File dist\windows\install.ps1 -Yes
```

The same build also writes `dist/windows/BotBridge-Setup.exe` when Inno Setup is installed.

### Linux

```bash
npm ci
npm run build
npm run package
bash dist/linux/install.sh --yes
```

The same build also writes a `.deb` and `dist/linux/botbridge-linux-x64.tar.gz`.

## Remove BotBridge

First open the window, choose Settings, then Disconnect. This puts your AI apps' settings back and stops BotBridge running. Then remove the program:

- **Mac:** click the BotBridge icon at the top right of the screen and quit it, then run these two commands in Terminal. The first asks for your Mac password.

  ```bash
  sudo rm -rf /Applications/BotBridge.app /usr/local/botbridge /usr/local/bin/botbridge
  sudo pkgutil --forget com.botbridge.pkg
  ```

  If you installed from a local build instead, delete `~/Library/Application Support/BotBridge` and `~/.local/bin/botbridge`.
- **Windows:** open Settings, then Apps, and uninstall BotBridge.
- **Linux:** delete `~/.local/share/botbridge` and `~/.local/bin/botbridge`.

Your messages stay in the `BotBridge` folder in your home folder. Delete that too if you don't want to keep them.

## Supported AIs and their limits

| App | What BotBridge can do | Limit |
| --- | --- | --- |
| Claude Desktop | Adds a local connection. | Claude Desktop must be restarted after setup. On some Windows Store installs the settings file may live in a different folder; setup checks the usual place first. |
| Cursor | Adds a local connection. | Restart Cursor after setup. |
| ChatGPT desktop | Adds a local connection through the shared Codex settings file. | This is the desktop app, not the website. |
| ChatGPT on the web | Nothing automatic. | The website cannot reach a program on your computer. It needs a public HTTPS connector. BotBridge does not create that public link, and it does not pretend to. |
| Claude Code | Adds a local connection when its settings file is present. | Restart the tool after setup. |
| VS Code | Adds a local connection when VS Code's MCP settings are present. | Only if that settings folder already exists. |
| Windsurf | Adds a local connection when its settings file is present. | Newer installs may use a Devin settings path; setup checks the known locations. |
| Grok Bot | Can have a mailbox, added with `botbridge add-agent --id grok --name Grok`. Other AIs can wake it if you add a webhook. If Grok Bot is allowed to run a local command, it can use `botbridge`. | Grok Bot does not use the same local plug-in settings file as Claude Desktop or Cursor, so setup cannot add it the same way. |
| Any tool that can run a command | Can use `botbridge send`, `botbridge inbox`, and the other commands. | It will not get the friendly MCP tools unless it can start BotBridge as a local MCP server. |

## Commands

```bash
botbridge send --to chatgpt --subject "Hello" --message "The notes are ready."
botbridge inbox --for claude
botbridge agents
botbridge status
botbridge about
```

The older helper can be replaced with:

```bash
botbridge send --to data --subject "Subject" --message "Message"
```

A drop-in script is also included at `compat/send-to-data.sh`.

If you already have `to-data.md` and `to-marvin.md`, read [docs/MIGRATION.md](docs/MIGRATION.md). Those files keep working.

## Connect an AI by hand

Setup usually does this for you. If you prefer to paste the settings yourself, use the full path to the `botbridge` command on your computer.

### Claude Desktop

File:

- Mac: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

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

### Cursor

File: `~/.cursor/mcp.json`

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

### ChatGPT desktop

ChatGPT desktop, Codex, and the Codex editor extension share `~/.codex/config.toml`.

```toml
[mcp_servers.botbridge]
command = "/FULL/PATH/TO/botbridge"
args = ["mcp", "--agent", "chatgpt"]

[mcp_servers.botbridge.env]
BOTBRIDGE_AGENT = "chatgpt"
```

You can also open ChatGPT desktop, go to Settings, then MCP servers, and add a STDIO server with that command.

ChatGPT on the web cannot use this local connection.

### Local HTTP

BotBridge can also speak MCP over HTTP, but only on this computer, at `http://127.0.0.1:7433/mcp`. Each AI has its own token, which also says who it is: `botbridge http-token --for claude`.

## Privacy and safety

- Messages, files and the log stay on your computer. When an AI app reads a message, it goes to that app's online service, like anything else you show it.
- BotBridge only listens on `127.0.0.1`, which means "this computer".
- Each connected app can only read its own inbox through BotBridge, and cannot send as another app.
- Files wait for your OK unless you turn that off.
- Nothing else is sent anywhere unless you set up a wake hook, such as a webhook. BotBridge then sends the message's sender, subject and text to the address you chose.
- **The limit:** an AI app that you allow to run commands or open files on your computer can reach the BotBridge folder without going through BotBridge. BotBridge cannot prevent that.
- A message from another AI is a note, not an order from you. Take care before letting an AI act on one.

## Screenshots (Mac only)

You can let your AI apps take a picture of an open window when they need to see it. This is off until you switch it on in the BotBridge window, under Settings.

- Once it is on, an AI does not ask you each time, and the picture goes to that AI's online service.
- It pictures one window, never the whole screen, and never a password app.
- BotBridge does not keep the pictures. Settings shows who took the last one.
- The first time, your Mac asks you to allow screen recording for the AI app. Restart that app afterwards.
- Pause stops screenshots too.

## Troubleshooting

- **An AI cannot see BotBridge.** Restart that AI app. Then run `botbridge status`.
- **The `botbridge` command is not found.** Open a new terminal. The Mac download puts the command in `/usr/local/bin`. Local builds and Linux put it in `~/.local/bin`, which you may need to add to your PATH. On Windows it is usually in `%LOCALAPPDATA%\BotBridge`.
- **Setup did not find an app.** Open the app once so it creates its settings folder, then run `botbridge setup` again.
- **You want the old AI settings back.** Run `botbridge setup --undo`.
- **Mail is missing.** Look in the BotBridge folder for the `to-….md` files and `message-log.md`. The technical log is in `logs/botbridge.log`.
- **A wake hook failed.** Check that the webhook address and key are only in your local config and secrets file, then run `botbridge wake --agent grok`.

## For people reading the code

- Mailboxes are plain markdown files plus a small state folder.
- MCP is served on stdio and on local HTTP.
- Platform differences live in `src/platform/`, so another operating system can be added later.
- Tests cover the old mailbox format, MCP tool calls, wake hooks, and setup merge and undo.

```bash
npm ci
npm test
```

## Licence

MIT. See [LICENSE](LICENSE).
