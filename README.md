# Kin

[![Kin version](https://img.shields.io/github/package-json/v/thaske/kin?style=flat-square)](https://github.com/thaske/kin/releases)

Kin is a minimal, local family tree app that you can access fully via MCP.

Data is stored in SQLite and an uploads folder.

Connect an AI agent via MCP to research for you. Review changes in the browser.

<img src="docs/screenshots/tree.png" alt="Kin family tree view" width="100%">

## Features

- Tree viewer: pan and zoom, inspect, and track relationships
- Research inbox: Markdown notes with full-text search and statuses
- MCP server: let agents manage everything for you over MCP
- Review queue: see proposed facts with their evidence
- GEDCOM & backups: import and export GEDCOM files (`.ged`), download backups of your data

## Getting started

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
