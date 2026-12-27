import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NoteBody } from "./client/components/NoteBody";
import { notePreview } from "./client/lib/notePreview";

test("NoteBody links local slugs and legacy IDs but not arbitrary routes", () => {
  const html = renderToStaticMarkup(
    createElement(NoteBody, {
      text: "[Pat](/people/42) [Sam](/people/sam-li) [Ana](/people/анна-כהן) [unsafe](//example.org/people/42) [other](/people/42/edit)",
    }),
  );
  expect(html).toContain('href="/people/42"');
  expect(html).toContain('href="/people/sam-li"');
  expect(html).toContain('href="/people/анна-כהן"');
  expect(html.match(/href=/g)).toHaveLength(3);
});

test("NoteBody formats Markdown without activating HTML, scripts or remote images", () => {
  const html = renderToStaticMarkup(
    createElement(NoteBody, {
      text: "# History\n- **first**\n- [source](https://example.org)\n[bad](javascript:alert(1))\n<img onerror=alert(1)>\n![photo](https://example.org/a.jpg)",
    }),
  );
  expect(html).toContain("<strong>first</strong>");
  expect(html).toContain('href="https://example.org"');
  expect(html).not.toContain('href="javascript:');
  expect(html).not.toContain("<img");
  expect(html).toContain("&lt;img");
});

test("NoteBody renders tables, nested lists and line breaks", () => {
  const html = renderToStaticMarkup(
    createElement(NoteBody, {
      text: "| Year | Record |\n|---|--:|\n| ~1904 | [Pat](/people/42) |\n\n- a\n  - b\n\n- [x] done\n\nline one\nline two\n\n<https://example.org/a_b>",
    }),
  );
  expect(html).toMatch(/<th[^>]*>Year<\/th>/);
  expect(html).toMatch(/<td[^>]*text-align:right[^>]*><a href="\/people\/42"/);
  expect(html).toContain("~1904");
  expect(html.match(/<ul/g)?.length).toBeGreaterThan(1);
  expect(html).toContain('type="checkbox"');
  expect(html).toMatch(/line one<br\/>\s*line two/);
  expect(html).toContain('href="https://example.org/a_b"');
});

test("notePreview keeps the words and drops the Markdown symbols", () => {
  expect(
    notePreview(
      "## Born\n**Pat** [Li](/people/42), ~1904\nin `Bari`\n\n- one\n- two\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n<b>x</b> 2 * 3",
    ),
  ).toBe("Born Pat Li, ~1904 in Bari one two A B 1 2 <b>x</b> 2 * 3");
});

test("NoteBody links to Kin's files but not to other paths", () => {
  const html = renderToStaticMarkup(
    createElement(NoteBody, {
      text: "[scan](/uploads/ft-0a1b.jpg) [up](/uploads/../api/people) [api](/api/people)",
    }),
  );
  expect(html).toContain('href="/uploads/ft-0a1b.jpg"');
  expect(html.match(/<a /g)?.length).toBe(1);
});

test("a file shared by several old notes stays attached to each", () => {
  const dir = mkdtempSync(join(tmpdir(), "kin-shared-files-"));
  try {
    const run = (code: string) => {
      const child = Bun.spawnSync(
        [
          process.execPath,
          "-e",
          `const { getDb } = await import(${JSON.stringify(join(import.meta.dir, "db/database.ts"))});
           const db = getDb(); ${code}`,
        ],
        { env: { ...process.env, KIN_DATA_DIR: dir } },
      );
      expect(child.stderr.toString()).toBe("");
      expect(child.exitCode).toBe(0);
      return child.stdout.toString();
    };
    run(
      `db.exec("INSERT INTO notes (id, body) VALUES (1, 'a'), (2, 'b'), (3, 'c')")`,
    );
    const old = new Database(join(dir, "family.db"));
    old.exec(`PRAGMA user_version = 0;
      DROP TABLE attachments;
      CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT,
        note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        file_path TEXT NOT NULL UNIQUE, original_name TEXT NOT NULL);
      INSERT INTO attachments VALUES (7, 1, 'x.pdf', 'Letter.pdf');
      ALTER TABLE notes ADD COLUMN file_path TEXT;
      UPDATE notes SET file_path = 'x.pdf' WHERE id IN (1, 2);`);
    old.close();
    for (let i = 0; i < 2; i++) {
      const out = run(`console.log(JSON.stringify({
        files: db.query("SELECT * FROM attachments ORDER BY note_id").all(),
        columns: db.query("SELECT name FROM pragma_table_info('notes')").all().map((c) => c.name),
      }));`);
      const { files, columns } = JSON.parse(out);
      expect(files).toEqual([
        {
          id: 7,
          note_id: 1,
          file_path: "x.pdf",
          original_name: "Letter.pdf",
        },
        {
          id: expect.any(Number),
          note_id: 2,
          file_path: "x.pdf",
          original_name: "Letter.pdf",
        },
      ]);
      expect(columns).not.toContain("file_path");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("legacy note paths survive migration and repeated startup", () => {
  const dir = mkdtempSync(join(tmpdir(), "kin-legacy-notes-"));
  try {
    const db = new Database(join(dir, "family.db"), { create: true });
    db.exec(`
      CREATE TABLE people (id INTEGER PRIMARY KEY, first_name TEXT, last_name TEXT,
        birth_date TEXT, death_date TEXT, bio TEXT, photo_path TEXT, created_by TEXT);
      CREATE TABLE notes (id INTEGER PRIMARY KEY, title TEXT, body TEXT, source TEXT,
        kind TEXT, status TEXT, file_path TEXT, created_at TEXT);
      INSERT INTO people (id,first_name,last_name,birth_date) VALUES
        (1,'Ada','Reed',NULL), (2,'Ada','Reed','1900');
      INSERT INTO notes VALUES (1, 'Old', '[A](/people/1) [B](/people/2) [external](https://example.org/people/1) [missing](/people/99)', NULL, 'lead', 'inbox', 'old.pdf', '1999');
    `);
    db.close();
    for (let i = 0; i < 2; i++) {
      const run = Bun.spawnSync(
        [
          process.execPath,
          "-e",
          `const { requireNote } = await import(${JSON.stringify(join(import.meta.dir, "domain/notes.ts"))});
         console.log(JSON.stringify(requireNote(1)));`,
        ],
        { env: { ...process.env, KIN_DATA_DIR: dir } },
      );
      expect(run.exitCode).toBe(0);
      expect(JSON.parse(run.stdout.toString())).toMatchObject({
        body: "[A](/people/ada-reed) [B](/people/ada-reed-1900) [external](https://example.org/people/1) [missing](/people/99)",
        category: "research",
        attachments: [
          { id: 1, note_id: 1, original_name: "old.pdf", file_path: "old.pdf" },
        ],
      });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
