import { useMutation } from "@tanstack/react-query";
import {
  ArrowDown,
  Bot,
  Paperclip,
  Pencil,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { formatDate } from "../../../shared/dates";
import type { InboxNote, Note, NoteSort } from "../../../shared/types";
import { api, type NoteQuery } from "../../api";
import { useEvidence } from "../../components/Evidence";
import { FactDialog } from "../../components/FactDialog";
import { NoteAttachments } from "../../components/NoteAttachments";
import { NoteBody } from "../../components/NoteBody";
import { SourceText } from "../../components/NoteDetails";
import { NoteDialog } from "../../components/NoteDialog";
import { NotePreview } from "../../components/NotePreview";
import { OriginalMessages } from "../../components/OriginalMessages";
import { PersonPicker } from "../../components/PersonSearch";
import { LoadMore } from "../../components/ui/LoadMore";
import { Button } from "../../components/ui/primitives";
import { type MoreItems, usePagedList } from "../../lib/lazyList";
import {
  formatShortTimestamp,
  groupByBucket,
  timeBucket,
} from "../../lib/timeBuckets";
import { cn, sourceBeyondTitle } from "../../lib/utils";
import {
  DetailFallback,
  type DrilldownTransition,
  FrontMatterRow,
  formatListCount,
  InboxSplitLayout,
  ListState,
  ListToolbar,
  localDay,
  MobileDetailHeader,
  parseTaggedIds,
  TimeGroupHeader,
  useSelection,
} from "./shared";

export type NoteStatusFilter =
  "all" | "agent" | "untagged" | "uncited" | "cited" | "attached";

const NOTE_SORT_OPTIONS = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "title", label: "Title A–Z" },
];

