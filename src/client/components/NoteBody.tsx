import type { ReactNode } from "react";
import { LinkedText } from "./ui/primitives";

// Deliberately small Markdown subset. All source text stays in React text nodes;
// never interpret HTML, embed remote images or allow arbitrary link protocols.
const INLINE =
  /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^[\]]+)\]\((https?:\/\/[^\s()<>]+|\/inbox\?note=[1-9]\d*|\/people\/[\p{L}\p{M}\p{N}-]+)\)/giu;

function inline(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let from = 0;
  for (const match of text.matchAll(INLINE)) {
    const [raw, code, bold, italic, label, url] = match;
    const start = match.index;
    if (from < start)
      parts.push(
        <LinkedText key={`text-${from}`} text={text.slice(from, start)} />,
      );
    if (code)
      parts.push(
        <code key={start} className="rounded bg-hover px-1">
          {code}
        </code>,
      );
    else if (bold) parts.push(<strong key={start}>{bold}</strong>);
    else if (italic) parts.push(<em key={start}>{italic}</em>);
    else
      parts.push(
        <a
          key={start}
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-leaf underline"
        >
          {label}
        </a>,
      );
    from = start + raw.length;
  }
  if (from < text.length)
    parts.push(<LinkedText key={`text-${from}`} text={text.slice(from)} />);
  return parts;
}

function lineContent(line: string) {
  if (!line) return <br />;
  const heading = /^#{1,6}\s+(.+)/.exec(line);
  if (heading)
    return <h4 className="font-semibold text-ink">{inline(heading[1])}</h4>;
  if (line.startsWith("> "))
    return (
      <blockquote className="border-l-2 border-line-strong pl-3 italic">
        {inline(line.slice(2))}
      </blockquote>
    );
  return inline(line);
}

const BULLET = /^[-*+]\s+/;
const NUMBER = /^\d+\.\s+/;

function listBlock(lines: string[], start: number) {
  const ordered = NUMBER.test(lines[start]);
  const List = ordered ? "ol" : "ul";
  const marker = ordered ? NUMBER : BULLET;
  const items = [];
  let i = start;
  while (i < lines.length && marker.test(lines[i])) {
    items.push(<li key={i}>{inline(lines[i].replace(marker, ""))}</li>);
    i++;
  }
  return {
    next: i,
    block: (
      <List
        key={start}
        className={ordered ? "list-decimal pl-5" : "list-disc pl-5"}
      >
        {items}
      </List>
    ),
  };
}

export function NoteBody({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const start = i;
    const line = lines[i++];
    if (line.startsWith("```")) {
      while (i < lines.length && !lines[i].startsWith("```")) i++;
      blocks.push(
        <pre key={start} className="overflow-x-auto rounded bg-hover p-2">
          <code>{lines.slice(start + 1, i).join("\n")}</code>
        </pre>,
      );
      i++;
    } else if (BULLET.test(line) || NUMBER.test(line)) {
      const list = listBlock(lines, start);
      blocks.push(list.block);
      i = list.next;
    } else {
      blocks.push(
        <div key={start} className="whitespace-pre-wrap">
          {lineContent(line)}
        </div>,
      );
    }
  }
  return <div className="[overflow-wrap:anywhere]">{blocks}</div>;
}
