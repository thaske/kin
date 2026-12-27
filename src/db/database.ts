import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { backfillSlugs } from "./personSlugs";

// Anchored to the project, as MCP clients start Kin from any folder.
const DATA_DIR = process.env.KIN_DATA_DIR
  ? resolve(process.env.KIN_DATA_DIR)
  : resolve(import.meta.dir, "../../data");
export const UPLOADS_DIR = join(DATA_DIR, "uploads");
const DB_PATH = join(DATA_DIR, "family.db");

let dbInstance: Database | null = null;

export function ensureDataDirs(): void {
  mkdirSync(DATA_DIR, { recursive: true });
  mkdirSync(UPLOADS_DIR, { recursive: true });
}

function runMigrations(db: Database): void {
  const columns = db
    .query<{ name: string }, []>(`PRAGMA table_info(people)`)
    .all();
  if (columns.length === 0) return;

  let recreateView = false;
  if (!columns.some((c) => c.name === "external_id")) {
    db.exec(`ALTER TABLE people ADD COLUMN external_id TEXT;`);
    recreateView = true;
  }
  if (!columns.some((c) => c.name === "gender")) {
    db.exec(`ALTER TABLE people ADD COLUMN gender TEXT;`);
    recreateView = true;
  }
  if (!columns.some((c) => c.name === "slug")) {
    db.exec("ALTER TABLE people ADD COLUMN slug TEXT");
    recreateView = true;
  }
  if (recreateView) {
    db.exec(`DROP VIEW IF EXISTS v_person_profile;`);
  }

  const noteColumns = db
    .query<{ name: string }, []>("PRAGMA table_info(notes)")
    .all();
  if (noteColumns.length && !noteColumns.some((c) => c.name === "category")) {
    db.exec(`ALTER TABLE notes ADD COLUMN category TEXT CHECK (category IN ('source', 'memory', 'research', 'story'));
             DROP VIEW IF EXISTS v_research_inbox;`);
  }

  db.transaction(() => {
    const citationColumns = db
      .query<{ name: string }, []>("PRAGMA table_info(relationship_notes)")
      .all();
    if (
      citationColumns.length &&
      !citationColumns.some((c) => c.name === "qualifier")
    ) {
      db.exec(`ALTER TABLE relationship_notes ADD COLUMN qualifier TEXT NOT NULL DEFAULT 'context'
        CHECK (qualifier IN ('context', 'supports', 'questions'));`);
    }

    // SQLite cannot alter a CHECK constraint or column default in place.
    const parentTable = db
      .query<{ sql: string }, []>(
        "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'parent_child'",
      )
      .get();
    if (!parentTable || parentTable.sql.includes("'unspecified'")) return;
    const author = db
      .query<{ name: string }, []>("PRAGMA table_info(parent_child)")
      .all()
      .some((c) => c.name === "created_by")
      ? "created_by"
      : "'user'";
    db.exec(`CREATE TABLE parent_child_new (
      parent_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      child_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      type TEXT DEFAULT 'unspecified' CHECK (type IN ('unspecified', 'biological', 'adoptive', 'step')),
      created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent')),
      PRIMARY KEY (parent_id, child_id),
      CHECK (parent_id != child_id)
    );
    INSERT INTO parent_child_new SELECT parent_id, child_id, type, ${author} FROM parent_child;
    DROP TABLE parent_child;
    ALTER TABLE parent_child_new RENAME TO parent_child;`);
  }).immediate();

  const partnershipColumns = db
    .query<{ name: string }, []>(`PRAGMA table_info(partnerships)`)
    .all();
  if (
    partnershipColumns.length > 0 &&
    !partnershipColumns.some((c) => c.name === "created_by")
  ) {
    db.exec(
      `ALTER TABLE partnerships ADD COLUMN created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent'));`,
    );
  }
}

export function getDb(): Database {
  if (dbInstance) return dbInstance;

  ensureDataDirs();
  const db = new Database(DB_PATH, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  db.exec("PRAGMA foreign_keys = ON;");

  const schemaPath = join(import.meta.dir, "schema.sql");
  const schemaSql = readFileSync(schemaPath, "utf8");
  db.transaction(() => {
    runMigrations(db);
    const hadIndex = db
      .query("SELECT 1 FROM sqlite_master WHERE name = 'notes_fts'")
      .get();
    db.exec(schemaSql);
    // Older notes must be indexed before an UPDATE trigger can remove their old tokens.
    if (!hadIndex)
      db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')");
    backfillSlugs(db);
  }).immediate();

  dbInstance = db;
  return db;
}
