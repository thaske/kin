import type { Database } from "bun:sqlite";
import { upgradeUnversioned } from "./001-unversioned";
import { mergeNoteKinds } from "./002-merge-note-kinds";

/**
 * How to change tables that people already have. schema.sql describes a new
 * database and adds missing tables, views and indexes to an old one, but it
 * leaves existing tables alone, so each change to those needs a numbered file here too.
 *
 * Add each file to the end of this list, and never edit or reorder them once
 * released: a database records only the number of the last one it had, in
 * PRAGMA user_version.
 */
const MIGRATIONS: Array<(db: Database) => void> = [
  upgradeUnversioned,
  mergeNoteKinds,
];

function readVersion(db: Database): number {
  return (
    db.query<{ user_version: number }, []>("PRAGMA user_version").get()
      ?.user_version ?? 0
  );
}

/** Whether this is an existing family tree that an older Kin made. */
export function needsMigration(db: Database): boolean {
  return readVersion(db) < MIGRATIONS.length && hasTable(db, "people");
}

/** Call inside a transaction, so a failed step leaves the database as it was. */
export function migrate(db: Database): void {
  const version = readVersion(db);
  if (version > MIGRATIONS.length)
    throw new Error(
      "This family tree was saved by a newer version of Kin. Update Kin to open it.",
    );
  if (hasTable(db, "people"))
    for (const step of MIGRATIONS.slice(version)) step(db);
  db.exec(`PRAGMA user_version = ${MIGRATIONS.length};`);
}

function hasTable(db: Database, name: string): boolean {
  return (
    db
      .query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name) !== null
  );
}
