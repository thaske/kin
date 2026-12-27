import { X } from "lucide-react";
import { type KeyboardEvent, useState } from "react";
import type { InboxNote } from "../../shared/types";
import { api } from "../api";
import { usePagedList } from "../lib/lazyList";
import { notePreview } from "../lib/notePreview";
import { LoadMore } from "./ui/LoadMore";
import { Input } from "./ui/primitives";

const titleOf = (note: InboxNote) =>
  note.title || notePreview(note.body).slice(0, 80) || `Note #${note.id}`;

/** Finds one note, or several when `multiple` is set. */
export function NotePicker({
  value,
  onChange,
  multiple = false,
  excludeIds = [],
}: {
  value: InboxNote[];
  onChange: (notes: InboxNote[]) => void;
  multiple?: boolean;
  excludeIds?: number[];
}) {
  return (
    <div className="space-y-1.5">
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5 pt-1">
          {value.map((note) => (
            <li
              key={note.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-leaf-wash py-1 pl-2.5 pr-1.5 text-xs font-medium text-leaf-dark"
            >
              <span className="truncate">{titleOf(note)}</span>
              <button
                type="button"
                aria-label={`Remove ${titleOf(note)}`}
                onClick={() => onChange(value.filter((n) => n.id !== note.id))}
                className="shrink-0 cursor-pointer rounded-full p-0.5 hover:bg-line"
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {multiple || value.length === 0 ? (
        <NoteSearch
          excludeIds={[...excludeIds, ...value.map((note) => note.id)]}
          onPick={(note) => onChange(multiple ? [...value, note] : [note])}
        />
      ) : null}
    </div>
  );
}

function NoteSearch({
  excludeIds,
  onPick,
}: {
  excludeIds: number[];
  onPick: (note: InboxNote) => void;
}) {
  const [query, setQuery] = useState("");
  const contains = query.trim();
  const { items, isPending, error, more } = usePagedList({
    queryKey: ["notes", "picker", contains, excludeIds],
    fetchPage: (range, signal) =>
      api.listNotes({ contains, exclude: excludeIds, ...range }, signal),
    idOf: (note) => note.id,
  });
  // The last results stay up while the next ones load.
  const notes = items.filter((note) => !excludeIds.includes(note.id));

  function handleKeyDown(e: KeyboardEvent) {
    // Never submit the surrounding form from the search box.
    if (e.key === "Enter") e.preventDefault();
  }

  return (
    <>
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeyDown}
        aria-label="Search notes"
        placeholder="Search notes..."
      />
      {notes.length === 0 ? (
        <p className="px-1 py-2 text-xs text-ink-subtle">
          {error
            ? error.message
            : isPending
              ? "Loading notes..."
              : contains
                ? `No notes match "${contains}".`
                : "No notes to choose from."}
        </p>
      ) : (
        <div key={contains} className="max-h-36 overflow-y-auto">
          {notes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => onPick(note)}
              className="block w-full cursor-pointer truncate rounded-md px-2 py-1.5 text-left text-xs text-ink-soft transition-colors hover:bg-hover hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-leaf"
            >
              {titleOf(note)}
            </button>
          ))}
          <LoadMore more={more} />
        </div>
      )}
    </>
  );
}
