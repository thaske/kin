import type { Database } from "bun:sqlite";

/** Removes the unused brief_id column from attachments and makes note_id NOT NULL. */
export function dropBriefAttachments(db: Database): void {
  if (
    !db
      .query(
        "SELECT 1 FROM pragma_table_info('attachments') WHERE name = 'brief_id'",
      )
      .get()
  )
    return;

  db.exec(`
    CREATE TABLE attachment_copy (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      UNIQUE (note_id, file_path)
    );
    INSERT INTO attachment_copy (id, note_id, file_path, original_name)
    SELECT id, note_id, file_path, original_name
    FROM attachments
    WHERE note_id IS NOT NULL;
    DROP TABLE attachments;
    ALTER TABLE attachment_copy RENAME TO attachments;
    CREATE INDEX IF NOT EXISTS idx_attachments_note_id ON attachments(note_id);
  `);
}