function noteFilterOptions(tab: "memory" | "source") {
  const base = [
    { value: "all", label: "All" },
    { value: "agent", label: "Added by agent" },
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
    created_by: statusFilter === "agent" ? "agent" : undefined,
    sort,
    contains: query.trim(),
  };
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

type DetailTab = "note" | "citation";

const DETAIL_TABS: { value: DetailTab; label: string }[] = [
  { value: "note", label: "Overview" },
  { value: "citation", label: "Source" },
];

function NoteAttachmentsSection({ note }: { note: InboxNote }) {
  if (!note.attachments.length) return null;
  return (
    <section
      aria-label="Attachments"
      className="mt-9 border-t border-line-soft pt-7"
    >
      <h3 className="mb-3 flex items-center gap-1.5 text-xs font-semibold text-ink-subtle">
        <Paperclip className="h-3.5 w-3.5 shrink-0 text-ink-faint" />
        <span>Attachments</span>
      </h3>
      <NoteAttachments note={note} editable className="mt-0" />
    </section>
  );
}

function NoteCitationPanel({
  citation,
  source,
}: {
  citation: ReactNode;
  source: string | null;
}) {
  return (
    <section aria-label="Source">
      {citation ? (
        citation
      ) : source ? (
        <p className="text-[13px] leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
          <SourceText source={source} pills />
        </p>
      ) : null}
    </section>
  );
}

function NoteDetailPane({
  note,
  backLabel,
  onBack,
  onTagsChange,
  onEdit,
  onPromote,
  onDelete,
  deleting,
}: {
  note: InboxNote;
  backLabel: string;
  onBack: () => void;
  onTagsChange: (personIds: number[]) => void;
  onEdit: () => void;
  onPromote: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const [detailTab, setDetailTab] = useState<DetailTab>("note");
  const source = sourceBeyondTitle(note);
  const added = new Date(`${note.created_at.replace(" ", "T")}Z`);
  const { historyButton, historyPane, citation } = useEvidence(
    "note",
    note,
    source,
  );
  if (historyPane) return historyPane;

  const hasCitation = Boolean(citation || source);
  const activeTab: DetailTab = hasCitation ? detailTab : "note";
  const messageCount = note.original_messages?.length;

  const actions = (
    <>
      {activeTab === "note" && messageCount ? (
        <a
          href="#original-messages"
          className="mr-1 inline-flex shrink-0 items-center gap-1 py-2 text-xs font-medium text-leaf hover:underline"
        >
          {formatListCount(messageCount, "message", "messages")}
          <ArrowDown className="size-3" />
        </a>
      ) : null}
      {historyButton}
      <Button
        variant="ghost"
        size="icon"
        onClick={onEdit}
        disabled={deleting}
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
        disabled={deleting}
        title="Delete note"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </>
  );

  return (
    <article className="lg:flex lg:h-full lg:flex-col">
      <MobileDetailHeader
        backLabel={backLabel}
        onBack={onBack}
        actions={actions}
      />

      <div className="pb-8 lg:-mx-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-4 lg:pb-12">
        <header
          className={cn("border-b border-line-soft", !hasCitation && "pb-5")}
        >
          <div className="flex items-start justify-between gap-4">
            <h2 className="min-w-0 flex-1 text-[22px] font-bold leading-snug tracking-tight text-ink [overflow-wrap:anywhere]">
              {note.title || `Note #${note.id}`}
            </h2>
            <div className="-mt-0.5 hidden shrink-0 items-center gap-0.5 lg:flex">
              {actions}
            </div>
          </div>

          <dl className="mt-4 space-y-1.5">
            <FrontMatterRow label="People" align="chips">
              <PersonPicker
                value={parseTaggedIds(note.tagged_person_ids)}
                onChange={onTagsChange}
                multiple
                linkToProfile
                popover
              />
            </FrontMatterRow>
            <FrontMatterRow label="Added">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-ink-soft">
                <time
                  dateTime={added.toISOString()}
                  title={added.toLocaleString()}
                >
                  {formatDate(localDay(added))}
                </time>
                {note.created_by === "agent" ? (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] text-ink-faint"
                    title="Added by agent"
                  >
                    <Bot className="h-3 w-3 shrink-0" />
                    <span>by agent</span>
                  </span>
                ) : null}
              </div>
            </FrontMatterRow>
            <FrontMatterRow label="Facts" align="chips">
              <Button
                variant="ghost"
                size="sm"
                className="-ml-3 rounded-full"
                onClick={onPromote}
                disabled={deleting}
                title="Add a fact backed by this note"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add fact</span>
              </Button>
            </FrontMatterRow>
          </dl>

          {hasCitation ? (
            <div className="-mb-px mt-3 flex items-center gap-5">
              {DETAIL_TABS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={activeTab === item.value}
                  onClick={() => setDetailTab(item.value)}
                  className={cn(
                    "cursor-pointer whitespace-nowrap border-b-2 py-2.5 text-[13px] font-medium transition-colors",
                    activeTab === item.value
                      ? "border-leaf text-leaf-dark"
                      : "border-transparent text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          ) : null}
        </header>

        {activeTab === "note" ? (
          <>
            <div className="mt-6 text-[15px] leading-relaxed text-ink">
              <NoteBody text={note.body} />
            </div>
            <OriginalMessages
              id="original-messages"
              messages={note.original_messages}
            />
            <NoteAttachmentsSection note={note} />
          </>
        ) : (
          <div className="mt-6">
            <NoteCitationPanel citation={citation} source={source} />
          </div>
        )}
      </div>
    </article>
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
    <div className="-mx-2.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-10">
      {groups.map((group) => (
        <section
          key={`${group.label}-${group.items[0]?.id ?? "empty"}`}
          className="mt-5 first:mt-0"
        >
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
                    active
                      ? "max-lg:hover:bg-hover lg:bg-leaf-wash"
                      : "hover:bg-hover",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="min-w-0 flex-1 text-sm font-medium text-ink line-clamp-2 [overflow-wrap:anywhere]">
                      {note.title || `Note #${note.id}`}
                    </h3>
                    <time
                      dateTime={note.created_at}
                      className="shrink-0 text-[11px] tabular-nums text-ink-faint"
                    >
                      {formatShortTimestamp(note.created_at, now)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted line-clamp-2 [overflow-wrap:anywhere]">
                    <NotePreview text={note.body} />
                  </p>
                  <div className="mt-2 flex items-center gap-3 text-xs">
                    {note.tagged_people ? (
                      <span className="flex min-w-0 items-center gap-1.5 font-medium text-ink-soft">
                        <Users className="h-3 w-3 shrink-0 text-ink-subtle" />
                        <span className="truncate">{note.tagged_people}</span>
                      </span>
                    ) : (
                      <span className="text-ink-faint">Untagged</span>
                    )}
                    {note.attachments.length ? (
                      <Paperclip className="h-3 w-3 shrink-0 text-ink-subtle" />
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

export function NotesTabView({
  tab,
  query,
  personId,
  statusFilter,
  sort,
  transition,
  onBeforeSelect,
  onQueryChange,
  onPersonChange,
  onStatusFilterChange,
  onSortChange,
  onAddNote,
  onNoteSaved,
}: {
  tab: "memory" | "source";
  query: string;
  personId: number | null;
  statusFilter: NoteStatusFilter;
  sort: NoteSort;
  transition: DrilldownTransition;
  onBeforeSelect: () => void;
  onQueryChange: (value: string) => void;
  onPersonChange: (id: number | null) => void;
  onStatusFilterChange: (value: NoteStatusFilter) => void;
  onSortChange: (value: NoteSort) => void;
  onAddNote: () => void;
  onNoteSaved: (note: Note) => void;
}) {
  const [editingNote, setEditingNote] = useState<InboxNote | null>(null);
  const [promotingNote, setPromotingNote] = useState<InboxNote | null>(null);

  const filters = buildNoteQuery(tab, personId, statusFilter, sort, query);
  const narrowed = Boolean(
    query.trim() || personId !== null || statusFilter !== "all",
  );

  const { items, page, isPending, isPlaceholderData, error, refetch, more } =
    usePagedList({
      queryKey: ["notes", "list", filters],
      fetchPage: (range, signal) =>
        api.listNotes({ ...filters, ...range }, signal),
      idOf: (note) => note.id,
    });

  const {
    selectedId,
    error: selectionError,
    loading: loadingSelected,
    selected: selectedNote,
    select,
    clear,
  } = useSelection({
    paramName: "note",
    listKey: JSON.stringify(filters),
    items,
    loaded: page !== undefined && !isPlaceholderData,
    fetchOne: api.getNote,
    onBeforeSelect,
  });

  const detailOpen = selectedId !== null;
  const backLabel = tab === "source" ? "Sources" : "Memories";

  const tagsMutation = useMutation({
    mutationFn: ({ note, ids }: { note: InboxNote; ids: number[] }) =>
      syncNoteTags(note, ids),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (id: number) => api.deleteNote(id),
    onSuccess: (_, id) => {
      // Another note may have been opened in the meantime.
      if (selectedId === id) clear(true);
    },
  });

  return (
    <>
      <title>{`${selectedNote?.title || "Archive"} - kin`}</title>
      <InboxSplitLayout
        detailOpen={detailOpen}
        transition={transition}
        list={
          <>
            <ListToolbar
              query={query}
              placeholder={
                tab === "memory" ? "Search memories…" : "Search sources…"
              }
              searchLabel="Search notes"
              personId={personId}
              filterValue={statusFilter}
              filterLabel="Filter notes"
              filterOptions={noteFilterOptions(tab)}
              sortValue={sort}
              sortLabel="Sort notes"
              sortOptions={NOTE_SORT_OPTIONS}
              countLabel={formatListCount(
                page?.total,
                tab === "memory" ? "memory" : "source",
                tab === "memory" ? "memories" : "sources",
              )}
              onQueryChange={onQueryChange}
              onPersonChange={onPersonChange}
              onFilterChange={(v) =>
                onStatusFilterChange(v as NoteStatusFilter)
              }
              onSortChange={(v) => onSortChange(v as NoteSort)}
            />

            <ListState
              error={error}
              hasPage={Boolean(page)}
              isPending={isPending}
              loadingText="Loading notes..."
              onRetry={refetch}
            >
              <NoteList
                key={JSON.stringify(filters)}
                notes={items}
                more={more}
                selectedId={selectedNote?.id ?? null}
                grouped={sort !== "title" && !isPlaceholderData}
                emptyMessage={emptyNotesMessage(tab, narrowed)}
                onSelect={select}
                onAddNote={onAddNote}
              />
            </ListState>
          </>
        }
        detail={
          selectedNote ? (
            <NoteDetailPane
              key={selectedNote.id}
              note={selectedNote}
              backLabel={backLabel}
              onBack={() => clear()}
              onTagsChange={(ids) =>
                tagsMutation.mutate({ note: selectedNote, ids })
              }
              onEdit={() => setEditingNote(selectedNote)}
              onPromote={() => setPromotingNote(selectedNote)}
              onDelete={() => deleteNoteMutation.mutate(selectedNote.id)}
              deleting={
                deleteNoteMutation.isPending &&
                deleteNoteMutation.variables === selectedNote.id
              }
            />
          ) : (
            <DetailFallback
              detailOpen={detailOpen}
              backLabel={backLabel}
              onBack={() => clear()}
              error={selectionError}
              loading={loadingSelected}
              loadingText="Loading note..."
              missingText="This note no longer exists."
            />
          )
        }
      />

      <NoteDialog
        open={editingNote !== null}
        onClose={() => setEditingNote(null)}
        onSaved={onNoteSaved}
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
