# Kin

A simple family tree app with full MCP support

## Notes and imports

Use Notes to search sources, memories, research and stories. Tag a note with people to show it in their Sources & Notes. Agents can also cite a note for a relationship and explain what it shows. Direct sibling links do not imply shared parents. To link notes in Markdown, use `[Read the note](/inbox?note=42)` with the local note ID. Link to profiles with `[Name](/people/stored-slug)` using the saved slug from the profile URL. Slugs stay fixed when a name changes. Namesakes get a birth year or a numeric suffix. Existing numeric links still work.

For MCP file imports, set `KIN_IMPORT_DIR` to an **absolute path to a dedicated staging directory**, not your home directory. Only put files intended for import there. Restart the MCP server after changing its environment.

Backups include the database and uploads. Keep them private. GEDCOM exports can include private notes and omit Kin-specific data such as direct sibling links, files and links between notes and relationships. They are neither a full backup nor a privacy-filtered edition.

## Restore a backup

1. Stop Kin and any Kin MCP servers. Move the existing `data/` directory (or your `KIN_DATA_DIR`) aside, including any SQLite `-wal` and `-shm` files.
2. Recreate the empty directory and extract a trusted backup into it: `mkdir data && tar -xzf kin-YYYY-MM-DD.tar.gz -C data` (substitute your actual filename and directory).
3. Restart Kin and check a few people and attachments before discarding the old directory.

## Screenshots

<img src="docs/screenshots/tree.png" alt="" width="100%">

<img src="docs/screenshots/person.png" alt="" width="100%">

<img src="docs/screenshots/people.png" alt="" width="100%">

<img src="docs/screenshots/inbox.png" alt="" width="100%">

<img src="docs/screenshots/hints.png" alt="" width="100%">
