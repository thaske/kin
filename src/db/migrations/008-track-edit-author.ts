import type { Database } from "bun:sqlite";

/** Tracks whether the user or an agent wrote each note, brief, and saved revision. */
export function trackEditAuthor(db: Database): void {
  const hasColumn = (table: string, column: string) =>
    db
      .query(
        `SELECT 1 FROM pragma_table_info('${table}') WHERE name = '${column}'`,
      )
      .get() !== null;

  const addedToNotes = !hasColumn("notes", "updated_by");
  for (const table of ["notes", "research_briefs", "record_history"]) {
    if (!hasColumn(table, "updated_by")) {
      db.exec(
        `ALTER TABLE ${table} ADD COLUMN updated_by TEXT CHECK (updated_by IN ('user', 'agent'))`,
      );
    }
  }

  if (addedToNotes) {
    db.exec(`
      UPDATE notes
      SET updated_by = created_by
      WHERE updated_by IS NULL
        AND NOT EXISTS (SELECT 1 FROM record_history h WHERE h.note_id = notes.id)
    `);
  }
}
