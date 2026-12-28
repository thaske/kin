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
import { type ReactNode, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { formatDate } from "../../shared/dates";
import type { InboxNote, ResearchBrief } from "../../shared/types";
import { api, isNotFound, type NoteQuery } from "../api";
import { FactDialog } from "../components/FactDialog";
import { FormActions } from "../components/FormActions";
import { NoteAttachments } from "../components/NoteAttachments";
import { NoteBody } from "../components/NoteBody";
import { NoteCategoryLabel } from "../components/NoteDetails";
import { NoteDialog } from "../components/NoteDialog";
import { NotePreview } from "../components/NotePreview";
import { PersonPicker } from "../components/PersonSearch";
import { LoadMore } from "../components/ui/LoadMore";
import {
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
import { cn, sourceBeyondTitle } from "../lib/utils";

type NotesTab = "memory" | "source" | "research";

const TABS: { value: NotesTab; label: string }[] = [
  { value: "memory", label: "Memories" },
  { value: "source", label: "Sources" },
  { value: "research", label: "Research" },
];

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

function NoteList({
  notes,
  more,
  selectedId,
  emptyMessage,
  onSelect,
  onAddNote,
}: {
  notes: InboxNote[];
  more: MoreItems;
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
      <LoadMore more={more} />
    </div>
  );
}

function ResearchList({
  briefs,
  more,
  selectedId,
  emptyMessage,
  onSelect,
  onAddBrief,
}: {
  briefs: ResearchBrief[];
  more: MoreItems;
  selectedId: number | null;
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
  return (
    <div className="-mx-2.5 max-h-[72vh] space-y-1 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1 lg:pb-10">
      {briefs.map((brief) => {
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
  const requested = Number(params.get("note"));
  const selectedId =
    Number.isSafeInteger(requested) && requested > 0 ? requested : null;
  const setSelectedId = (id: number | null) =>
    setParams(id ? { note: String(id) } : {}, { replace: true });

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
      emptyMessage={emptyMessage}
      onSelect={onSelect}
      onAddNote={onAddNote}
    />
  );
}

function NotesTabView({
  tab,
  query,
  onQueryChange,
  onAddNote,
}: {
  tab: "memory" | "source";
  query: string;
  onQueryChange: (value: string) => void;
  onAddNote: () => void;
}) {
  const [attachedOnly, setAttachedOnly] = useState(false);
  const [editingNote, setEditingNote] = useState<InboxNote | null>(null);
  const [promotingNote, setPromotingNote] = useState<InboxNote | null>(null);

  const filters: NoteQuery = {
    category: tab,
    has_attachment: tab === "source" && attachedOnly ? true : undefined,
    contains: query.trim(),
  };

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
    narrowed: Boolean(query.trim() || attachedOnly),
  });

  const tagsMutation = useMutation({
    mutationFn: ({ note, ids }: { note: InboxNote; ids: number[] }) =>
      syncNoteTags(note, ids),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (id: number) => api.deleteNote(id),
    onSuccess: () => setSelectedId(null),
  });

  const emptyMessage = emptyNotesMessage(
    tab,
    Boolean(query.trim() || attachedOnly),
  );

  return (
    <>
      <title>{`${selectedNote?.title || "Notes"} - kin`}</title>
      <div className="min-w-0 lg:col-span-5 lg:flex lg:min-h-0 lg:flex-col">
        <div className="mb-3 flex items-center gap-3">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
            <Input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              aria-label="Search notes"
              placeholder="Search notes..."
              className="pl-9"
            />
          </div>
          {tab === "source" ? (
            <Button
              variant="ghost"
              size="icon"
              aria-pressed={attachedOnly}
              title="Only sources with attachments"
              onClick={() => setAttachedOnly(!attachedOnly)}
              className={attachedOnly ? "bg-leaf-wash text-leaf" : ""}
            >
              <Paperclip className="h-4 w-4" />
            </Button>
          ) : null}
        </div>
        <NotesListSection
          error={error}
          hasPage={Boolean(page)}
          isPending={isPending}
          onRetry={refetch}
          listKey={JSON.stringify(filters)}
          notes={items}
          more={more}
          selectedId={selectedNote?.id ?? null}
          emptyMessage={emptyMessage}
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

function ResearchTabView({
  query,
  onQueryChange,
  onEditBrief,
  onAddBrief,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  onEditBrief: (brief: ResearchBrief) => void;
  onAddBrief: () => void;
}) {
  const [selectedBriefId, setSelectedBriefId] = useState<number | null>(null);
  const trimmed = query.trim();

  const { items, page, isPending, error, refetch, more } = usePagedList({
    queryKey: ["research-briefs", "list", trimmed],
    fetchPage: (range, signal) =>
      api.listResearchBriefs({ contains: trimmed, ...range }, signal),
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
        <div className="mb-3 flex items-center gap-3">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
            <Input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              aria-label="Search research briefs"
              placeholder="Search research..."
              className="pl-9"
            />
          </div>
        </div>
        {error && !page ? (
          <LoadError error={error} onRetry={refetch} />
        ) : isPending ? (
          <div className="py-10 text-center text-sm text-ink-subtle">
            Loading research briefs...
          </div>
        ) : (
          <ResearchList
            key={trimmed}
            briefs={items}
            more={more}
            selectedId={selectedBrief?.id ?? null}
            emptyMessage={
              trimmed
                ? "No matching research briefs."
                : "No research briefs yet."
            }
            onSelect={setSelectedBriefId}
            onAddBrief={onAddBrief}
          />
        )}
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

export function InboxPage() {
  const [tab, setTab] = useState<NotesTab>("memory");
  const [query, setQuery] = useState("");
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [briefDialog, setBriefDialog] = useState<ResearchBrief | "new" | null>(
    null,
  );
  const isResearch = tab === "research";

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
                onClick={() => setTab(item.value)}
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
              onQueryChange={setQuery}
              onEditBrief={setBriefDialog}
              onAddBrief={() => setBriefDialog("new")}
            />
          ) : (
            <NotesTabView
              tab={tab}
              query={query}
              onQueryChange={setQuery}
              onAddNote={() => setAddNoteOpen(true)}
            />
          )}
        </div>
      </main>

      <NoteDialog
        open={addNoteOpen}
        onClose={() => setAddNoteOpen(false)}
        defaultCategory={tab === "source" ? "source" : "memory"}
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
