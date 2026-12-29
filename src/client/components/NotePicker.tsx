import { Plus, X } from "lucide-react";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useId,
  useRef,
  useState,
} from "react";
import type { InboxNote } from "../../shared/types";
import { api } from "../api";
import { usePagedList } from "../lib/lazyList";
import { notePreview } from "../lib/notePreview";
import { cn, markEdited } from "../lib/utils";
import { LoadMore } from "./ui/LoadMore";
import { PickerPopover } from "./ui/PickerPopover";
import { Button, Input } from "./ui/primitives";

const titleOf = (note: InboxNote) =>
  note.title || notePreview(note.body).slice(0, 80) || `Note #${note.id}`;

function AddNoteButton({
  adding,
  popover,
  buttonRef,
  onToggle,
  onClose,
  searchBox,
}: {
  adding: boolean;
  popover: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onClose: () => void;
  searchBox: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  return (
    <div ref={rootRef} className="inline-flex first:-ml-3">
      <Button
        ref={buttonRef}
        variant="ghost"
        size="sm"
        className="rounded-full"
        aria-expanded={adding}
        onClick={onToggle}
      >
        {adding ? (
          <X className="h-3.5 w-3.5" />
        ) : (
          <Plus className="h-3.5 w-3.5" />
        )}
        {adding ? "Cancel" : "Add note"}
      </Button>
      {popover && adding ? (
        <PickerPopover
          anchorRef={buttonRef}
          rootRef={rootRef}
          title="Add note"
          width={416}
          onClose={onClose}
        >
          {searchBox}
        </PickerPopover>
      ) : null}
    </div>
  );
}

/** Finds one note, or several when `multiple` is set. */
export function NotePicker({
  value,
  onChange,
  multiple = false,
  excludeIds = [],
  popover = false,
}: {
  value: InboxNote[];
  onChange: (notes: InboxNote[]) => void;
  multiple?: boolean;
  excludeIds?: number[];
  /** Opens the add-note search as a floating dropdown instead of inline. */
  popover?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);

  function stopAdding() {
    setAdding(false);
    addButton.current?.focus();
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (!adding || e.key !== "Escape") return;
    // Close only the search, not a dialog around it.
    e.preventDefault();
    e.stopPropagation();
    stopAdding();
  }

  const searchBox = (
    <NoteSearch
      autoFocus={multiple}
      inPopover={popover}
      excludeIds={[...excludeIds, ...value.map((note) => note.id)]}
      onPick={(note) => {
        markEdited(addButton.current);
        onChange(multiple ? [...value, note] : [note]);
        if (multiple) stopAdding();
      }}
    />
  );

  const showInline = !popover && (multiple ? adding : value.length === 0);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: catches Escape from the search box inside
    <div className="space-y-1.5" onKeyDown={handleKeyDown}>
      {value.length > 0 || multiple ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {value.map((note) => (
            <span
              key={note.id}
              className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-leaf-wash py-1 pl-2.5 pr-1.5 text-xs font-medium text-leaf-dark"
            >
              <span className="truncate">{titleOf(note)}</span>
              <button
                type="button"
                aria-label={`Remove ${titleOf(note)}`}
                onClick={(e) => {
                  markEdited(e.currentTarget);
                  onChange(value.filter((n) => n.id !== note.id));
                }}
                className="shrink-0 cursor-pointer rounded-full p-0.5 hover:bg-line"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {multiple ? (
            <AddNoteButton
              adding={adding}
              popover={popover}
              buttonRef={addButton}
              onToggle={() => setAdding(!adding)}
              onClose={stopAdding}
              searchBox={searchBox}
            />
          ) : null}
        </div>
      ) : null}
      {showInline ? searchBox : null}
    </div>
  );
}

function emptyMessage(
  contains: string,
  isPending: boolean,
  error: Error | null,
) {
  if (error) return error.message;
  if (isPending) return "Loading notes...";
  return contains
    ? `No notes match "${contains}".`
    : "No notes to choose from.";
}

function NoteSearch({
  excludeIds,
  onPick,
  autoFocus = false,
  inPopover = false,
}: {
  excludeIds: number[];
  onPick: (note: InboxNote) => void;
  autoFocus?: boolean;
  inPopover?: boolean;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const contains = query.trim();
  const { items, isPending, isPlaceholderData, error, refetch, more } =
    usePagedList({
      queryKey: ["notes", "picker", contains, excludeIds],
      fetchPage: (range, signal) =>
        api.listNotes({ contains, exclude: excludeIds, ...range }, signal),
      idOf: (note) => note.id,
    });
  // The last results stay up while the next ones load.
  const notes = items.filter((note) => !excludeIds.includes(note.id));
  const active = Math.min(activeIndex, Math.max(notes.length - 1, 0));

  function moveActive(step: number) {
    if (notes.length === 0) return;
    setActiveIndex((active + step + notes.length) % notes.length);
  }

  async function pickActive() {
    if (!isPending && !isPlaceholderData) {
      if (notes[active]) onPick(notes[active]);
      return;
    }
    // Enter came before the results: wait for them, not for what they replace.
    const { data: fresh } = await refetch({ cancelRefetch: false });
    const first = fresh?.pages[0]?.items[0];
    if (first) onPick(first);
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      moveActive(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      // Never submit the surrounding form from the search box.
      e.preventDefault();
      void pickActive();
    }
  }

  return (
    <div className="space-y-1.5">
      <Input
        role="combobox"
        aria-label="Search notes"
        aria-expanded={notes.length > 0}
        aria-controls={listId}
        aria-activedescendant={
          notes[active] ? `${listId}-${notes[active].id}` : undefined
        }
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
        placeholder="Search notes..."
      />
      {notes.length === 0 ? (
        <p className="px-1 py-2 text-xs text-ink-subtle">
          {emptyMessage(contains, isPending, error)}
        </p>
      ) : (
        <div
          key={contains}
          id={listId}
          role="listbox"
          className={cn(
            "space-y-0.5 overflow-y-auto",
            inPopover
              ? "max-h-64 sm:max-h-[var(--popover-max-h,16rem)]"
              : "max-h-40 rounded-lg border border-line bg-surface p-1",
          )}
        >
          {notes.map((note, index) => (
            <button
              key={note.id}
              id={`${listId}-${note.id}`}
              type="button"
              role="option"
              aria-selected={index === active}
              tabIndex={-1}
              onMouseMove={() => setActiveIndex(index)}
              onClick={() => onPick(note)}
              className={cn(
                "block w-full cursor-pointer truncate rounded-md px-2 py-1.5 text-left text-xs transition-colors",
                index === active
                  ? "bg-leaf-wash text-ink"
                  : "text-ink-soft hover:bg-hover hover:text-ink",
              )}
            >
              {titleOf(note)}
            </button>
          ))}
          <LoadMore more={more} />
        </div>
      )}
    </div>
  );
}
