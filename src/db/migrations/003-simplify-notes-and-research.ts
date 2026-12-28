import type { Database } from "bun:sqlite";

/**
 * Separates agent research logs into mutable `research_briefs`, drops `status`
 * from `notes` (keeping only Memories and Sources in the human archive), and
 * removes the `proposed` confidence state from `facts`.
 */
export function simplifyNotesAndResearch(db: Database): void {
  const hasStatus = db
    .query("SELECT 1 FROM pragma_table_info('notes') WHERE name = 'status'")
    .get();
  if (!hasStatus) return;

  db.exec(`
    CREATE TABLE IF NOT EXISTS research_briefs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS research_brief_people (
      brief_id INTEGER NOT NULL REFERENCES research_briefs(id) ON DELETE CASCADE,
      person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      PRIMARY KEY (brief_id, person_id)
    );
  `);

  // Move standalone research notes (not attached to files or cited as evidence)
  // into research_briefs, preserving their person links.
  const researchNotes = db
    .query<
      {
        id: number;
        title: string | null;
        body: string;
        source: string | null;
        created_at: string;
      },
      []
    >(
      `SELECT n.id, n.title, n.body, n.source, n.created_at
       FROM notes n
       WHERE n.category = 'research'
         AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.note_id = n.id)
         AND NOT EXISTS (SELECT 1 FROM fact_notes fn WHERE fn.note_id = n.id)
         AND NOT EXISTS (SELECT 1 FROM relationship_notes rn WHERE rn.note_id = n.id)
       ORDER BY n.id`,
    )
    .all();

  const insertBrief = db.query<{ id: number }, [string, string, string]>(
    `INSERT INTO research_briefs (title, body, updated_at)
     VALUES (?, ?, ?)
     RETURNING id`,
  );
  const copyPeople = db.query(
    `INSERT OR IGNORE INTO research_brief_people (brief_id, person_id)
     SELECT ?, person_id FROM note_people WHERE note_id = ?`,
  );
  const deleteNote = db.query(`DELETE FROM notes WHERE id = ?`);
  const deleteNotePeople = db.query(
    `DELETE FROM note_people WHERE note_id = ?`,
  );

  for (const note of researchNotes) {
    const title = note.title?.trim() || `Research note #${note.id}`;
    const body = note.source?.trim()
      ? `${note.body}\n\nSource: ${note.source.trim()}`
      : note.body;
    const brief = insertBrief.get(title, body, note.created_at);
    if (brief) {
      copyPeople.run(brief.id, note.id);
    }
    deleteNotePeople.run(note.id);
    deleteNote.run(note.id);
  }

  // Remaining research notes have attachments or citations: keep them as sources.
  // Drop v_person_profile before rebuilding facts; schema.sql recreates it right after migrate().
  db.exec(`
    UPDATE notes SET category = 'source' WHERE category = 'research';

    DROP VIEW IF EXISTS v_person_profile;
    DROP TRIGGER IF EXISTS notes_ai;
    DROP TRIGGER IF EXISTS notes_ad;
    DROP TRIGGER IF EXISTS notes_au;
    DROP TABLE IF EXISTS notes_fts;
    DROP INDEX IF EXISTS idx_notes_status_created;

    CREATE TABLE notes_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      body TEXT NOT NULL,
      source TEXT,
      category TEXT CHECK (category IN ('source', 'memory')),
      created_by TEXT NOT NULL DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
      created_at TEXT DEFAULT (datetime('now'))
    );

    INSERT INTO notes_new (id, title, body, source, category, created_by, created_at)
    SELECT id, title, body, source, category, 'user', created_at FROM notes;

    DROP TABLE notes;
    ALTER TABLE notes_new RENAME TO notes;

    DROP INDEX IF EXISTS idx_facts_pending_review;

    CREATE TABLE facts_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      value TEXT NOT NULL,
      date TEXT,
      place TEXT,
      confidence TEXT DEFAULT 'unverified' CHECK (confidence IN ('unverified', 'likely', 'verified')),
      created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent'))
    );

    INSERT INTO facts_new (id, person_id, type, value, date, place, confidence, created_by)
    SELECT
      id,
      person_id,
      type,
      value,
      date,
      place,
      CASE WHEN confidence = 'proposed' THEN 'unverified' ELSE confidence END,
      created_by
    FROM facts;

    DROP TABLE facts;
    ALTER TABLE facts_new RENAME TO facts;
  `);
}
