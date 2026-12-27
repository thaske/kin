import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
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

const backups = () =>
  readdirSync(dir).filter((name) => name.startsWith("family-before-update-"));

function edit(sql: string) {
  const db = new Database(join(dir, "family.db"));
  db.exec(sql);
  db.close();
}

/** Turns an up-to-date database back into one from before note kinds were merged. */
const WITH_KINDS = `
  DROP VIEW v_research_inbox;
  ALTER TABLE notes DROP COLUMN category;
  ALTER TABLE notes ADD COLUMN category TEXT CHECK (category IN ('source', 'memory', 'research', 'story'));
  ALTER TABLE notes ADD COLUMN kind TEXT DEFAULT 'hearsay' CHECK (kind IN ('hearsay', 'lead', 'evidence'));
  PRAGMA user_version = 0;`;

test("merging note kinds keeps every note, its links and its search index", () => {
  expect(start().ok).toBe(true);
  edit(`${WITH_KINDS}
    INSERT INTO people (id, slug, first_name) VALUES (1, 'a', 'A');
    INSERT INTO notes (id, body, category, kind) VALUES
      (1, 'Census', 'source', 'lead'), (2, 'Told by Nan', 'story', 'hearsay'),
      (3, 'Overview', 'story', 'lead'), (4, 'Certificate', NULL, 'evidence'),
      (5, 'Question', NULL, 'lead'), (6, 'Unsorted', NULL, 'hearsay');
    INSERT INTO note_people VALUES (2, 1);`);
  const { result } = start(`{
    categories: db.query("SELECT category FROM notes ORDER BY id").all().map((n) => n.category),
    columns: db.query("SELECT name FROM pragma_table_info('notes')").all().map((c) => c.name),
    linked: db.query("SELECT note_id FROM note_people").all(),
    found: db.query("SELECT rowid AS id FROM notes_fts WHERE notes_fts MATCH 'nan'").all(),
    inbox: db.query("SELECT id FROM v_research_inbox").all().length,
  }`);
  expect(result).toEqual({
    categories: ["source", "memory", "research", "source", "research", null],
    columns: expect.not.arrayContaining(["kind"]),
    linked: [{ note_id: 2 }],
    found: [{ id: 2 }],
    inbox: 6,
  });
});

test("only an update to an existing family tree makes a copy of it first", () => {
  expect(start().ok).toBe(true);
  expect(start().ok).toBe(true);
  expect(backups()).toEqual([]);

  edit(
    `${WITH_KINDS} INSERT INTO notes (body, kind) VALUES ('Before', 'lead');`,
  );
  expect(start().ok).toBe(true);
  expect(start().ok).toBe(true);
  expect(backups()).toHaveLength(1);
  const copy = new Database(join(dir, backups()[0]), { readonly: true });
  expect(copy.query("SELECT body, kind FROM notes").all()).toEqual([
    { body: "Before", kind: "lead" },
  ]);
  copy.close();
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
