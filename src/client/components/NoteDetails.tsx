import { Compass, FileText, type LucideIcon, Quote } from "lucide-react";
import type { Note, NoteCategory } from "../../shared/types";
import { cn, noteLabel, sourceBeyondTitle } from "../lib/utils";
import { NOTE_STATUSES } from "./noteStatus";
import { LinkedText } from "./ui/primitives";

const DISPROVED = NOTE_STATUSES.find(({ value }) => value === "disproved");

const CATEGORY_META: Record<
  NoteCategory,
  { icon: LucideIcon; className: string }
> = {
  source: { icon: FileText, className: "text-status-inbox" },
  research: { icon: Compass, className: "text-status-researching" },
  memory: { icon: Quote, className: "text-union" },
};

export function NoteCategoryLabel({
  category,
}: {
  category?: NoteCategory | null;
}) {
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

/** Category, disproved warning (if any), and the source line underneath. */
export function NoteDetails({
  note,
}: {
  note: Pick<Note, "title" | "source"> &
    Partial<Pick<Note, "status" | "category">>;
}) {
  const source = sourceBeyondTitle(note);
  const disproved = note.status === "disproved" ? DISPROVED : undefined;
  if (!source && !note.category && !disproved) return null;
  const DisprovedIcon = disproved?.icon;
  return (
    <div className="mt-0.5 space-y-0.5 text-xs leading-5 text-ink-subtle">
      {note.category || (disproved && DisprovedIcon) ? (
        <div className="flex flex-wrap items-center gap-x-2.5">
          <NoteCategoryLabel category={note.category} />
          {disproved && DisprovedIcon ? (
            <span
              className={cn(
                "inline-flex items-center gap-1 font-medium capitalize",
                disproved.iconClass,
              )}
            >
              <DisprovedIcon className="h-3 w-3" />
              {disproved.value}
            </span>
          ) : null}
        </div>
      ) : null}
      {source ? (
        <p className="min-w-0 text-ink-soft [overflow-wrap:anywhere]">
          <LinkedText text={source} />
        </p>
      ) : null}
    </div>
  );
}
