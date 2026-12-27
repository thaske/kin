import type { Database } from "bun:sqlite";

/**
 * Notes had both a kind (hearsay, lead, evidence) and a category, which mostly
 * said the same thing. Only the category stays, without "story".
 */
export function mergeNoteKinds(db: Database): void {
  const hasKind = db
    .query("SELECT 1 FROM pragma_table_info('notes') WHERE name = 'kind'")
    .get();
  if (!hasKind) return;
  // A new column, as SQLite cannot alter a CHECK constraint in place.
  db.exec(`DROP VIEW IF EXISTS v_research_inbox;
    ALTER TABLE notes ADD COLUMN new_category TEXT CHECK (new_category IN ('source', 'memory', 'research'));
    UPDATE notes SET new_category = CASE
      WHEN category = 'story' AND kind = 'hearsay' THEN 'memory'
      WHEN category = 'story' THEN 'research'
      WHEN category IS NOT NULL THEN category
      WHEN kind = 'evidence' THEN 'source'
      WHEN kind = 'lead' THEN 'research'
    END;
    ALTER TABLE notes DROP COLUMN category;
    ALTER TABLE notes DROP COLUMN kind;
    ALTER TABLE notes RENAME COLUMN new_category TO category;`);
}
