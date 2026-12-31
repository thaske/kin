import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NoteBody } from "./client/components/NoteBody";
import {
  MessageFields,
  OriginalMessages,
} from "./client/components/OriginalMessages";
import { VersionHistory } from "./client/components/VersionHistory";
import { notePreview } from "./client/lib/notePreview";

test("original messages appear inline as literal text and leave no empty section", () => {
  expect(renderToStaticMarkup(createElement(OriginalMessages, {}))).toBe("");
  const html = renderToStaticMarkup(
    createElement(OriginalMessages, {
      messages: [
        {
          sender: "Aunt Jill",
          sent_date: "2019-05",
          text: "I remember.\n**Yes** <img src=x>",
        },
        { text: "שלום" },
      ],
    }),
  );
  expect(html).toContain("Original messages");
  expect(html).toContain("Aunt Jill");
  expect(html).toContain("May 2019");
  expect(html).toContain("I remember.\n**Yes** &lt;img src=x&gt;");
  expect(html).not.toContain("<details");
  expect(html).toContain('dir="auto"');
});

test("a profile preview shows the original words even without a sender or date", () => {
  const html = renderToStaticMarkup(
    createElement(OriginalMessages, {
      preview: true,
      messages: [{ text: "The tin was blue." }],
    }),
  );
  expect(html).toContain(">Original message<");
  expect(html).toContain("The tin was blue.");
  expect(html).not.toContain("<details");
});

test("the editor shows all message fields together in the order received", () => {
  const html = renderToStaticMarkup(
    createElement(MessageFields, {
      messages: [{ text: "First" }, { sender: "Jill", text: "Second" }],
      change: () => {},
    }),
  );
  expect(
    html.match(/<textarea[^>]*>[^<]*/g)?.map((tag) => tag.split(">")[1]),
  ).toEqual(["First", "Second"]);
  expect(html).toContain('value="Jill"');
  expect(html).not.toContain("aria-expanded");
});

test("history compares the current note to its last draft, skipping citation snapshots", () => {
  const html = renderToStaticMarkup(
    createElement(VersionHistory, {
      kind: "note",
      record: {
        id: 1,
        title: "School",
        body: "She **taught** here.",
        source: null,
        created_at: "2026-01-01 12:00:00",
        created_by: "user",
        updated_by: "agent",
        category: null,
        attachments: [],
      },
      history: [
        {
          id: 2,
          title: "Previous citation",
          body: "Gazette",
          source: null,
          recorded: null,
          updated_by: null,
        },
        {
          id: 1,
          title: "College",
          body: "She studied here.",
          source: "Directory",
          recorded: null,
          updated_by: "user",
        },
      ],
      onBack: () => {},
    }),
  );
  expect(
    html.match(/<del[^>]*>[^<]+/g)?.map((tag) => tag.split(">")[1]),
  ).toEqual(["College", "studied", "Directory"]);
  expect(
    html.match(/<ins[^>]*>[^<]+/g)?.map((tag) => tag.split(">")[1]),
  ).toEqual(["School", "taught"]);
  expect(html).toContain(">Agent<");
  expect(html).toContain(">You<");
  expect(html).toContain("Gazette");
});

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
  expect(html.match(/<a /g)).toHaveLength(1);
});
