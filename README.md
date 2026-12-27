# Kin

Local family tree app with full MCP support.

Data is stored locally in a SQLite database and an uploads folder (`data/`).

Connect an AI agent via MCP to research for you and review changes in the browser.

<img src="docs/screenshots/tree.png" alt="Kin family tree view" width="100%">

## Features

- **Tree viewer** — pan and zoom around any person, inspect details in place, and track biological, adoptive, step, partner, and divorced relationships.
- **Research inbox & notes** — Markdown notes for sources, memories, and leads with full-text search, status tracking, and in-app viewing for attachments.
- **MCP server for agents** — let any agent manage everything for you over MCP.
- **Review queue** — see facts proposed by an agent in Hints with their evidence.
- **GEDCOM & backups** — import and export GEDCOM files (`.ged` / `.zip`), and download full backups of your database and uploads.

## Quick start

Requires [Bun](https://bun.sh).

```bash
git clone https://github.com/thaske/kin.git
cd kin
bun install
bun run build
bun run start
```

Open `http://localhost:3000`. To try it with sample data first:

```bash
bun run kin seed
```

For development with hot reload, run `bun run dev` and open `http://localhost:5173`.

## MCP setup

Add Kin as a stdio MCP server in your client config (ChatGPT or Claude Desktop, Codex, Claude Code, Pi, Grok, etc.):

```json
{
  "mcpServers": {
    "kin": {
      "command": "bun",
      "args": ["/absolute/path/to/kin/src/cli.ts", "mcp"]
    }
  }
}
```

## Screenshots

<img src="docs/screenshots/person.png" alt="Person profile view" width="100%">

<img src="docs/screenshots/people.png" alt="People directory view" width="100%">

<img src="docs/screenshots/inbox.png" alt="Research inbox and notes view" width="100%">

<img src="docs/screenshots/hints.png" alt="Hints review queue view" width="100%">
