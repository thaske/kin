import { FileText, type LucideIcon, Quote } from "lucide-react";
import type { Note, NoteCategory } from "../../shared/types";
import { cn, noteLabel, sourceBeyondTitle } from "../lib/utils";
import { LinkedText, LinkPill } from "./ui/primitives";

const CATEGORY_META: Record<
  NoteCategory,
  { icon: LucideIcon; className: string }
> = {
  source: { icon: FileText, className: "text-status-inbox" },
  memory: { icon: Quote, className: "text-union" },
};

function NoteCategoryLabel({ category }: { category?: NoteCategory | null }) {
  if (!category) return null;
  const { icon: Icon, className } = CATEGORY_META[category];
  return (
    <span
      className={cn("inline-flex items-center gap-1 font-medium", className)}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {noteLabel({ category })}
    </span>
  );
}

/** Category and the source line underneath. */
export function NoteDetails({
  note,
}: {
  note: Pick<Note, "title" | "source"> & Partial<Pick<Note, "category">>;
}) {
  const source = sourceBeyondTitle(note);
  if (!source && !note.category) return null;
  return (
    <div className="mt-0.5 space-y-0.5 text-xs leading-5 text-ink-subtle">
      {note.category ? (
        <div className="flex flex-wrap items-center gap-x-2.5">
          <NoteCategoryLabel category={note.category} />
        </div>
      ) : null}
      {source ? (
        <p className="min-w-0 text-ink-soft [overflow-wrap:anywhere]">
          <SourceText source={source} />
        </p>
      ) : null}
    </div>
  );
}

export function SourceText({
  source,
  pills = false,
}: {
  source: string;
  pills?: boolean;
}) {
  if (/^https?:\/\/\S+$/i.test(source)) {
    if (pills) return <LinkPill url={source} />;
    try {
      return (
        <a
          href={source}
          target="_blank"
          rel="noreferrer"
          title={source}
          className="text-leaf hover:underline"
        >
          {new URL(source).hostname.replace(/^www\./, "")}
        </a>
      );
    } catch {
      return <span>{source}</span>;
    }
  }
  return <LinkedText text={source} variant={pills ? "pill" : "link"} />;
}
