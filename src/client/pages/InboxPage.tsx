import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  FilePlus2,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { formatDate } from "../../shared/dates";
import type {
  InboxNote,
  NoteSort,
  ResearchBrief,
  ResearchSort,
} from "../../shared/types";
import {
  api,
  isNotFound,
  type NoteQuery,
  type ResearchBriefQuery,
} from "../api";
import { FactDialog } from "../components/FactDialog";
import { FormActions } from "../components/FormActions";
import { NoteAttachments } from "../components/NoteAttachments";
import { NoteBody } from "../components/NoteBody";
import { NoteCategoryLabel } from "../components/NoteDetails";
import { NoteDialog } from "../components/NoteDialog";
import { NotePreview } from "../components/NotePreview";
import { PersonPicker, PersonSearch } from "../components/PersonSearch";
import { Dropdown } from "../components/ui/Dropdown";
import { LoadMore } from "../components/ui/LoadMore";
import {
  Avatar,
  Button,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  LinkedText,
  LoadError,
  Textarea,
} from "../components/ui/primitives";
import { type MoreItems, usePagedList } from "../lib/lazyList";
import { INLINE_ERROR } from "../lib/queryClient";
import { cn, fullName, sourceBeyondTitle } from "../lib/utils";

type NotesTab = "memory" | "source" | "research";
type NoteStatusFilter = "all" | "untagged" | "uncited" | "cited" | "attached";
type ResearchStatusFilter = "all" | "untagged";

const TABS: { value: NotesTab; label: string }[] = [
  { value: "memory", label: "Memories" },
  { value: "source", label: "Sources" },
  { value: "research", label: "Research" },
];

const MONTH_FORMAT = new Intl.DateTimeFormat(undefined, {
  month: "long",
  year: "numeric",
});

function parseTimestamp(raw: string): Date {
  return new Date(`${raw.replace(" ", "T")}Z`);
}

/** Human bucket for a timestamp, for quiet headings in date-sorted lists. */
function timeBucket(raw: string, now = new Date()): string {
  const date = parseTimestamp(raw);
  if (Number.isNaN(date.getTime())) return "Earlier";
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  );
  if (date >= startOfToday) return "Today";
  const weekAgo = new Date(startOfToday);
  weekAgo.setDate(weekAgo.getDate() - 6);
  if (date >= weekAgo) return "This week";
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  if (date >= startOfMonth) return "This month";
  return MONTH_FORMAT.format(date);
}

