# Moving from the older BotBridge folder

If you already use a `BotBridge` folder with `to-data.md` and `to-marvin.md`, you can keep those files.

## What stays the same

- The mailbox folder is still `~/BotBridge` on a Mac or Linux computer, and `%USERPROFILE%\BotBridge` on Windows.
- New messages are still added to `to-data.md` and `to-marvin.md` in the same layout:

```
## 2026-12-29 20:51 | Subject
Message text

---
```

Each entry is stored with a blank line before the heading, then the message, then a line containing only `---`.

- Claude Desktop can still read and write those markdown files directly.
- The old helper `send-to-data.sh "Subject" "Message"` can be replaced by either:
  - `botbridge send --to data --subject "Subject" --message "Message"`
  - the included `compat/send-to-data.sh` script, which calls that command

## What to move

1. Install BotBridge and run `botbridge setup`. Your existing Marvin and Data mailboxes and names are kept.
2. If the old script read a webhook key from a `.key` file, copy that key into the BotBridge secrets folder, for example `~/BotBridge/secrets/data.token`. Do not put the key in the BotBridge source code.
3. Put the webhook address in `~/BotBridge/config.json` under the `data` agent. Use `config.example.json` as a pattern. The example address is only a placeholder.
4. Point any shortcut that used to call the old script at `botbridge send` or at `compat/send-to-data.sh`.

BotBridge will also notice messages that another program appends to the markdown files, and it keeps a plain `message-log.md` of what was sent.

## Undo

If setup changed an AI app's settings and you want the previous files back:

```bash
botbridge setup --undo
```
