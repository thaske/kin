import { Database } from "bun:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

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
  if (recreateView) {
    db.exec(`DROP VIEW IF EXISTS v_person_profile;`);
  }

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

  runMigrations(db);

  const schemaPath = join(import.meta.dir, "schema.sql");
  const schemaSql = readFileSync(schemaPath, "utf8");
  db.exec(schemaSql);

  dbInstance = db;
  return db;
}