function groupByBucket<T>(
  items: T[],
  getLabel: (item: T) => string,
): { label: string; items: T[] }[] {
  const groups: { label: string; items: T[] }[] = [];
  for (const item of items) {
    const label = getLabel(item);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}

function parsePositiveInt(raw: string | null): number | null {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function PersonFilterControl({
  personId,
  onChange,
}: {
  personId: number | null;
  onChange: (id: number | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const { data } = useQuery({
    queryKey: ["people", "ids", personId ? [personId] : []],
    queryFn: ({ signal }) =>
      api.listPeople({ ids: [personId as number] }, signal),
    enabled: personId !== null,
    placeholderData: keepPreviousData,
  });
  const person = data?.items[0] ?? null;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <Button
        variant="ghost"
        size="icon"
        aria-pressed={personId !== null}
        aria-expanded={open}
        title={person ? `Filtered by ${fullName(person)}` : "Filter by person"}
        onClick={() => setOpen((v) => !v)}
        className={personId !== null ? "bg-leaf-wash text-leaf" : ""}
      >
        <User className="h-4 w-4" />
      </Button>
      {open ? (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] sm:hidden"
          />
          <div className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-surface p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:z-30 sm:mt-1.5 sm:w-72 sm:rounded-xl sm:border sm:border-line-strong sm:p-2 sm:shadow-lg">
            <div className="mb-2 flex items-center justify-between sm:hidden">
              <span className="text-xs font-semibold text-ink-subtle">
                Filter by person
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="-mr-1 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-ink-subtle hover:bg-hover hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <PersonSearch
              autoFocus
              placeholder="Filter by person..."
              onPick={(picked) => {
                onChange(picked.id);
                setOpen(false);
              }}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

function ActivePersonChip({
  personId,
  onClear,
}: {
  personId: number;
  onClear: () => void;
}) {
  const { data } = useQuery({
    queryKey: ["people", "ids", [personId]],
    queryFn: ({ signal }) => api.listPeople({ ids: [personId] }, signal),
    placeholderData: keepPreviousData,
  });
  const person = data?.items[0];
  if (!person) return null;
  return (
    <div className="mb-2 flex items-center">
      <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-wash py-0.5 pl-1 pr-2 text-xs font-medium text-leaf-dark">
        <Avatar person={person} size="sm" className="h-5 w-5" />
        <span className="max-w-48 truncate">{fullName(person)}</span>
        <button
          type="button"
          aria-label={`Clear ${fullName(person)} filter`}
          onClick={onClear}
          className="cursor-pointer rounded-full p-0.5 text-leaf-dark/70 hover:bg-leaf/15 hover:text-leaf-dark"
        >
          <X className="h-3 w-3" />
        </button>
      </span>
    </div>
  );
}

function parseTaggedIds(raw?: string | null): number[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** The date on the reader's own calendar, as YYYY-MM-DD. */
function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A labelled control: beside its label when there is room, otherwise below it. */
function DetailRow({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="xl:grid xl:grid-cols-[8.5rem_minmax(0,1fr)]">
      <h3 className="text-sm font-semibold leading-9 text-ink">{title}</h3>
      <div className="flex min-h-9 flex-col items-start justify-center">
        {children}
      </div>
    </section>
  );
}

function ResearchBriefDialog({
  open,
  brief,
  onClose,
}: {
  open: boolean;
  brief?: ResearchBrief;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(brief?.title ?? "");
  const [body, setBody] = useState(brief?.body ?? "");
  const [personIds, setPersonIds] = useState<number[]>(
    parseTaggedIds(brief?.tagged_person_ids),
  );

  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () =>
      brief
        ? api.updateResearchBrief(brief.id, {
            title: title.trim(),
            body,
            person_ids: personIds,
          })
        : api.createResearchBrief({
            title: title.trim(),
            body,
            person_ids: personIds,
          }),
    onSuccess: onClose,
  });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={brief ? "Edit Research Brief" : "New Research Brief"}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-2.5"
      >
        <ErrorAlert message={mutation.error?.message} />
        <Field label="Title *">
          <Input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field label="Brief *" hint="Markdown supported">
          <Textarea
            required
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        <Field label="People" group>
          <PersonPicker multiple value={personIds} onChange={setPersonIds} />
        </Field>
        <FormActions
          onCancel={onClose}
          submitLabel={brief ? "Save Changes" : "Create Brief"}
          pending={mutation.isPending}
        />
      </form>
    </Dialog>
  );
}

function NoteDetailPane({
  note,
  onTagsChange,
  onEdit,
  onPromote,
  onDelete,
}: {
  note: InboxNote;
  onTagsChange: (personIds: number[]) => void;
  onEdit: () => void;
  onPromote: () => void;
  onDelete: () => void;
}) {
  const source = sourceBeyondTitle(note);
  const added = new Date(`${note.created_at.replace(" ", "T")}Z`);
  return (
    <article className="lg:flex lg:h-full lg:flex-col">
      <div className="lg:border-b lg:border-line lg:pb-4">
        <div className="flex flex-wrap-reverse items-end justify-between gap-x-6 gap-y-3">
          <h2 className="min-w-0 flex-1 basis-64 text-xl font-bold tracking-tight text-ink [overflow-wrap:anywhere]">
            {note.title || `Note #${note.id}`}
          </h2>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" onClick={onPromote}>
              <Sparkles className="h-3.5 w-3.5" />
              Promote to Fact
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onEdit}
              title="Edit note"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="hover:bg-danger-wash hover:text-danger"
              onClick={() => {
                if (window.confirm("Delete this note?")) onDelete();
              }}
              title="Delete note"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-ink-subtle">
          <NoteCategoryLabel category={note.category} />
          <time dateTime={added.toISOString()} title={added.toLocaleString()}>
            Added {formatDate(localDay(added))}
          </time>
        </div>
        {source ? (
          <p className="mt-1 text-sm text-ink-soft [overflow-wrap:anywhere]">
            <LinkedText text={source} />
          </p>
        ) : null}
      </div>

      <div className="mt-4 space-y-6 lg:-mx-4 lg:mt-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-4 lg:pb-10 lg:pt-4">
        <DetailRow title="Tagged people">
          <PersonPicker
            value={parseTaggedIds(note.tagged_person_ids)}
            onChange={onTagsChange}
            multiple
            linkToProfile
          />
        </DetailRow>

        <div className="text-[15px] leading-relaxed text-ink">
          <NoteBody text={note.body} />
        </div>
        <NoteAttachments note={note} editable />
      </div>
    </article>
  );
}

function ResearchDetailPane({
  brief,
  onTagsChange,
  onEdit,
  onDelete,
}: {
  brief: ResearchBrief;
  onTagsChange: (personIds: number[]) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const updated = new Date(`${brief.updated_at.replace(" ", "T")}Z`);
  return (
    <article className="lg:flex lg:h-full lg:flex-col">
      <div className="lg:border-b lg:border-line lg:pb-4">
        <div className="flex flex-wrap-reverse items-end justify-between gap-x-6 gap-y-3">
          <h2 className="min-w-0 flex-1 basis-64 text-xl font-bold tracking-tight text-ink [overflow-wrap:anywhere]">
            {brief.title}
          </h2>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={onEdit}
              title="Edit brief"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="hover:bg-danger-wash hover:text-danger"
              onClick={() => {
                if (window.confirm("Delete this research brief?")) onDelete();
              }}
              title="Delete brief"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-ink-subtle">
          <time
            dateTime={updated.toISOString()}
            title={updated.toLocaleString()}
          >
            Updated {formatDate(localDay(updated))}
          </time>
        </div>
      </div>

      <div className="mt-4 space-y-6 lg:-mx-4 lg:mt-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-4 lg:pb-10 lg:pt-4">
        <DetailRow title="People">
          <PersonPicker
            value={parseTaggedIds(brief.tagged_person_ids)}
            onChange={onTagsChange}
            multiple
            linkToProfile
          />
        </DetailRow>

        <div className="text-[15px] leading-relaxed text-ink">
          <NoteBody text={brief.body} />
        </div>
      </div>
    </article>
  );
}

function TimeGroupHeader({ label }: { label: string }) {
  return (
    <div className="sticky top-0 z-10 mb-1.5 border-b border-line-soft bg-surface/95 px-2.5 pb-1.5 pt-1 text-xs font-semibold tracking-wide text-ink-muted backdrop-blur-xs">
      {label}
    </div>
  );
}

function NoteList({
  notes,
  more,
  selectedId,
  grouped,
  emptyMessage,
  onSelect,
  onAddNote,
}: {
  notes: InboxNote[];
  more: MoreItems;
  selectedId: number | null;
  grouped: boolean;
  emptyMessage: string;
  onSelect: (id: number) => void;
  onAddNote: () => void;
}) {
  if (notes.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-ink-muted">{emptyMessage}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={onAddNote}
        >
          <Plus className="h-3.5 w-3.5" />
          Capture Note
        </Button>
      </div>
    );
  }
  const now = new Date();
  const groups = grouped
    ? groupByBucket(notes, (note) => timeBucket(note.created_at, now))
    : [{ label: "", items: notes }];

  return (
    <div className="-mx-2.5 max-h-[72vh] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1 lg:pb-10">
      {groups.map((group) => (
        <section key={group.label} className="mt-5 first:mt-0">
          {group.label ? <TimeGroupHeader label={group.label} /> : null}
          <div className="space-y-1">
            {group.items.map((note) => {
              const active = note.id === selectedId;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => onSelect(note.id)}
                  className={cn(
                    "block w-full cursor-pointer rounded-lg px-2.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-leaf",
                    active ? "bg-leaf-wash" : "hover:bg-hover",
                  )}
                >
                  <h3 className="text-sm font-medium text-ink line-clamp-1">
                    {note.title || `Note #${note.id}`}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted line-clamp-2 [overflow-wrap:anywhere]">
                    <NotePreview text={note.body} />
                  </p>
                  <div className="mt-1 flex items-center gap-3 text-xs text-ink-subtle">
                    <span className="min-w-0 truncate">
                      {note.tagged_people || "Untagged"}
                    </span>
                    {note.attachments.length ? (
                      <Paperclip className="h-3 w-3 shrink-0" />
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <LoadMore more={more} />
    </div>
  );
}

function ResearchList({
  briefs,
  more,
  selectedId,
  grouped,
  emptyMessage,
  onSelect,
  onAddBrief,
}: {
  briefs: ResearchBrief[];
  more: MoreItems;
  selectedId: number | null;
  grouped: boolean;
  emptyMessage: string;
  onSelect: (id: number) => void;
  onAddBrief: () => void;
}) {
  if (briefs.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="text-sm text-ink-muted">{emptyMessage}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={onAddBrief}
        >
          <Plus className="h-3.5 w-3.5" />
          New Brief
        </Button>
      </div>
    );
  }
  const now = new Date();
  const groups = grouped
    ? groupByBucket(briefs, (brief) => timeBucket(brief.updated_at, now))
    : [{ label: "", items: briefs }];

  return (
    <div className="-mx-2.5 max-h-[72vh] overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1 lg:pb-10">
      {groups.map((group) => (
        <section key={group.label} className="mt-5 first:mt-0">
          {group.label ? <TimeGroupHeader label={group.label} /> : null}
          <div className="space-y-1">
            {group.items.map((brief) => {
              const active = brief.id === selectedId;
              return (
                <button
                  key={brief.id}
                  type="button"
                  onClick={() => onSelect(brief.id)}
                  className={cn(
                    "block w-full cursor-pointer rounded-lg px-2.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-leaf",
                    active ? "bg-leaf-wash" : "hover:bg-hover",
                  )}
                >
                  <h3 className="text-sm font-medium text-ink line-clamp-1">
                    {brief.title}
                  </h3>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted line-clamp-2 [overflow-wrap:anywhere]">
                    <NotePreview text={brief.body} />
                  </p>
                  {brief.tagged_people ? (
                    <div className="mt-1 text-xs text-ink-subtle truncate">
                      {brief.tagged_people}
                    </div>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <LoadMore more={more} />
    </div>
  );
}

function useNoteSelection(list: {
  items: InboxNote[];
  loaded: boolean;
  narrowed: boolean;
}) {
  const [params, setParams] = useSearchParams();
  const selectedId = parsePositiveInt(params.get("note"));
  const setSelectedId = (id: number | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set("note", String(id));
        else next.delete("note");
        return next;
      },
      { replace: true },
    );

  const listed = list.items.find((note) => note.id === selectedId);
  const { data: unlisted, error } = useQuery({
    queryKey: ["notes", "one", selectedId],
    queryFn: () => api.getNote(selectedId as number),
    enabled: selectedId !== null && list.loaded && !listed,
  });
  const first = list.items[0] ?? null;

  if (listed || selectedId === null)
    return { error: null, selectedNote: listed ?? first, setSelectedId };
  if (error) return { error, selectedNote: null, setSelectedId };
  return {
    error: null,
    selectedNote: list.narrowed ? first : (unlisted ?? null),
    setSelectedId,
  };
}

function SelectionError({ error }: { error: Error | null }) {
  if (!error) return null;
  return (
    <p className="text-sm text-ink-soft">
      {isNotFound(error) ? "This note no longer exists." : error.message}
    </p>
  );
}

async function syncNoteTags(note: InboxNote, ids: number[]) {
  const current = parseTaggedIds(note.tagged_person_ids);
  for (const id of ids)
    if (!current.includes(id)) await api.tagNotePerson(note.id, id);
  for (const id of current)
    if (!ids.includes(id)) await api.untagNotePerson(note.id, id);
}

function emptyNotesMessage(tab: "memory" | "source", filtered: boolean) {
  if (filtered) return "No matching notes.";
  return tab === "memory" ? "No memories yet." : "No sources yet.";
}

function NotesListSection({
  error,
  hasPage,
  isPending,
  onRetry,
  listKey,
  notes,
  more,
  selectedId,
  grouped,
  emptyMessage,
  onSelect,
  onAddNote,
}: {
  error: Error | null;
  hasPage: boolean;
  isPending: boolean;
  onRetry: () => void;
  listKey: string;
  notes: InboxNote[];
  more: MoreItems;
  selectedId: number | null;
  grouped: boolean;
  emptyMessage: string;
  onSelect: (id: number) => void;
  onAddNote: () => void;
}) {
  if (error && !hasPage) return <LoadError error={error} onRetry={onRetry} />;
  if (isPending) {
    return (
      <div className="py-10 text-center text-sm text-ink-subtle">
        Loading notes...
      </div>
    );
  }
  return (
    <NoteList
      key={listKey}
      notes={notes}
      more={more}
      selectedId={selectedId}
      grouped={grouped}
      emptyMessage={emptyMessage}
      onSelect={onSelect}
      onAddNote={onAddNote}
    />
  );
}

function ListToolbar({
  query,
  placeholder,
  searchLabel,
  personId,
  filterValue,
  filterLabel,
  filterOptions,
  sortValue,
  sortLabel,
  sortOptions,
  total,
  onQueryChange,
  onPersonChange,
  onFilterChange,
  onSortChange,
}: {
  query: string;
  placeholder: string;
  searchLabel: string;
  personId: number | null;
  filterValue: string;
  filterLabel: string;
  filterOptions: { value: string; label: string }[];
  sortValue: string;
  sortLabel: string;
  sortOptions: { value: string; label: string }[];
  total?: number;
  onQueryChange: (value: string) => void;
  onPersonChange: (id: number | null) => void;
  onFilterChange: (value: string) => void;
  onSortChange: (value: string) => void;
}) {
  return (
    <>
      <div className="mb-2 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
          <Input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            aria-label={searchLabel}
            placeholder={placeholder}
            className="pl-9"
          />
        </div>
        <PersonFilterControl personId={personId} onChange={onPersonChange} />
      </div>

      {personId !== null ? (
        <ActivePersonChip
          personId={personId}
          onClear={() => onPersonChange(null)}
        />
      ) : null}

      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="-ml-2 flex items-center gap-1">
          <Dropdown
            value={filterValue}
            options={filterOptions}
            onChange={onFilterChange}
            label={filterLabel}
            size="sm"
            active={filterValue !== "all"}
          />
          <Dropdown
            value={sortValue}
            options={sortOptions}
            onChange={onSortChange}
            label={sortLabel}
            size="sm"
          />
        </div>
        {total !== undefined ? (
          <span className="text-xs tabular-nums text-ink-subtle">{total}</span>
        ) : null}
      </div>
    </>
  );
}

const NOTE_SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "title", label: "Title A–Z" },
];

const RESEARCH_SORT_OPTIONS = [
  { value: "newest", label: "Recently updated" },
  { value: "oldest", label: "Oldest" },
  { value: "title", label: "Title A–Z" },
];

const RESEARCH_FILTER_OPTIONS = [
  { value: "all", label: "All" },
  { value: "untagged", label: "Untagged" },
];

function noteFilterOptions(tab: "memory" | "source") {
  const base = [
    { value: "all", label: "All" },
    { value: "untagged", label: "Untagged" },
    { value: "uncited", label: "Uncited" },
    { value: "cited", label: "Cited" },
  ];
  return tab === "source"
    ? [...base, { value: "attached", label: "With files" }]
    : base;
}

function buildNoteQuery(
  tab: "memory" | "source",
  personId: number | null,
  statusFilter: NoteStatusFilter,
  sort: NoteSort,
  query: string,
): NoteQuery {
  return {
    category: tab,
    person_id: personId ?? undefined,
    has_attachment: statusFilter === "attached" ? true : undefined,
    untagged: statusFilter === "untagged" ? true : undefined,
    cited:
      statusFilter === "cited"
        ? true
        : statusFilter === "uncited"
          ? false
          : undefined,
    sort,
    contains: query.trim(),
  };
}

function NotesTabView({
  tab,
  query,
  personId,
  statusFilter,
  sort,
  onQueryChange,
  onPersonChange,
  onStatusFilterChange,
  onSortChange,
  onAddNote,
}: {
  tab: "memory" | "source";
  query: string;
  personId: number | null;
  statusFilter: NoteStatusFilter;
  sort: NoteSort;
  onQueryChange: (value: string) => void;
  onPersonChange: (id: number | null) => void;
  onStatusFilterChange: (value: NoteStatusFilter) => void;
  onSortChange: (value: NoteSort) => void;
  onAddNote: () => void;
}) {
  const [editingNote, setEditingNote] = useState<InboxNote | null>(null);
  const [promotingNote, setPromotingNote] = useState<InboxNote | null>(null);

  const filters = buildNoteQuery(tab, personId, statusFilter, sort, query);
  const narrowed = Boolean(
    query.trim() || personId !== null || statusFilter !== "all",
  );

  const { items, page, isPending, error, refetch, more } = usePagedList({
    queryKey: ["notes", "list", filters],
    fetchPage: (range, signal) =>
      api.listNotes({ ...filters, ...range }, signal),
    idOf: (note) => note.id,
  });

  const {
    error: selectionError,
    selectedNote,
    setSelectedId,
  } = useNoteSelection({
    items,
    loaded: page !== undefined,
    narrowed,
  });

  const tagsMutation = useMutation({
    mutationFn: ({ note, ids }: { note: InboxNote; ids: number[] }) =>
      syncNoteTags(note, ids),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (id: number) => api.deleteNote(id),
    onSuccess: () => setSelectedId(null),
  });

  return (
    <>
      <title>{`${selectedNote?.title || "Notes"} - kin`}</title>
      <div className="min-w-0 lg:col-span-5 lg:flex lg:min-h-0 lg:flex-col">
        <ListToolbar
          query={query}
          placeholder="Search notes..."
          searchLabel="Search notes"
          personId={personId}
          filterValue={statusFilter}
          filterLabel="Filter notes"
          filterOptions={noteFilterOptions(tab)}
          sortValue={sort}
          sortLabel="Sort notes"
          sortOptions={NOTE_SORT_OPTIONS}
          total={page?.total}
          onQueryChange={onQueryChange}
          onPersonChange={onPersonChange}
          onFilterChange={(v) => onStatusFilterChange(v as NoteStatusFilter)}
          onSortChange={(v) => onSortChange(v as NoteSort)}
        />

        <NotesListSection
          error={error}
          hasPage={Boolean(page)}
          isPending={isPending}
          onRetry={refetch}
          listKey={JSON.stringify(filters)}
          notes={items}
          more={more}
          selectedId={selectedNote?.id ?? null}
          grouped={sort !== "title"}
          emptyMessage={emptyNotesMessage(tab, narrowed)}
          onSelect={setSelectedId}
          onAddNote={onAddNote}
        />
      </div>

      <div className="min-w-0 lg:col-span-7 lg:min-h-0">
        <SelectionError error={selectionError} />
        {selectedNote ? (
          <NoteDetailPane
            key={selectedNote.id}
            note={selectedNote}
            onTagsChange={(ids) =>
              tagsMutation.mutate({ note: selectedNote, ids })
            }
            onEdit={() => setEditingNote(selectedNote)}
            onPromote={() => setPromotingNote(selectedNote)}
            onDelete={() => deleteNoteMutation.mutate(selectedNote.id)}
          />
        ) : null}
      </div>

      <NoteDialog
        open={editingNote !== null}
        onClose={() => setEditingNote(null)}
        note={editingNote ?? undefined}
      />
      <FactDialog
        open={promotingNote !== null}
        onClose={() => setPromotingNote(null)}
        note={promotingNote ?? undefined}
        suggestedPersonIds={
          promotingNote
            ? parseTaggedIds(promotingNote.tagged_person_ids)
            : undefined
        }
      />
    </>
  );
}

function ResearchListSection({
  error,
  hasPage,
  isPending,
  onRetry,
  listKey,
  briefs,
  more,
  selectedId,
  grouped,
  narrowed,
  onSelect,
  onAddBrief,
}: {
  error: Error | null;
  hasPage: boolean;
  isPending: boolean;
  onRetry: () => void;
  listKey: string;
  briefs: ResearchBrief[];
  more: MoreItems;
  selectedId: number | null;
  grouped: boolean;
  narrowed: boolean;
  onSelect: (id: number) => void;
  onAddBrief: () => void;
}) {
  if (error && !hasPage) return <LoadError error={error} onRetry={onRetry} />;
  if (isPending) {
    return (
      <div className="py-10 text-center text-sm text-ink-subtle">
        Loading research briefs...
      </div>
    );
  }
  return (
    <ResearchList
      key={listKey}
      briefs={briefs}
      more={more}
      selectedId={selectedId}
      grouped={grouped}
      emptyMessage={
        narrowed ? "No matching research briefs." : "No research briefs yet."
      }
      onSelect={onSelect}
      onAddBrief={onAddBrief}
    />
  );
}

function ResearchTabView({
  query,
  personId,
  statusFilter,
  sort,
  onQueryChange,
  onPersonChange,
  onStatusFilterChange,
  onSortChange,
  onEditBrief,
  onAddBrief,
}: {
  query: string;
  personId: number | null;
  statusFilter: ResearchStatusFilter;
  sort: ResearchSort;
  onQueryChange: (value: string) => void;
  onPersonChange: (id: number | null) => void;
  onStatusFilterChange: (value: ResearchStatusFilter) => void;
  onSortChange: (value: ResearchSort) => void;
  onEditBrief: (brief: ResearchBrief) => void;
  onAddBrief: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const selectedBriefId = parsePositiveInt(params.get("brief"));
  const setSelectedBriefId = (id: number | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (id) next.set("brief", String(id));
        else next.delete("brief");
        return next;
      },
      { replace: true },
    );

  const trimmed = query.trim();
  const filters: ResearchBriefQuery = {
    person_id: personId ?? undefined,
    untagged: statusFilter === "untagged" ? true : undefined,
    sort,
    contains: trimmed,
  };
  const narrowed = Boolean(
    trimmed || personId !== null || statusFilter !== "all",
  );

  const { items, page, isPending, error, refetch, more } = usePagedList({
    queryKey: ["research-briefs", "list", filters],
    fetchPage: (range, signal) =>
      api.listResearchBriefs({ ...filters, ...range }, signal),
    idOf: (brief) => brief.id,
  });

  const selectedBrief =
    items.find((b) => b.id === selectedBriefId) ?? items[0] ?? null;

  const updateBriefTagsMutation = useMutation({
    mutationFn: ({ brief, ids }: { brief: ResearchBrief; ids: number[] }) =>
      api.updateResearchBrief(brief.id, {
        title: brief.title,
        body: brief.body,
        person_ids: ids,
      }),
  });

  const deleteBriefMutation = useMutation({
    mutationFn: (id: number) => api.deleteResearchBrief(id),
    onSuccess: () => setSelectedBriefId(null),
  });

  return (
    <>
      <title>{`${selectedBrief?.title || "Research"} - kin`}</title>
      <div className="min-w-0 lg:col-span-5 lg:flex lg:min-h-0 lg:flex-col">
        <ListToolbar
          query={query}
          placeholder="Search research..."
          searchLabel="Search research briefs"
          personId={personId}
          filterValue={statusFilter}
          filterLabel="Filter research briefs"
          filterOptions={RESEARCH_FILTER_OPTIONS}
          sortValue={sort}
          sortLabel="Sort research briefs"
          sortOptions={RESEARCH_SORT_OPTIONS}
          total={page?.total}
          onQueryChange={onQueryChange}
          onPersonChange={onPersonChange}
          onFilterChange={(v) =>
            onStatusFilterChange(v as ResearchStatusFilter)
          }
          onSortChange={(v) => onSortChange(v as ResearchSort)}
        />

        <ResearchListSection
          error={error}
          hasPage={Boolean(page)}
          isPending={isPending}
          onRetry={refetch}
          listKey={JSON.stringify(filters)}
          briefs={items}
          more={more}
          selectedId={selectedBrief?.id ?? null}
          grouped={sort !== "title"}
          narrowed={narrowed}
          onSelect={setSelectedBriefId}
          onAddBrief={onAddBrief}
        />
      </div>

      <div className="min-w-0 lg:col-span-7 lg:min-h-0">
        {selectedBrief ? (
          <ResearchDetailPane
            key={selectedBrief.id}
            brief={selectedBrief}
            onTagsChange={(ids) =>
              updateBriefTagsMutation.mutate({ brief: selectedBrief, ids })
            }
            onEdit={() => onEditBrief(selectedBrief)}
            onDelete={() => deleteBriefMutation.mutate(selectedBrief.id)}
          />
        ) : null}
      </div>
    </>
  );
}

const VALID_TABS = new Set<NotesTab>(["memory", "source", "research"]);
const VALID_NOTE_FILTERS = new Set<NoteStatusFilter>([
  "all",
  "untagged",
  "uncited",
  "cited",
  "attached",
]);
const VALID_SORTS = new Set<NoteSort>(["newest", "oldest", "title"]);

function parseInboxParams(params: URLSearchParams) {
  const rawTab = params.get("tab") as NotesTab | null;
  const tab: NotesTab = rawTab && VALID_TABS.has(rawTab) ? rawTab : "memory";
  const rawFilter = params.get("filter") as NoteStatusFilter | null;
  const noteFilter: NoteStatusFilter =
    rawFilter &&
    VALID_NOTE_FILTERS.has(rawFilter) &&
    (rawFilter !== "attached" || tab === "source")
      ? rawFilter
      : "all";
  const researchFilter: ResearchStatusFilter =
    rawFilter === "untagged" ? "untagged" : "all";
  const rawSort = params.get("sort") as NoteSort | null;
  const sort: NoteSort =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "newest";
  return {
    tab,
    query: params.get("q") ?? "",
    personId: parsePositiveInt(params.get("person")),
    rawFilter,
    noteFilter,
    researchFilter,
    sort,
  };
}

function carryFilterToTab(
  current: NoteStatusFilter,
  nextTab: NotesTab,
): string | null {
  if (current === "all") return null;
  if (nextTab === "research") return current === "untagged" ? "untagged" : null;
  if (current === "attached" && nextTab !== "source") return null;
  return current;
}

export function InboxPage() {
  const [params, setParams] = useSearchParams();
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [briefDialog, setBriefDialog] = useState<ResearchBrief | "new" | null>(
    null,
  );
  const { tab, query, personId, rawFilter, noteFilter, researchFilter, sort } =
    parseInboxParams(params);
  const isResearch = tab === "research";

  function updateParams(
    changes: Record<string, string | null>,
    replace = true,
  ) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(changes)) {
          if (!v) next.delete(k);
          else next.set(k, v);
        }
        return next;
      },
      { replace },
    );
  }

  function handleTabChange(nextTab: NotesTab) {
    updateParams(
      {
        tab: nextTab === "memory" ? null : nextTab,
        filter: carryFilterToTab(noteFilter, nextTab),
        note: null,
        brief: null,
      },
      false,
    );
  }

  function handlePersonChange(id: number | null) {
    updateParams({
      person: id ? String(id) : null,
      filter: id && rawFilter === "untagged" ? null : rawFilter,
    });
  }

  function handleFilterChange(value: NoteStatusFilter | ResearchStatusFilter) {
    updateParams({
      filter: value === "all" ? null : value,
      person: value === "untagged" ? null : personId ? String(personId) : null,
    });
  }

  return (
    <div className="lg:-mb-16 lg:flex lg:h-[calc(100dvh-57px)] lg:min-h-[32rem] lg:flex-col">
      <div className="shrink-0 border-b border-line bg-page">
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Notes
            </h1>
            <Button
              variant="primary"
              onClick={() =>
                isResearch ? setBriefDialog("new") : setAddNoteOpen(true)
              }
            >
              <FilePlus2 className="h-4 w-4" />
              {isResearch ? "New Brief" : "New Note"}
            </Button>
          </div>

          <div className="-mb-px mt-3 flex items-center gap-3 overflow-x-auto sm:gap-6">
            {TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={tab === item.value}
                onClick={() => handleTabChange(item.value)}
                className={cn(
                  "cursor-pointer whitespace-nowrap border-b-2 py-3 text-sm font-medium transition-colors",
                  tab === item.value
                    ? "border-leaf text-leaf-dark"
                    : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <main className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6 lg:min-h-0 lg:flex-1">
        <div className="grid grid-cols-1 gap-x-12 gap-y-10 lg:h-full lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]">
          {isResearch ? (
            <ResearchTabView
              query={query}
              personId={personId}
              statusFilter={researchFilter}
              sort={sort}
              onQueryChange={(q) => updateParams({ q: q || null })}
              onPersonChange={handlePersonChange}
              onStatusFilterChange={handleFilterChange}
              onSortChange={(s) =>
                updateParams({ sort: s === "newest" ? null : s })
              }
              onEditBrief={setBriefDialog}
              onAddBrief={() => setBriefDialog("new")}
            />
          ) : (
            <NotesTabView
              tab={tab}
              query={query}
              personId={personId}
              statusFilter={noteFilter}
              sort={sort}
              onQueryChange={(q) => updateParams({ q: q || null })}
              onPersonChange={handlePersonChange}
              onStatusFilterChange={handleFilterChange}
              onSortChange={(s) =>
                updateParams({ sort: s === "newest" ? null : s })
              }
              onAddNote={() => setAddNoteOpen(true)}
            />
          )}
        </div>
      </main>

      <NoteDialog
        open={addNoteOpen}
        onClose={() => setAddNoteOpen(false)}
        defaultCategory={tab === "source" ? "source" : "memory"}
        defaultPersonId={personId ?? undefined}
      />
      {briefDialog !== null ? (
        <ResearchBriefDialog
          open
          brief={briefDialog === "new" ? undefined : briefDialog}
          onClose={() => setBriefDialog(null)}
        />
      ) : null}
    </div>
  );
}
