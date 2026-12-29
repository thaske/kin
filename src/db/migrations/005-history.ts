import type { Database } from "bun:sqlite";

export function addResearchStatus(db: Database) {
  for (const table of ["parent_child", "siblings", "partnerships", "facts"]) {
    const columns = db
      .query<{ name: string }, [string]>(
        "SELECT name FROM pragma_table_info(?)",
      )
      .all(table)
      .map((row) => row.name);
    if (!columns.length) continue;
    if (!columns.includes("assessment"))
      db.exec(`ALTER TABLE ${table} ADD COLUMN assessment TEXT`);
    if (!columns.includes("confidence"))
      db.exec(
        `ALTER TABLE ${table} ADD COLUMN confidence TEXT DEFAULT 'unverified' CHECK(confidence IN ('unverified','likely','verified'))`,
      );
  }

  if (
    db
      .query(
        "SELECT 1 FROM pragma_table_info('attachments') WHERE name='note_id' AND [notnull]=1",
      )
      .get()
  ) {
    db.exec(`CREATE TABLE attachment_copy (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  brief_id INTEGER REFERENCES research_briefs(id) ON DELETE CASCADE,
  note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  original_name TEXT NOT NULL,
  issue TEXT,
  CHECK ((note_id IS NULL) <> (brief_id IS NULL)),
  UNIQUE (note_id, file_path)
);
 INSERT INTO attachment_copy(id,note_id,file_path,original_name) SELECT id,note_id,file_path,original_name FROM attachments;
 DROP TABLE attachments;
 ALTER TABLE attachment_copy RENAME TO attachments;`);
  }
  if (
    !db
      .query(
        "SELECT 1 FROM pragma_table_info('research_briefs') WHERE name='status'",
      )
      .get()
  )
    db.exec(
      "ALTER TABLE research_briefs ADD COLUMN status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','history'))",
    );
}
