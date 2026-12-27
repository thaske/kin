import { Database } from "bun:sqlite";
import { chmodSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { migrate, needsMigration } from "./migrations";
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

/** A copy of the family tree as it was, in case an update goes wrong. */
function backUpBeforeMigrating(db: Database): void {
  const time = new Date().toISOString().replace(/[:.]/g, "-");
  const path = join(DATA_DIR, `family-before-update-${time}.db`);
  db.query("VACUUM INTO ?").run(path);
  chmodSync(path, 0o600);
}

export function getDb(): Database {
  if (dbInstance) return dbInstance;

  ensureDataDirs();
  const db = new Database(DB_PATH, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  // Off while migrating: dropping a rebuilt table would otherwise delete the
  // evidence linked to its rows. It cannot be changed inside the transaction.
  db.exec("PRAGMA foreign_keys = OFF;");

  if (needsMigration(db)) backUpBeforeMigrating(db);

  const schemaPath = join(import.meta.dir, "schema.sql");
  const schemaSql = readFileSync(schemaPath, "utf8");
  db.transaction(() => {
    migrate(db);
    const hadIndex = db
      .query("SELECT 1 FROM sqlite_master WHERE name = 'notes_fts'")
      .get();
    db.exec(schemaSql);
    // Older notes must be indexed before an UPDATE trigger can remove their old tokens.
    if (!hadIndex)
      db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')");
    backfillSlugs(db);
  }).immediate();
  db.exec("PRAGMA foreign_keys = ON;");

  dbInstance = db;
  return db;
}
