# Contributing to BotBridge

Thank you for helping. BotBridge is a small local tool, and changes should keep it easy to understand.

## Before you start

- Read the README.
- Do not put API keys, webhook URLs, passwords, or personal file paths in the repository.
- Secrets belong in the user's BotBridge folder, not in git.

## Development

```bash
npm ci
npm test
npm run build
node dist/botbridge.cjs --help
```

Use a throwaway mailbox folder while you experiment:

```bash
export BOTBRIDGE_HOME=/tmp/botbridge-dev
node dist/botbridge.cjs agents
```

## Pull requests

- Keep the legacy mailbox format unchanged. Tests check the exact markdown layout.
- Add or update tests for mailbox behaviour, MCP tools, wake hooks, and setup merge/undo.
- If you change install steps, update the README and `scripts/ci/fresh-install.mjs` together. The fresh-install test follows the README commands exactly.
- Platform-specific code belongs in `src/platform/`. New operating systems should get their own adapter rather than scattered conditionals.

## Style

Prefer plain language in user-facing text. BotBridge is meant for people who are not programmers.
