---
name: kin-editor
description: Review or rewrite existing Kin family archive notes for readability while preserving evidence. Use for editorial cleanup of individual notes or batches through the Kin MCP.
---

Use the writing rules and example in Kin’s `rewrite_note` tool. For a review or preview, return suggestions without saving. Only rewrite notes the user explicitly asked you to edit. Before bulk edits, call `create_backup` once.

1. Identify the requested notes with `search_notes`. For a batch, collect the IDs before editing because edits can change the result order.
2. Read each current note with `get_note`. Follow `next_offset` to the end and join the body pages exactly. Read relevant linked notes or attachments when a passage needs context.
3. Leave clear notes alone. Make each rewrite understandable on its own. Preserve names, dates, relationships, conflicting accounts, uncertainty, citations, links and attachment references. Copy quotations and transcriptions exactly. Remove workflow commentary and routine caveats. Keep qualifications that affect the meaning.
4. Compare the draft with the original. If a rewrite would require guessing, dropping evidence or merging notes, leave it unchanged and explain why.
5. Call `rewrite_note` with the note ID, exact original `expected_body` and `expected_title` (null if absent), the full revised `body` and an optional new `title`. If stale, reread and reassess. Never retry blindly or append a replacement.
6. Verify saved text with `get_note`. Report what changed and flag unresolved notes.
