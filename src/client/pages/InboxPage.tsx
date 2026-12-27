import { useMutation, useQuery } from "@tanstack/react-query";
import {
  FilePlus2,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { formatDate } from "../../shared/dates";
import {
  type InboxNote,
  NOTE_CATEGORIES,
  type NoteKind,
  type NoteStatus,
} from "../../shared/types";
import { api } from "../api";
import { FactDialog } from "../components/FactDialog";
import { NoteAttachments } from "../components/NoteAttachments";
import { NoteBody } from "../components/NoteBody";
import { NoteDialog } from "../components/NoteDialog";
import { NOTE_STATUSES } from "../components/noteStatus";
import { PersonPicker } from "../components/PersonSearch";
import {
  Button,
  Input,
  LinkedText,
  LoadError,
  Select,
} from "../components/ui/primitives";
import { toastAction } from "../lib/toast";
import { cn, noteLabel, sourceBeyondTitle } from "../lib/utils";

const STATUS_TABS = [
  { value: "", label: "All" },
  { value: "inbox", label: "Inbox" },
  { value: "researching", label: "Researching" },
  { value: "processed", label: "Processed" },
  { value: "disproved", label: "Disproved" },
];

function parseTaggedIds(note: InboxNote): number[] {
  if (!note.tagged_person_ids) return [];
  return note.tagged_person_ids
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

function NoteDetailPane({
  note,
  onStatusChange,
  onTagsChange,
  onEdit,
  onPromote,
  onDelete,
}: {
  note: InboxNote;
  onStatusChange: (status: NoteStatus) => void;
  onTagsChange: (personIds: number[]) => void;
  onEdit: () => void;
  onPromote: () => void;
  onDelete: () => void;
}) {
  const source = sourceBeyondTitle(note);
  // SQLite stores UTC without saying so.
  const added = new Date(`${note.created_at.replace(" ", "T")}Z`);
  return (
    <article className="lg:flex lg:h-full lg:flex-col">
      <div className="lg:border-b lg:border-line lg:pb-4">
        <div className="flex flex-wrap-reverse items-end justify-between gap-x-6 gap-y-3">
          <h2 className="min-w-0 flex-1 basis-64 text-xl font-bold tracking-tight text-ink [overflow-wrap:anywhere]">
            {note.title || `Note #${note.id}`}
          </h2>
          <div className="flex items-center gap-1">
            <Button variant="primary" size="sm" onClick={onPromote}>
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
              className="hover:bg-red-50 hover:text-red-700"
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
          <span className="font-medium text-ink-soft">
            {noteLabel(note) || "Evidence"}
          </span>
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
        <div className="space-y-2">
          <DetailRow title="Research status">
            <div className="flex flex-wrap gap-1">
              {NOTE_STATUSES.map(
                ({ value, icon: Icon, iconClass, selectedClass }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={note.status === value}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1.5 text-xs font-medium capitalize transition-colors focus-visible:outline-2 focus-visible:outline-leaf sm:gap-1.5 sm:px-3 sm:text-sm",
                      note.status === value
                        ? selectedClass
                        : "text-ink-muted hover:text-ink",
                    )}
                    onClick={() => onStatusChange(value)}
                  >
                    <Icon className={cn("h-3.5 w-3.5 shrink-0", iconClass)} />
                    {value}
                  </button>
                ),
              )}
            </div>
          </DetailRow>
          <DetailRow title="Tagged people">
            <PersonPicker
              value={parseTaggedIds(note)}
              onChange={onTagsChange}
              multiple
            />
          </DetailRow>
        </div>

        <div className="text-[15px] leading-relaxed text-ink">
          <NoteBody text={note.body} />
        </div>
        <NoteAttachments note={note} editable />
      </div>
    </article>
  );
}

