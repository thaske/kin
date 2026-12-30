import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "kin-migrations-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Opens the database as Kin does when it starts, and prints what `code` returns. */
function start(code = "null") {
  const run = Bun.spawnSync(
    [
      process.execPath,
      "-e",
      `const { getDb } = await import(${JSON.stringify(join(import.meta.dir, "db/database.ts"))});
       const db = getDb();
       console.log(JSON.stringify(${code}));`,
    ],
    { env: { ...process.env, KIN_DATA_DIR: dir } },
  );
  return {
    ok: run.exitCode === 0,
    error: run.stderr.toString(),
    result: run.exitCode === 0 ? JSON.parse(run.stdout.toString()) : undefined,
  };
}

function edit(sql: string) {
  const db = new Database(join(dir, "family.db"));
  db.exec(sql);
  db.close();
}

/** Turns an up-to-date database back into one from before note kinds were merged. */
const WITH_KINDS = `
  DROP TRIGGER IF EXISTS notes_ai;
  DROP TRIGGER IF EXISTS notes_ad;
  DROP TRIGGER IF EXISTS notes_au;
  DROP TABLE IF EXISTS notes_fts;
  DROP TABLE IF EXISTS research_brief_people;
  DROP TABLE IF EXISTS research_briefs;
  DROP TABLE IF EXISTS research_briefs_fts;
  DROP TABLE notes;
  CREATE TABLE notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    body TEXT NOT NULL,
    source TEXT,
    category TEXT CHECK (category IN ('source', 'memory', 'research', 'story')),
    kind TEXT DEFAULT 'hearsay' CHECK (kind IN ('hearsay', 'lead', 'evidence')),
    status TEXT DEFAULT 'inbox' CHECK (status IN ('inbox', 'researching', 'processed', 'disproved')),
    created_at TEXT DEFAULT (datetime('now'))
  );
  PRAGMA user_version = 0;`;

test("merging note kinds and separating research keeps every item, link and search index", () => {
  expect(start().ok).toBe(true);
  edit(`${WITH_KINDS}
    INSERT INTO people (id, slug, first_name) VALUES (1, 'a', 'A');
    INSERT INTO notes (id, body, category, kind) VALUES
      (1, 'Census', 'source', 'lead'), (2, 'Told by Nan', 'story', 'hearsay'),
      (3, 'Overview', 'story', 'lead'), (4, 'Certificate', NULL, 'evidence'),
      (5, 'Question', NULL, 'lead'), (6, 'Unsorted', NULL, 'hearsay');
    INSERT INTO note_people VALUES (2, 1), (3, 1);`);
  const { result } = start(`{
    notes: db.query("SELECT id, category FROM notes ORDER BY id").all(),
    briefs: db.query("SELECT body FROM research_briefs ORDER BY id").all().map((b) => b.body),
    columns: db.query("SELECT name FROM pragma_table_info('notes')").all().map((c) => c.name),
    linkedNotes: db.query("SELECT note_id FROM note_people ORDER BY note_id").all(),
    linkedBriefs: db.query("SELECT person_id FROM research_brief_people").all(),
    foundNote: db.query("SELECT rowid AS id FROM notes_fts WHERE notes_fts MATCH 'nan'").all(),
    foundBrief: db.query("SELECT COUNT(*) AS n FROM research_briefs_fts WHERE research_briefs_fts MATCH 'question'").get().n,
  }`);
  expect(result).toEqual({
    notes: [
      { id: 1, category: "source" },
      { id: 2, category: "memory" },
      { id: 4, category: "source" },
      { id: 6, category: null },
    ],
    briefs: ["Overview", "Question"],
    columns: expect.not.arrayContaining(["kind", "status"]),
    linkedNotes: [{ note_id: 2 }],
    linkedBriefs: [{ person_id: 1 }],
    foundNote: [{ id: 2 }],
    foundBrief: 1,
  });
});

