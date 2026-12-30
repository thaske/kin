import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";

/** Shared with NoteBody. A single ~ usually means "about" in dates, not a strikethrough. */
export const GFM_OPTIONS = { singleTilde: false };

// Previews show two lines at most, so there is no need to parse a whole note.
const PREVIEW_SOURCE_LENGTH = 1000;

const parser = unified().use(remarkParse).use(remarkGfm, GFM_OPTIONS);

type MarkdownNode = {
  type: string;
  value?: string;
  alt?: string | null;
  children?: MarkdownNode[];
};

const INLINE_PARENTS = new Set([
  "paragraph",
  "heading",
  "tableCell",
  "emphasis",
  "strong",
  "delete",
  "link",
  "linkReference",
]);

function plainText(node: MarkdownNode): string {
  if (node.type === "break") return "\n";
  if (node.children)
    return node.children
      .map(plainText)
      .join(
        INLINE_PARENTS.has(node.type)
          ? ""
          : node.type === "tableRow"
            ? " "
            : "\n",
      );
  return node.value ?? node.alt ?? "";
}

export function noteText(body: string): string {
  return plainText(parser.parse(body));
}

/** The start of a note as one line of plain text, without Markdown symbols. */
export function notePreview(body: string): string {
  return noteText(body.slice(0, PREVIEW_SOURCE_LENGTH))
    .replace(/\s+/g, " ")
    .trim();
}
