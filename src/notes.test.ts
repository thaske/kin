import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NoteBody } from "./client/components/NoteBody";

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
        category: null,
        kind: "lead",
        file_path: "old.pdf",
        attachments: [
          { id: 1, note_id: 1, original_name: "old.pdf", file_path: "old.pdf" },
        ],
      });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