test("migration 003 preserves attached or cited research notes as sources and converts proposed facts", () => {
  expect(start().ok).toBe(true);
  edit(`
    DROP TRIGGER IF EXISTS notes_ai;
    DROP TRIGGER IF EXISTS notes_ad;
    DROP TRIGGER IF EXISTS notes_au;
    DROP TABLE IF EXISTS notes_fts;
    DROP TABLE IF EXISTS research_brief_people;
    DROP TABLE IF EXISTS research_briefs;
    DROP TABLE IF EXISTS research_briefs_fts;
    DROP TABLE notes;
    CREATE TABLE notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      body TEXT NOT NULL,
      source TEXT,
      category TEXT CHECK (category IN ('source', 'memory', 'research')),
      status TEXT DEFAULT 'inbox' CHECK (status IN ('inbox', 'researching', 'processed', 'disproved')),
      created_at TEXT DEFAULT (datetime('now'))
    );
    DROP TABLE facts;
    CREATE TABLE facts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      value TEXT NOT NULL,
      date TEXT,
      place TEXT,
      confidence TEXT DEFAULT 'unverified' CHECK (confidence IN ('proposed', 'unverified', 'likely', 'verified')),
      created_by TEXT DEFAULT 'user' CHECK (created_by IN ('user', 'agent'))
    );
    INSERT INTO people (id, slug, first_name) VALUES (1, 'a', 'A');
    INSERT INTO notes (id, title, body, category, status) VALUES
      (1, 'Open question', 'Check archive', 'research', 'researching'),
      (2, 'Attached research', 'Scan notes', 'research', 'processed'),
      (3, 'Cited research', 'Supports fact', 'research', 'processed');
    INSERT INTO attachments (note_id, file_path, original_name) VALUES (2, 'scan.jpg', 'scan.jpg');
    INSERT INTO facts (id, person_id, type, value, confidence, created_by) VALUES
      (1, 1, 'occupation', 'Blacksmith', 'proposed', 'agent');
    INSERT INTO fact_notes (fact_id, note_id) VALUES (1, 3);
    PRAGMA user_version = 2;`);
  const { ok, error, result } = start(`{
    notes: db.query("SELECT id, category FROM notes ORDER BY id").all(),
    briefs: db.query("SELECT title FROM research_briefs ORDER BY id").all(),
    fact: db.query("SELECT confidence FROM facts WHERE id = 1").get(),
    attachments: db.query("SELECT note_id FROM attachments").all(),
    citations: db.query("SELECT fact_id, note_id FROM fact_notes").all(),
  }`);
  expect(error).toBe("");
  expect(ok).toBe(true);
  expect(result).toEqual({
    notes: [
      { id: 2, category: "source" },
      { id: 3, category: "source" },
    ],
    briefs: [{ title: "Open question" }],
    fact: { confidence: "unverified" },
    attachments: [{ note_id: 2 }],
    citations: [{ fact_id: 1, note_id: 3 }],
  });
});

test("migration 006 drops unused columns and keeps every row", () => {
  expect(start().ok).toBe(true);
  edit(`
    ALTER TABLE parent_child ADD COLUMN assessment TEXT;
    ALTER TABLE parent_child ADD COLUMN confidence TEXT DEFAULT 'unverified' CHECK(confidence IN ('unverified','likely','verified'));
    ALTER TABLE facts ADD COLUMN assessment TEXT;
    ALTER TABLE attachments ADD COLUMN issue TEXT;
    ALTER TABLE imports ADD COLUMN original TEXT NOT NULL DEFAULT '';
    INSERT INTO people (id, slug, first_name) VALUES (1, 'a', 'A'), (2, 'b', 'B');
    INSERT INTO parent_child (parent_id, child_id) VALUES (1, 2);
    INSERT INTO notes (id, body) VALUES (1, 'Register');
    INSERT INTO relationship_notes (note_id, parent_id, child_id) VALUES (1, 1, 2);
    INSERT INTO facts (person_id, type, value, confidence) VALUES (1, 'birth', 'Lucca', 'likely');
    INSERT INTO imports (digest, original) VALUES ('abc', 'text');
    PRAGMA user_version = 5;`);
  const columns = (table: string) =>
    `db.query("SELECT name FROM pragma_table_info('${table}')").all().map((c) => c.name)`;
  const { error, result } = start(`{
    columns: [...${columns("parent_child")}, ...${columns("attachments")}, ...${columns("imports")}, ...${columns("facts")}],
    evidence: db.query("SELECT parent_id, child_id FROM relationship_notes").all(),
    fact: db.query("SELECT confidence FROM facts").get(),
    imports: db.query("SELECT digest FROM imports").all(),
    broken: db.query("PRAGMA foreign_key_check").all(),
  }`);
  expect(error).toBe("");
  expect(result).toMatchObject({
    evidence: [{ parent_id: 1, child_id: 2 }],
    fact: { confidence: "likely" },
    imports: [{ digest: "abc" }],
    broken: [],
  });
  for (const gone of ["assessment", "issue", "original"])
    expect(result.columns).not.toContain(gone);
  expect(
    result.columns.filter((name: string) => name === "confidence"),
  ).toHaveLength(1);
});

