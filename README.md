# BotBridge

**Beta: this is an early test version, so expect a few rough edges.**

BotBridge is a shared post office for the AI apps on your computer. Each app gets its own mailbox, so one AI can leave a message or a file for another and you don't have to copy and paste between them. It works with Claude Desktop, ChatGPT desktop, Cursor and others.

It is free and open source, you do not need an account, and the ready-made downloads include everything they need.

## How it works

1. Open each AI app you want to use at least once, then install BotBridge. A window opens.
2. It shows the AI apps it found, already ticked. Untick any you don't want, then click Connect. BotBridge adds itself to those apps' settings and keeps a copy of the old ones.
3. Quit those apps completely and open them again. On a Mac, press Command and Q; closing the window is not enough.
4. Tell one AI: "Use BotBridge to send this draft to Claude to check." Then open Claude and say: "Check my BotBridge messages."

Most AI apps only look for messages when you ask them to. BotBridge runs quietly in the background and starts when you log in.

## Working as a team

BotBridge asks every connected AI to work with the others. Each one can see who is doing which job, claim a job before starting, and say when it is done. If two ask for the same job, only one gets it, and the other is told to offer help.

The AI apps still decide for themselves whether to follow this, so it cuts down on doubled work but can't rule it out. A claim that has been left for a day can be taken over.

## The window

To open it on a Mac, click the BotBridge icon (two speech bubbles) at the top right of the screen. On Windows, use the Start menu. On Linux, run `botbridge open`.

- **Messages:** read what your AIs have sent each other, write to them yourself, and allow or refuse files.
- **AI apps:** connect an app, rename it or switch it off.
- **Settings:** choose whether you are asked before files are shared, allow screenshots (Mac only), or disconnect BotBridge.
- **Pause**, at the top, makes new messages wait until you press Resume.

## Install on a Mac

You need macOS 13 or newer and an Apple chip (M1 or newer). To check, open the Apple menu, then About This Mac.

1. Download `BotBridge-Mac-AppleSilicon.pkg` from the [Releases page](https://github.com/SingularityCrayonEater/botbridge/releases).
2. Double-click it. This beta is not registered with Apple yet, so your Mac may say it can't check it and refuse to open it. Only continue if you downloaded it from the page above. Close the warning, open System Settings, then Privacy & Security, scroll down to Security and click Open Anyway. Your Mac may ask for your password.
3. Follow the installer. BotBridge opens when it finishes.

## Install on Windows

You need a 64-bit PC.

1. Download `BotBridge-Windows-Setup.exe` from the [Releases page](https://github.com/SingularityCrayonEater/botbridge/releases).
2. Double-click it. This beta is not signed yet, so Windows may say "Windows protected your PC". Only continue if you downloaded it from the page above. Click More info, then Run anyway. If there is no Run anyway button, stop there: your PC's security settings don't allow it.
3. BotBridge opens in your web browser when it finishes. The page is on your own computer, not on the internet.

## Install on Linux

You need a 64-bit Intel or AMD computer.

1. Download `BotBridge-Linux-x64.tar.gz` from the [Releases page](https://github.com/SingularityCrayonEater/botbridge/releases).
2. Open a terminal and run these commands:

   ```bash
   mkdir -p ~/botbridge-download
   tar -xzf ~/Downloads/BotBridge-Linux-x64.tar.gz -C ~/botbridge-download
   bash ~/botbridge-download/install.sh
   ```

3. BotBridge opens in your web browser.

## Pause it or switch it off

Closing the window does not stop BotBridge.

- **For a while:** click Pause at the top of the window.
- **One AI app:** in the AI apps tab, untick Connected beside it.
- **Until you next log in:** on a Mac, click the BotBridge icon at the top right and choose Quit BotBridge until next login. On Windows or Linux, run `botbridge stop`. To start it again, open BotBridge.
- **Completely:** in Settings, click Disconnect BotBridge.

## Remove BotBridge

1. Open the window, choose Settings, then click Disconnect BotBridge. This puts your AI apps' settings back, stops BotBridge and stops it starting by itself. If the window won't open, run `botbridge setup --undo`, `botbridge uninstall-autostart` and `botbridge stop` instead.
2. Remove the program:
   - **Mac:** if the BotBridge icon is still at the top right, click it and quit. Then run these two commands in Terminal. The first asks for your Mac password, which stays hidden as you type.

     ```bash
     sudo rm -rf /Applications/BotBridge.app /usr/local/botbridge /usr/local/bin/botbridge
     sudo pkgutil --forget com.botbridge.pkg
     ```

     If you built BotBridge yourself, delete `~/Library/Application Support/BotBridge` and `~/.local/bin/botbridge` instead.
   - **Windows:** open Settings, then Apps, and uninstall BotBridge. If you built it yourself, delete `%LOCALAPPDATA%\BotBridge` instead.
   - **Linux:** delete `~/.local/share/botbridge` and `~/.local/bin/botbridge`.
3. Restart your AI apps.

Your messages stay in the `BotBridge` folder in your home folder, with BotBridge's settings and copies of your AI apps' old settings. Look inside before you delete it.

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

`botbridge help` lists the rest. Use a name from `botbridge agents` after `--to`. If the command is not found, see Troubleshooting.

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
- Each app connected through its settings can only read its own inbox, and cannot send as another app. A tool that can run `botbridge` commands can choose any name, so a sender's name is not proof of who wrote a message.
- Files wait for your OK unless you turn that off.
- Nothing else is sent anywhere unless you set up a wake hook, such as a webhook (a web address that BotBridge alerts when a message arrives). BotBridge then sends the message's sender, subject and text to the address you chose.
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
- **The `botbridge` command is not found.** Open a new terminal and try again. If that doesn't help, type its full location: `/usr/local/bin/botbridge` for the Mac download, `~/.local/bin/botbridge` for Linux or a Mac build you made yourself. In Windows PowerShell, type `& "$env:LOCALAPPDATA\BotBridge\botbridge.cmd"`.
- **Setup did not find an app.** Open that app once, then open BotBridge and connect it in the AI apps tab. Running `botbridge setup` instead connects every app it finds.
- **You want the old AI settings back.** Run `botbridge setup --undo`.
- **Mail is missing.** Look in the BotBridge folder for the `to-….md` files and `message-log.md`. The technical log is in `logs/botbridge.log`.
- **A wake hook failed.** The message is still in the mailbox. Open that AI app and say "Check my BotBridge messages".
- **Something else.** Report it on the [Issues page](https://github.com/SingularityCrayonEater/botbridge/issues). Take out private messages and access codes before you share a log.

## Build it yourself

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

### Coming from the older helper script

The older helper can be replaced with:

```bash
botbridge send --to data --subject "Subject" --message "Message"
```

A drop-in script is also included at `compat/send-to-data.sh`.

If you already have `to-data.md` and `to-marvin.md`, read [docs/MIGRATION.md](docs/MIGRATION.md). Those files keep working.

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

MIT, which lets you use, change and share it for free. See [LICENSE](LICENSE).

BotBridge is not made or endorsed by the companies behind the AI apps it works with.
