import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ExternalLink,
  FilePlus2,
  Inbox as InboxIcon,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import type { InboxNote, NoteKind, NoteStatus } from "../../shared/types";
import { api } from "../api";
import { FactDialog } from "../components/FactDialog";
import { NoteDialog } from "../components/NoteDialog";
import { PersonPicker } from "../components/PersonSearch";
import {
  Badge,
  Button,
  Input,
  LinkedText,
  LoadError,
  Select,
  toneForValue,
} from "../components/ui/primitives";
import { toastAction } from "../lib/toast";
import { cn, isImageFile } from "../lib/utils";

const STATUSES: NoteStatus[] = [
  "inbox",
  "researching",
  "processed",
  "disproved",
];

function parseTaggedIds(note: InboxNote): number[] {
  if (!note.tagged_person_ids) return [];
  return note.tagged_person_ids
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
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
  return (
    <div className="rounded-2xl border border-line bg-white p-6 shadow-2xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line-soft pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone={toneForValue(note.kind)}>{note.kind}</Badge>
            <Badge tone={toneForValue(note.status)}>{note.status}</Badge>
            <span className="text-xs text-ink-subtle">{note.created_at}</span>
          </div>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-ink [overflow-wrap:anywhere]">
            {note.title || `Note #${note.id}`}
          </h2>
          {note.source ? (
            <p className="mt-1 text-xs font-medium text-ink-subtle [overflow-wrap:anywhere]">
              Source: <LinkedText text={note.source} />
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <Button variant="primary" size="sm" onClick={onPromote}>
            <Sparkles className="h-3.5 w-3.5" />
            Promote to Fact
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={onEdit}
            title="Edit note"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="danger"
            size="icon"
            onClick={() => {
              if (window.confirm("Delete this note?")) onDelete();
            }}
            title="Delete note"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="rounded-xl bg-panel border border-line-soft p-4 text-sm leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">
        <LinkedText text={note.body} />
      </div>

      {note.file_path ? (
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-ink-subtle mb-2">
            Attachment
          </div>
          {isImageFile(note.file_path) ? (
            <a
              href={`/uploads/${note.file_path}`}
              target="_blank"
              rel="noreferrer"
              className="block overflow-hidden rounded-xl border border-line"
            >
              <img
                src={`/uploads/${note.file_path}`}
                alt={note.title ?? "Attachment"}
                className="max-h-72 w-full object-contain bg-panel"
              />
            </a>
          ) : (
            <a
              href={`/uploads/${note.file_path}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-line-strong bg-panel px-3 py-2 text-xs font-medium text-leaf hover:bg-leaf-wash"
            >
              <Paperclip className="h-3.5 w-3.5" />
              Open {note.file_path}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      ) : null}

      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-ink-subtle mb-2">
          Research Status
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUSES.map((st) => (
            <Button
              key={st}
              variant={note.status === st ? "primary" : "outline"}
              size="sm"
              onClick={() => onStatusChange(st)}
            >
              {st}
            </Button>
          ))}
        </div>
      </div>

      <div className="pt-3 border-t border-line-soft">
        <div className="text-xs font-semibold uppercase tracking-wider text-ink-subtle mb-2">
          Tagged People
        </div>
        <PersonPicker
          value={parseTaggedIds(note)}
          onChange={onTagsChange}
          multiple
        />
      </div>
    </div>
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
      <div className="p-10 text-center">
        <InboxIcon className="mx-auto h-7 w-7 text-line-bold" />
        <p className="mt-2 text-sm text-ink-muted">{emptyMessage}</p>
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
    <div className="p-1.5 space-y-1 max-h-[72vh] overflow-y-auto">
      {notes.map((note) => {
        const active = note.id === selectedId;
        return (
          <button
            key={note.id}
            type="button"
            onClick={() => onSelect(note.id)}
            className={cn(
              "w-full rounded-xl text-left p-3.5 transition-colors cursor-pointer",
              active
                ? "bg-leaf-wash ring-1 ring-inset ring-leaf-line"
                : "hover:bg-panel",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink line-clamp-1">
                {note.title || `Note #${note.id}`}
              </h3>
              <div className="flex items-center gap-1 shrink-0">
                <Badge tone={toneForValue(note.kind)}>{note.kind}</Badge>
                <Badge tone={toneForValue(note.status)}>{note.status}</Badge>
              </div>
            </div>
            <p className="mt-1.5 text-xs text-ink-muted line-clamp-2 [overflow-wrap:anywhere]">
              {note.body}
            </p>
            <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-subtle">
              <span className="truncate">
                {note.tagged_people || "Untagged"}
              </span>
              {note.file_path ? (
                <Paperclip className="h-3 w-3 shrink-0 text-leaf" />
              ) : null}
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function InboxPage() {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [kindFilter, setKindFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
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
      if (statusFilter && note.status !== statusFilter) return false;
      if (kindFilter && note.kind !== kindFilter) return false;
      const text =
        `${note.title ?? ""} ${note.body} ${note.source ?? ""} ${note.tagged_people ?? ""}`.toLowerCase();
      return words.every((word) => text.includes(word));
    });
  }, [allNotes, statusFilter, kindFilter, query]);

  const selectedNote =
    notes.find((n) => n.id === selectedId) ?? notes[0] ?? null;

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
    <>
      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-7">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight text-ink">Inbox</h1>

          <Button variant="primary" onClick={() => setAddNoteOpen(true)}>
            <FilePlus2 className="h-4 w-4" />
            New Note
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-line bg-white p-1">
            {[
              { value: "", label: "All" },
              { value: "inbox", label: "Inbox" },
              { value: "researching", label: "Researching" },
              { value: "processed", label: "Processed" },
              { value: "disproved", label: "Disproved" },
            ].map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setStatusFilter(item.value)}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  statusFilter === item.value
                    ? "bg-leaf text-white"
                    : "text-ink-muted hover:bg-hover",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <Select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as NoteKind | "")}
              className="w-36"
            >
              <option value="">All kinds</option>
              <option value="evidence">Evidence</option>
              <option value="lead">Lead</option>
              <option value="hearsay">Hearsay</option>
            </Select>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search notes..."
                className="pl-9"
              />
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 min-w-0 rounded-2xl border border-line bg-white shadow-2xs overflow-hidden">
            {error && !allNotes ? (
              <LoadError error={error} onRetry={refetch} />
            ) : isPending ? (
              <div className="p-8 text-center text-sm text-ink-subtle">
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

          <div className="lg:col-span-7 min-w-0">
            {selectedNote ? (
              <NoteDetailPane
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
            ) : (
              <div className="rounded-2xl border border-line bg-white p-12 text-center text-sm text-ink-subtle">
                Select a note.
              </div>
            )}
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
    </>
  );
}