test("migration 007 drops brief_id from attachments and keeps note attachments", () => {
  expect(start().ok).toBe(true);
  edit(`
    DROP TABLE attachments;
    CREATE TABLE attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      brief_id INTEGER REFERENCES research_briefs(id) ON DELETE CASCADE,
      note_id INTEGER REFERENCES notes(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      CHECK ((note_id IS NULL) <> (brief_id IS NULL)),
      UNIQUE (note_id, file_path)
    );
    CREATE INDEX idx_attachments_note_id ON attachments(note_id);
    CREATE INDEX idx_attachments_brief ON attachments(brief_id);
    INSERT INTO notes (id, body) VALUES (1, 'Register');
    INSERT INTO attachments (id, note_id, file_path, original_name) VALUES (1, 1, 'scan.pdf', 'Scan.pdf');
    PRAGMA user_version = 6;`);
  const { ok, error, result } = start(`{
    columns: db.query("SELECT name, [notnull] FROM pragma_table_info('attachments')").all(),
    indexes: db.query("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'attachments'").all().map((i) => i.name),
    rows: db.query("SELECT id, note_id, file_path, original_name FROM attachments").all(),
    broken: db.query("PRAGMA foreign_key_check").all(),
  }`);
  expect(error).toBe("");
  expect(ok).toBe(true);
  expect(result).toEqual({
    columns: [
      { name: "id", notnull: 0 },
      { name: "note_id", notnull: 1 },
      { name: "file_path", notnull: 1 },
      { name: "original_name", notnull: 1 },
    ],
    indexes: expect.arrayContaining(["idx_attachments_note_id"]),
    rows: [
      { id: 1, note_id: 1, file_path: "scan.pdf", original_name: "Scan.pdf" },
    ],
    broken: [],
  });
  expect(result.indexes).not.toContain("idx_attachments_brief");
});

test("migration 008 tracks edit authors and backfills only unedited notes", () => {
  expect(start().ok).toBe(true);
  edit(`
    DROP TRIGGER IF EXISTS notes_ai;
    DROP TRIGGER IF EXISTS notes_ad;
    DROP TRIGGER IF EXISTS notes_au;
    DROP TRIGGER IF EXISTS briefs_ai;
    DROP TRIGGER IF EXISTS briefs_ad;
    DROP TRIGGER IF EXISTS briefs_au;
    DROP TRIGGER IF EXISTS history_ai;
    DROP TRIGGER IF EXISTS history_ad;
    DROP TRIGGER IF EXISTS history_au;
    ALTER TABLE notes DROP COLUMN updated_by;
    ALTER TABLE research_briefs DROP COLUMN updated_by;
    ALTER TABLE record_history DROP COLUMN updated_by;
    INSERT INTO notes (id, body, created_by) VALUES (1, 'Untouched', 'agent');
    INSERT INTO notes (id, body, created_by) VALUES (2, 'Edited', 'agent');
    INSERT INTO record_history (note_id, title, body) VALUES (2, NULL, 'Before');
    INSERT INTO research_briefs (id, title, body) VALUES (1, 'Q', 'Old brief');
    PRAGMA user_version = 7;`);
  const { ok, error, result } = start(`{
    notes: db.query("SELECT id, created_by, updated_by FROM notes ORDER BY id").all(),
    briefs: db.query("SELECT id, updated_by FROM research_briefs").all(),
    history: db.query("SELECT note_id, updated_by FROM record_history").all(),
  }`);
  expect(error).toBe("");
  expect(ok).toBe(true);
  expect(result).toEqual({
    notes: [
      { id: 1, created_by: "agent", updated_by: "agent" },
      { id: 2, created_by: "agent", updated_by: null },
    ],
    briefs: [{ id: 1, updated_by: null }],
    history: [{ note_id: 2, updated_by: null }],
  });
});

test("a failed update leaves the family tree unchanged", () => {
  expect(start().ok).toBe(true);
  // A view the update doesn't know about stops it from dropping the column.
  edit(`${WITH_KINDS} INSERT INTO notes (body, category) VALUES ('Tale', 'story');
    CREATE VIEW custom AS SELECT kind FROM notes;`);
  expect(start().ok).toBe(false);
  const db = new Database(join(dir, "family.db"));
  expect(db.query("SELECT category, kind FROM notes").all()).toEqual([
    { category: "story", kind: "hearsay" },
  ]);
  expect(db.query("PRAGMA user_version").get()).toEqual({ user_version: 0 });
  db.close();
});

test("an older Kin won't open a family tree from a newer one", () => {
  expect(start().ok).toBe(true);
  edit("PRAGMA user_version = 999;");
  const { ok, error } = start();
  expect(ok).toBe(false);
  expect(error).toContain("newer version of Kin");
});