function NoteList({
  notes,
  selectedId,
  emptyMessage,
  onSelect,
  onAddNote,
}: {
  notes: InboxNote[];
  selectedId: number | null;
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
  return (
    <div className="-mx-2.5 max-h-[72vh] space-y-1 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1 lg:pb-10">
      {notes.map((note) => {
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
              {note.body.replace(
                /\[([^\]]+)\]\((?:\/people\/[\p{L}\p{M}\p{N}-]+|\/inbox\?note=\d+)\)/gu,
                "$1",
              )}
            </p>
            <div className="mt-1 flex items-center gap-3 text-xs text-ink-subtle">
              <span className="min-w-0 truncate">
                {note.tagged_people || "Untagged"}
              </span>
              {note.attachments.length ? (
                <Paperclip className="h-3 w-3 shrink-0" />
              ) : null}
              {/* Most notes are processed evidence, so only say otherwise. */}
              <span className="ml-auto flex shrink-0 gap-3">
                {noteLabel(note) ? <span>{noteLabel(note)}</span> : null}
                {note.status !== "processed" ? (
                  <span className="font-medium text-leaf">{note.status}</span>
                ) : null}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function MissingNote({ id }: { id: number }) {
  const destination = useQuery({
    queryKey: ["note-destination", id],
    queryFn: () => api.noteDestination(id),
  });
  if (destination.isPending) return null;
  if (destination.data?.path)
    return <Navigate replace to={destination.data.path} />;
  return (
    <p className="text-sm text-ink-soft">
      {destination.isError
        ? "Could not open this note."
        : "This note no longer exists."}
    </p>
  );
}

function useNoteSelection(
  allNotes: InboxNote[] | undefined,
  notes: InboxNote[],
) {
  const [params, setParams] = useSearchParams();
  const requested = Number(params.get("note"));
  const selectedId =
    Number.isSafeInteger(requested) && requested > 0 ? requested : null;
  const setSelectedId = (id: number | null) =>
    setParams(id ? { note: String(id) } : {}, { replace: true });
  const missing =
    selectedId && allNotes && !allNotes.some((n) => n.id === selectedId)
      ? selectedId
      : null;
  const selectedNote = missing
    ? null
    : (notes.find((n) => n.id === selectedId) ?? notes[0] ?? null);
  return { missing, selectedNote, setSelectedId };
}

export function InboxPage() {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [attachedOnly, setAttachedOnly] = useState(false);
  const [kindFilter, setKindFilter] = useState<string>("");
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<InboxNote | null>(null);
  const [promotingNote, setPromotingNote] = useState<InboxNote | null>(null);

  const {
    data: allNotes,
    isPending,
    error,
    refetch,
  } = useQuery({ queryKey: ["notes"], queryFn: api.listNotes });

  const notes = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return (allNotes ?? []).filter((note) => {
      if (
        (statusFilter && note.status !== statusFilter) ||
        (kindFilter && note.kind !== kindFilter) ||
        (categoryFilter && note.category !== categoryFilter)
      )
        return false;
      if (attachedOnly && !note.attachments.length) return false;
      const text = [
        note.category,
        note.title,
        note.body,
        note.source,
        note.tagged_people,
        ...note.attachments.map((file) => file.original_name),
      ]
        .join(" ")
        .toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [allNotes, statusFilter, kindFilter, categoryFilter, attachedOnly, query]);

  const { missing, selectedNote, setSelectedId } = useNoteSelection(
    allNotes,
    notes,
  );

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: NoteStatus }) =>
      api.updateNote(id, { status }),
  });

  const tagsMutation = useMutation({
    mutationFn: async ({ note, ids }: { note: InboxNote; ids: number[] }) => {
      const current = parseTaggedIds(note);
      for (const id of ids)
        if (!current.includes(id)) await api.tagNotePerson(note.id, id);
      for (const id of current)
        if (!ids.includes(id)) await api.untagNotePerson(note.id, id);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteNote(id),
    onSuccess: () => setSelectedId(null),
  });

  const offerProcessed = (note: InboxNote) => {
    if (note.status === "processed") return;
    toastAction("Fact added", "Mark note processed", () =>
      statusMutation.mutate({ id: note.id, status: "processed" }),
    );
  };

  return (
    // On desktop the page fills the window below the 57px nav bar, cancelling the
    // layout's bottom padding, so the list and the note each scroll on their own.
    <div className="lg:-mb-16 lg:flex lg:h-[calc(100dvh-57px)] lg:min-h-[32rem] lg:flex-col">
      <div className="shrink-0 border-b border-line bg-page">
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Inbox
            </h1>
            <Button variant="primary" onClick={() => setAddNoteOpen(true)}>
              <FilePlus2 className="h-4 w-4" />
              New Note
            </Button>
          </div>

          <div className="-mb-px mt-3 flex items-center gap-3 overflow-x-auto sm:gap-6">
            {STATUS_TABS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={statusFilter === item.value}
                onClick={() => setStatusFilter(item.value)}
                className={cn(
                  "cursor-pointer whitespace-nowrap border-b-2 py-3 text-sm font-medium transition-colors",
                  statusFilter === item.value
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
          <div className="min-w-0 lg:col-span-5 lg:flex lg:min-h-0 lg:flex-col">
            <div className="mb-3 flex items-center gap-3">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search notes"
                  placeholder="Search notes..."
                  className="pl-9"
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-pressed={attachedOnly}
                title="Only notes with attachments"
                onClick={() => setAttachedOnly(!attachedOnly)}
                className={attachedOnly ? "bg-leaf-wash text-leaf" : ""}
              >
                <Paperclip className="h-4 w-4" />
              </Button>
            </div>
            <div className="mb-3 flex items-center gap-2">
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                className="w-auto border-transparent bg-transparent text-ink-muted hover:text-ink"
              >
                <option value="">All categories</option>
                {NOTE_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {value[0].toUpperCase() + value.slice(1)}
                  </option>
                ))}
              </Select>
              <Select
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value as NoteKind | "")}
                aria-label="Filter by kind"
                className="w-auto shrink-0 border-transparent bg-transparent text-ink-muted hover:text-ink"
              >
                <option value="">All kinds</option>
                <option value="evidence">Evidence</option>
                <option value="lead">Lead</option>
                <option value="hearsay">Hearsay</option>
              </Select>
            </div>
            {error && !allNotes ? (
              <LoadError error={error} onRetry={refetch} />
            ) : isPending ? (
              <div className="py-10 text-center text-sm text-ink-subtle">
                Loading notes...
              </div>
            ) : (
              <NoteList
                notes={notes}
                selectedId={selectedNote?.id ?? null}
                emptyMessage={
                  allNotes?.length ? "No matching notes." : "No notes yet."
                }
                onSelect={setSelectedId}
                onAddNote={() => setAddNoteOpen(true)}
              />
            )}
          </div>

          <div className="min-w-0 lg:col-span-7 lg:min-h-0">
            {missing ? <MissingNote id={missing} /> : null}
            {selectedNote ? (
              <NoteDetailPane
                key={selectedNote.id}
                note={selectedNote}
                onStatusChange={(status) =>
                  statusMutation.mutate({ id: selectedNote.id, status })
                }
                onTagsChange={(ids) =>
                  tagsMutation.mutate({ note: selectedNote, ids })
                }
                onEdit={() => setEditingNote(selectedNote)}
                onPromote={() => setPromotingNote(selectedNote)}
                onDelete={() => deleteMutation.mutate(selectedNote.id)}
              />
            ) : null}
          </div>
        </div>
      </main>

      <NoteDialog open={addNoteOpen} onClose={() => setAddNoteOpen(false)} />
      <NoteDialog
        open={editingNote !== null}
        onClose={() => setEditingNote(null)}
        note={editingNote ?? undefined}
      />
      <FactDialog
        open={promotingNote !== null}
        onClose={() => setPromotingNote(null)}
        noteId={promotingNote?.id}
        suggestedPersonIds={
          promotingNote ? parseTaggedIds(promotingNote) : undefined
        }
        onAdded={() => promotingNote && offerProcessed(promotingNote)}
      />
    </div>
  );
}
