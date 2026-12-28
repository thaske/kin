import { expect, test } from "bun:test";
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
  expect(html.match(/<a /g)).toHaveLength(1);
});
