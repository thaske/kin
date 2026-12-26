import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ExternalLink,
  FilePlus2,
  Inbox as InboxIcon,
  Paperclip,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  api,
  type InboxNote,
  type NoteKind,
  type NoteStatus,
  type PersonSummary,
} from "../api";
import { AddFactDialog } from "../components/AddFactDialog";
import { AddNoteDialog } from "../components/AddNoteDialog";
import { CommandSearch } from "../components/CommandSearch";
import { TopNavBar } from "../components/NavigationChrome";
import {
  Badge,
  Button,
  Input,
  LinkedText,
  Select,
  toneForValue,
} from "../components/ui/primitives";
import { cn, fullName, isImageFile } from "../lib/utils";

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
  people,
  onStatusChange,
  onTagPerson,
  onUntagPerson,
  onPromote,
  onDelete,
}: {
  note: InboxNote;
  people: PersonSummary[];
  onStatusChange: (status: NoteStatus) => void;
  onTagPerson: (personId: number) => void;
  onUntagPerson: (personId: number) => void;
  onPromote: () => void;
  onDelete: () => void;
}) {
  const taggedIds = parseTaggedIds(note);
  const taggedPeople = people.filter((p) => taggedIds.includes(p.id));
  const untaggedPeople = people.filter((p) => !taggedIds.includes(p.id));

  return (
    <div className="rounded-2xl border border-[#E5E0D5] bg-white p-6 shadow-2xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE4] pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge tone={toneForValue(note.kind)}>{note.kind}</Badge>
            <Badge tone={toneForValue(note.status)}>{note.status}</Badge>
            <span className="text-xs text-[#78716C]">{note.created_at}</span>
          </div>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-[#1C1917] [overflow-wrap:anywhere]">
            {note.title || `Note #${note.id}`}
          </h2>
          {note.source ? (
            <p className="mt-1 text-xs font-medium text-[#78716C] [overflow-wrap:anywhere]">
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

      <div className="rounded-xl bg-[#FAF9F6] border border-[#EFECE4] p-4 text-sm leading-relaxed text-[#292524] whitespace-pre-wrap [overflow-wrap:anywhere]">
        <LinkedText text={note.body} />
      </div>

      {note.file_path ? (
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-[#78716C] mb-2">
            Attachment
          </div>
          {isImageFile(note.file_path) ? (
            <a
              href={`/uploads/${note.file_path}`}
              target="_blank"
              rel="noreferrer"
              className="block overflow-hidden rounded-xl border border-[#E5E0D5]"
            >
              <img
                src={`/uploads/${note.file_path}`}
                alt={note.title ?? "Attachment"}
                className="max-h-72 w-full object-contain bg-[#FAF9F6]"
              />
            </a>
          ) : (
            <a
              href={`/uploads/${note.file_path}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-[#DDD7CB] bg-[#FAF9F6] px-3 py-2 text-xs font-medium text-[#2D6A4F] hover:bg-[#E6F4EC]"
            >
              <Paperclip className="h-3.5 w-3.5" />
              Open {note.file_path}
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      ) : null}

      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-[#78716C] mb-2">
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

      <div className="pt-3 border-t border-[#EFECE4]">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#78716C] mb-2">
          Tagged People
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {taggedPeople.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B7DEC8] bg-[#E6F4EC] px-2.5 py-1 text-xs font-medium text-[#1B4332]"
            >
              <Link to={`/people/${p.id}`} className="hover:underline">
                {fullName(p)}
              </Link>
              <button
                type="button"
                onClick={() => onUntagPerson(p.id)}
                className="hover:text-red-700 cursor-pointer"
                title="Untag person"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          {untaggedPeople.length > 0 ? (
            <Select
              value=""
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val) onTagPerson(val);
              }}
              className="h-7 py-0 text-xs w-40"
            >
              <option value="">+ Tag person...</option>
              {untaggedPeople.map((p) => (
                <option key={p.id} value={p.id}>
                  {fullName(p)}
                </option>
              ))}
            </Select>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function InboxPage() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [kindFilter, setKindFilter] = useState<string>("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [promoteNoteId, setPromoteNoteId] = useState<number | null>(null);

  const { data: notes = [], isLoading } = useQuery({
    queryKey: ["notes", statusFilter, kindFilter, query],
    queryFn: () =>
      api.listNotes({
        status: statusFilter || undefined,
        kind: kindFilter || undefined,
        q: query.trim() || undefined,
      }),
  });

  const { data: people = [] } = useQuery({
    queryKey: ["people"],
    queryFn: () => api.listPeople(),
  });

  const selectedNote =
    notes.find((n) => n.id === selectedId) ?? notes[0] ?? null;

  const invalidateNotes = () => {
    qc.invalidateQueries({ queryKey: ["notes"] });
    qc.invalidateQueries({ queryKey: ["people"] });
    qc.invalidateQueries({ queryKey: ["tree"] });
  };

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: NoteStatus }) =>
      api.updateNoteStatus(id, status),
    onSuccess: invalidateNotes,
  });

  const tagMutation = useMutation({
    mutationFn: ({ noteId, personId }: { noteId: number; personId: number }) =>
      api.tagNotePerson(noteId, personId),
    onSuccess: invalidateNotes,
  });

  const untagMutation = useMutation({
    mutationFn: ({ noteId, personId }: { noteId: number; personId: number }) =>
      api.untagNotePerson(noteId, personId),
    onSuccess: invalidateNotes,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => api.deleteNote(id),
    onSuccess: () => {
      setSelectedId(null);
      invalidateNotes();
    },
  });

  return (
    <div className="min-h-screen bg-[#F7F5F0] pb-12">
      <TopNavBar onOpenSearch={() => setSearchOpen(true)} />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-7">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
            Inbox
          </h1>

          <Button variant="primary" onClick={() => setAddNoteOpen(true)}>
            <FilePlus2 className="h-4 w-4" />
            New Note
          </Button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#E5E0D5] bg-white p-1">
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
                    ? "bg-[#2D6A4F] text-white"
                    : "text-[#57534E] hover:bg-[#F2EFE9]",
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
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A8A29E]" />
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
          <div className="lg:col-span-5 min-w-0 rounded-2xl border border-[#E5E0D5] bg-white shadow-2xs overflow-hidden">
            {isLoading ? (
              <div className="p-8 text-center text-sm text-[#78716C]">
                Loading notes...
              </div>
            ) : notes.length === 0 ? (
              <div className="p-10 text-center">
                <InboxIcon className="mx-auto h-7 w-7 text-[#C7C0B2]" />
                <p className="mt-2 text-sm text-[#57534E]">
                  {statusFilter || kindFilter || query.trim()
                    ? "No matching notes."
                    : "No notes yet."}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setAddNoteOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Capture Note
                </Button>
              </div>
            ) : (
              <div className="p-1.5 space-y-1 max-h-[72vh] overflow-y-auto">
                {notes.map((note) => {
                  const active = selectedNote?.id === note.id;
                  return (
                    <button
                      key={note.id}
                      type="button"
                      onClick={() => setSelectedId(note.id)}
                      className={cn(
                        "w-full rounded-xl text-left p-3.5 transition-colors cursor-pointer",
                        active
                          ? "bg-[#EBF5EF] ring-1 ring-inset ring-[#B7DEC8]"
                          : "hover:bg-[#FAF9F6]",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#1C1917] line-clamp-1">
                          {note.title || `Note #${note.id}`}
                        </h3>
                        <div className="flex items-center gap-1 shrink-0">
                          <Badge tone={toneForValue(note.kind)}>
                            {note.kind}
                          </Badge>
                          <Badge tone={toneForValue(note.status)}>
                            {note.status}
                          </Badge>
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs text-[#57534E] line-clamp-2 [overflow-wrap:anywhere]">
                        {note.body}
                      </p>
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-[#78716C]">
                        <span className="truncate">
                          {note.tagged_people || "Untagged"}
                        </span>
                        {note.file_path ? (
                          <Paperclip className="h-3 w-3 shrink-0 text-[#2D6A4F]" />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 min-w-0">
            {selectedNote ? (
              <NoteDetailPane
                note={selectedNote}
                people={people}
                onStatusChange={(status) =>
                  statusMutation.mutate({ id: selectedNote.id, status })
                }
                onTagPerson={(personId) =>
                  tagMutation.mutate({ noteId: selectedNote.id, personId })
                }
                onUntagPerson={(personId) =>
                  untagMutation.mutate({ noteId: selectedNote.id, personId })
                }
                onPromote={() => setPromoteNoteId(selectedNote.id)}
                onDelete={() => deleteMutation.mutate(selectedNote.id)}
              />
            ) : (
              <div className="rounded-2xl border border-[#E5E0D5] bg-white p-12 text-center text-sm text-[#78716C]">
                Select a note.
              </div>
            )}
          </div>
        </div>
      </main>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <AddNoteDialog open={addNoteOpen} onClose={() => setAddNoteOpen(false)} />
      <AddFactDialog
        open={promoteNoteId !== null}
        onClose={() => setPromoteNoteId(null)}
        defaultNoteId={promoteNoteId ?? undefined}
      />
    </div>
  );
}
