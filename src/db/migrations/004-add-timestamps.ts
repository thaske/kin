import type { Database } from "bun:sqlite";

function addColumnIfMissing(db: Database, table: string, column: string): void {
  const columns = db
    .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
    .all()
    .map((c) => c.name);
  if (!columns.includes(column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT;`);
  }
}

/**
 * Adds creation/update timestamps to tables that track `created_by` (and
 * `updated_at` to `people` and `notes`) so recent additions and edits can be
 * grouped and tracked. Existing rows stay NULL ("Earlier").
 */
export function addTimestamps(db: Database): void {
  addColumnIfMissing(db, "people", "created_at");
  addColumnIfMissing(db, "people", "updated_at");
  addColumnIfMissing(db, "facts", "created_at");
  addColumnIfMissing(db, "parent_child", "created_at");
  addColumnIfMissing(db, "siblings", "created_at");
  addColumnIfMissing(db, "partnerships", "created_at");
  addColumnIfMissing(db, "notes", "updated_at");
  // Recreated by schema.sql with p.created_at and p.updated_at included.
  db.exec("DROP VIEW IF EXISTS v_person_profile;");
}
