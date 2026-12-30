import type { Database } from "bun:sqlite";
import { mergeNoteKinds } from "./002-merge-note-kinds";
import { simplifyNotesAndResearch } from "./003-simplify-notes-and-research";
import { addTimestamps } from "./004-add-timestamps";
import { addResearchStatus } from "./005-history";
import { dropUnusedColumns } from "./006-drop-unused-columns";
import { dropBriefAttachments } from "./007-drop-brief-attachments";
import { trackEditAuthor } from "./008-track-edit-author";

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
  () => {}, // 1: retired pre-v0.1.0 unversioned schema upgrades
  mergeNoteKinds,
  simplifyNotesAndResearch,
  addTimestamps,
  addResearchStatus,
  dropUnusedColumns,
  dropBriefAttachments,
  trackEditAuthor,
];

function readVersion(db: Database): number {
  return (
    db.query<{ user_version: number }, []>("PRAGMA user_version").get()
      ?.user_version ?? 0
  );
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
