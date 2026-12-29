import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowUpDown,
  ChevronDown,
  ChevronLeft,
  FilePlus2,
  ListFilter,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { formatDate } from "../../shared/dates";
import type {
  InboxNote,
  Note,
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
import { Evidence } from "../components/Evidence";
import { FactDialog } from "../components/FactDialog";
import { FormActions } from "../components/FormActions";
import { NoteAttachments } from "../components/NoteAttachments";
import { NoteBody } from "../components/NoteBody";
import { NoteCategoryLabel, SourceText } from "../components/NoteDetails";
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
  LoadError,
  Textarea,
} from "../components/ui/primitives";
import { type MoreItems, usePagedList } from "../lib/lazyList";
import { INLINE_ERROR } from "../lib/queryClient";
import {
  formatShortTimestamp,
  groupByBucket,
  timeBucket,
} from "../lib/timeBuckets";
import { cn, fullName, sourceBeyondTitle } from "../lib/utils";

type NotesTab = "memory" | "source" | "research";
type NoteStatusFilter = "all" | "untagged" | "uncited" | "cited" | "attached";
type ResearchStatusFilter = "all" | "untagged" | "history";

const TABS: { value: NotesTab; label: string }[] = [
  { value: "memory", label: "Memories" },
  { value: "source", label: "Sources" },
  { value: "research", label: "Research" },
];

function parsePositiveInt(raw: string | null): number | null {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function isDesktopLayout(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(min-width: 1024px)").matches
  );
}

type DrilldownTransition = "to-detail" | "to-list" | null;

function useMobileDrilldown(detailOpen: boolean) {
  const prevOpenRef = useRef(detailOpen);
  const listScrollYRef = useRef(0);
  const [transition, setTransition] = useState<DrilldownTransition>(null);

  useLayoutEffect(() => {
    const prev = prevOpenRef.current;
    prevOpenRef.current = detailOpen;
    if (prev === detailOpen || isDesktopLayout()) return;

    if (detailOpen) {
      setTransition("to-detail");
      window.scrollTo(0, 0);
    } else {
      setTransition("to-list");
      window.scrollTo(0, listScrollYRef.current);
    }
  }, [detailOpen]);

  return {
    transition,
    saveListScroll: () => {
      if (!isDesktopLayout()) {
        listScrollYRef.current = window.scrollY;
      }
    },
  };
}

function MobileDetailHeader({
  backLabel,
  onBack,
  actions,
}: {
  backLabel: string;
  onBack: () => void;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-4 -mx-4 flex items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2 sm:-mx-6 sm:px-5 lg:hidden">
      <button
        type="button"
        onClick={onBack}
        className="-ml-1 inline-flex min-h-9 cursor-pointer items-center gap-0.5 rounded-lg px-2 text-sm font-medium text-leaf-dark transition-colors hover:bg-hover active:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf/30"
      >
        <ChevronLeft className="h-4 w-4 shrink-0" />
        <span>{backLabel}</span>
      </button>
      {actions ? (
        <div className="flex items-center gap-1">{actions}</div>
      ) : null}
    </div>
  );
}

function InboxSplitLayout({
  detailOpen,
  transition,
  list,
  detail,
}: {
  detailOpen: boolean;
  transition: DrilldownTransition;
  list: ReactNode;
  detail: ReactNode;
}) {
  return (
    <>
      <div
        className={cn(
          "min-w-0 lg:col-span-5 lg:flex lg:min-h-0 lg:flex-col",
          detailOpen && "max-lg:hidden",
          !detailOpen && transition === "to-list" && "inbox-enter-list",
        )}
      >
        {list}
      </div>
      <div
        className={cn(
          "min-w-0 lg:col-span-7 lg:min-h-0",
          !detailOpen && "max-lg:hidden",
          detailOpen && transition === "to-detail" && "inbox-enter-detail",
        )}
      >
        {detail}
      </div>
    </>
  );
}

function DetailFallback({
  detailOpen,
  backLabel,
  onBack,
  error,
  loading,
  loadingText,
  missingText,
}: {
  detailOpen: boolean;
  backLabel: string;
  onBack: () => void;
  error?: Error | null;
  loading?: boolean;
  loadingText: string;
  missingText: string;
}) {
  if (!detailOpen && !error) return null;
  return (
    <>
      {detailOpen ? (
        <MobileDetailHeader backLabel={backLabel} onBack={onBack} />
      ) : null}
      <SelectionError error={error ?? null} missingText={missingText} />
      {detailOpen && !error && loading ? (
        <p className="py-10 text-center text-sm text-ink-subtle">
          {loadingText}
        </p>
      ) : null}
    </>
  );
}

function PersonFilterPopover({
  onPick,
  onClose,
}: {
  onPick: (id: number) => void;
  onClose: () => void;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] sm:hidden"
      />
      <div className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-surface p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-full sm:z-30 sm:mt-1.5 sm:w-72 sm:rounded-xl sm:border sm:border-line-strong sm:p-2 sm:shadow-lg">
        <div className="mb-2 flex items-center justify-between sm:hidden">
          <span className="text-xs font-semibold text-ink-subtle">
            Filter by person
          </span>
          <button
            type="button"
            onClick={onClose}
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
            onPick(picked.id);
            onClose();
          }}
        />
      </div>
    </>
  );
}

function useDismiss(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) onClose();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      onClose();
      ref.current?.querySelector("button")?.focus();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, ref, onClose]);
}

function PersonFilterTrigger({
  person,
  active,
  open,
  onToggle,
  onClear,
}: {
  person: {
    id: number;
    first_name: string;
    last_name?: string | null;
    photo_path?: string | null;
    gender?: "male" | "female" | "other" | null;
  } | null;
  active: boolean;
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
}) {
  const personName = person ? fullName(person) : null;
  const surface = active
    ? "bg-leaf-wash text-leaf-dark ring-1 ring-inset ring-leaf-line/70"
    : open
      ? "bg-hover text-ink"
      : "text-ink-muted hover:bg-hover hover:text-ink";

  return (
    <div
      className={cn(
        "inline-flex h-7 items-center rounded-lg text-xs font-medium transition-colors",
        surface,
      )}
    >
      <button
        type="button"
        aria-pressed={active}
        aria-expanded={open}
        aria-label={
          personName ? `Filtered by ${personName}` : "Filter by person"
        }
        onClick={onToggle}
        className={cn(
          "inline-flex h-full cursor-pointer items-center gap-1.5 rounded-lg whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf/30",
          active ? "pl-1.5 pr-1" : "px-2",
        )}
      >
        {person ? (
          <Avatar person={person} size="sm" className="h-4 w-4" />
        ) : (
          <User className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
        )}
        <span className="max-w-28 truncate">{personName ?? "Person"}</span>
        {!active ? (
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-150",
              open && "rotate-180",
            )}
          />
        ) : null}
      </button>
      {active ? (
        <button
          type="button"
          aria-label={
            personName ? `Clear ${personName} filter` : "Clear person filter"
          }
          onClick={onClear}
          className="mr-1 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full text-leaf-dark/70 hover:bg-leaf/15 hover:text-leaf-dark"
        >
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </div>
  );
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
  useDismiss(open, containerRef, () => setOpen(false));

  const { data } = useQuery({
    queryKey: ["people", "ids", personId ? [personId] : []],
    queryFn: ({ signal }) =>
      api.listPeople({ ids: [personId as number] }, signal),
    enabled: personId !== null,
    placeholderData: keepPreviousData,
  });

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <PersonFilterTrigger
        person={personId !== null ? (data?.items[0] ?? null) : null}
        active={personId !== null}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        onClear={() => {
          onChange(null);
          setOpen(false);
        }}
      />
      {open ? (
        <PersonFilterPopover onPick={onChange} onClose={() => setOpen(false)} />
      ) : null}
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
  const [history, setHistory] = useState(brief?.status === "history");
  const status = history ? "history" : "active";
  const [title, setTitle] = useState(brief?.title ?? "");
  const [body, setBody] = useState(brief?.body ?? "");
  const [personIds, setPersonIds] = useState<number[]>(
    parseTaggedIds(brief?.tagged_person_ids),
  );

  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () =>
      brief
        ? updateBrief(brief, {
            title: title.trim(),
            body,
            ids: personIds,
            status,
          })
        : api.createResearchBrief({
            status,
            title: title.trim(),
            body,
            person_ids: personIds,
          }),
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
          mutation.mutate(undefined, { onSuccess: onClose });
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
        <label className="flex gap-2 text-sm text-ink-soft">
          <input
            type="checkbox"
            checked={history}
            onChange={(e) => setHistory(e.target.checked)}
          />
          Keep in research history
        </label>
        <Field label="Brief *" hint="Markdown supported">
          <Textarea
            required
            rows={8}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </Field>
        <Field label="People" group>
          <PersonPicker
            multiple
            popover
            value={personIds}
            onChange={setPersonIds}
          />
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
  const source = sourceBeyondTitle(note);
  const added = new Date(`${note.created_at.replace(" ", "T")}Z`);
  const actions = (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={onPromote}
        disabled={deleting}
      >
        <Sparkles className="h-3.5 w-3.5" />
        <span>
          Promote<span className="hidden sm:inline"> to Fact</span>
        </span>
      </Button>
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
      <div className="lg:border-b lg:border-line lg:pb-4">
        <div className="flex flex-wrap-reverse items-end justify-between gap-x-6 gap-y-3">
          <h2 className="min-w-0 flex-1 basis-64 text-xl font-bold tracking-tight text-ink [overflow-wrap:anywhere]">
            {note.title || `Note #${note.id}`}
          </h2>
          <div className="hidden items-center gap-1 lg:flex">{actions}</div>
        </div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-ink-subtle">
          <NoteCategoryLabel category={note.category} />
          <time dateTime={added.toISOString()} title={added.toLocaleString()}>
            Added {formatDate(localDay(added))}
          </time>
        </div>
        {source ? (
          <p className="mt-1 text-sm text-ink-soft [overflow-wrap:anywhere]">
            <SourceText source={source} />
          </p>
        ) : null}
      </div>

      <div className="mt-4 space-y-6 lg:-mx-4 lg:mt-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-4 lg:pb-10 lg:pt-4">
        <RecordPeople
          ids={parseTaggedIds(note.tagged_person_ids)}
          onChange={onTagsChange}
        />
        <div className="text-[15px] leading-relaxed text-ink">
          <NoteBody text={note.body} />
        </div>
        <Evidence kind="note" id={note.id} />
        <NoteAttachments note={note} editable />
      </div>
    </article>
  );
}

function ResearchDetailPane({
  brief,
  onBack,
  onTagsChange,
  onEdit,
  onDelete,
  deleting,
}: {
  brief: ResearchBrief;
  onBack: () => void;
  onTagsChange: (personIds: number[]) => void;
  onEdit: () => void;
  onDelete: () => void;
  deleting: boolean;
}) {
  const updated = new Date(`${brief.updated_at.replace(" ", "T")}Z`);
  const actions = (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={onEdit}
        disabled={deleting}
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
        disabled={deleting}
        title="Delete brief"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </>
  );

  return (
    <article className="lg:flex lg:h-full lg:flex-col">
      <MobileDetailHeader
        backLabel="Research"
        onBack={onBack}
        actions={actions}
      />
      <div className="lg:border-b lg:border-line lg:pb-4">
        <div className="flex flex-wrap-reverse items-end justify-between gap-x-6 gap-y-3">
          <h2 className="min-w-0 flex-1 basis-64 text-xl font-bold tracking-tight text-ink [overflow-wrap:anywhere]">
            {brief.title}
          </h2>
          <div className="hidden items-center gap-1 lg:flex">{actions}</div>
        </div>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-ink-subtle">
          {brief.status === "history" ? "Research history" : "Open question"}
          <time
            dateTime={updated.toISOString()}
            title={updated.toLocaleString()}
          >
            Updated {formatDate(localDay(updated))}
          </time>
        </div>
      </div>

      <div className="mt-4 space-y-6 lg:-mx-4 lg:mt-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-4 lg:pb-10 lg:pt-4">
        <RecordPeople
          ids={parseTaggedIds(brief.tagged_person_ids)}
          onChange={onTagsChange}
        />

        <div className="text-[15px] leading-relaxed text-ink">
          <NoteBody text={brief.body} />
          <Evidence kind="brief" id={brief.id} />
        </div>
      </div>
    </article>
  );
}

function TimeGroupHeader({ label }: { label: string }) {
  return (
    <div className="mb-1.5 border-b border-line-soft bg-surface/95 px-2.5 pb-1.5 pt-1 text-xs font-semibold tracking-wide text-ink-muted backdrop-blur-xs lg:sticky lg:top-0 lg:z-10">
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
    <div className="-mx-2.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-10">
      {groups.map((group) => (
        <section
          key={`${group.label}-${group.items[0]?.id ?? "empty"}`}
          className="mt-5 first:mt-0"
        >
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
                    active
                      ? "max-lg:hover:bg-hover lg:bg-leaf-wash"
                      : "hover:bg-hover",
                  )}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="min-w-0 flex-1 text-sm font-medium text-ink line-clamp-2 [overflow-wrap:anywhere]">
                      {brief.title}
                    </h3>
                    <time
                      dateTime={brief.updated_at}
                      className="shrink-0 text-[11px] tabular-nums text-ink-faint"
                    >
                      {formatShortTimestamp(brief.updated_at, now)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-muted line-clamp-2 [overflow-wrap:anywhere]">
                    <NotePreview text={brief.body} />
                  </p>
                  {brief.tagged_people ? (
                    <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-ink-soft">
                      <Users className="h-3 w-3 shrink-0 text-ink-subtle" />
                      <span className="truncate">{brief.tagged_people}</span>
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

function useItemSelectionParam(
  paramName: "note" | "brief",
  onBeforeSelect?: () => void,
) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const selectedId = parsePositiveInt(params.get(paramName));
  const fromList = Boolean(
    (location.state as { fromInboxList?: boolean } | null)?.fromInboxList,
  );

  function select(id: number) {
    onBeforeSelect?.();
    const desktop = isDesktopLayout();
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set(paramName, String(id));
        return next;
      },
      desktop
        ? { replace: true }
        : { replace: false, state: { fromInboxList: true } },
    );
  }

  function clear(replace = false) {
    if (fromList) {
      navigate(-1);
      return;
    }
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(paramName);
        return next;
      },
      { replace },
    );
  }

  return { selectedId, select, clear };
}

/**
 * The item that was first when the list opened. It stays open when an agent adds
 * others above it, until it is `replace`d or the list changes.
 */
function useFirstItem(listKey: string, nextId: number | undefined) {
  const [first, setFirst] = useState<{ listKey: string; id: number } | null>(
    null,
  );
  const id = first?.listKey === listKey ? first.id : null;
  const replace = () => {
    if (nextId !== undefined && nextId !== id)
      setFirst({ listKey, id: nextId });
  };
  if (id === null) replace();
  return { id, replace };
}

/** The item named in the URL, even when the list does not show it; otherwise the first one. */
function useSelection<T extends { id: number }>({
  paramName,
  listKey,
  items,
  loaded,
  fetchOne,
  onBeforeSelect,
}: {
  paramName: "note" | "brief";
  listKey: string;
  items: T[];
  loaded: boolean;
  fetchOne: (id: number) => Promise<T>;
  onBeforeSelect: () => void;
}) {
  const { selectedId, select, clear } = useItemSelectionParam(
    paramName,
    onBeforeSelect,
  );
  const first = useFirstItem(listKey, loaded ? items[0]?.id : undefined);
  const shownId = selectedId ?? first.id;
  const listed = items.find((item) => item.id === shownId);
  const unlisted = useQuery({
    queryKey: [paramName, "one", shownId],
    queryFn: () => fetchOne(shownId as number),
    enabled: shownId !== null && loaded && !listed,
  });
  const result = { selectedId, select, clear };
  if (shownId === null || listed)
    return {
      ...result,
      error: null,
      loading: false,
      selected: listed ?? items[0] ?? null,
    };
  // Nobody asked for the first item by name, so the next one takes its place.
  if (selectedId === null && isNotFound(unlisted.error)) first.replace();
  return {
    ...result,
    error: selectedId === null ? null : unlisted.error,
    loading: unlisted.isPending,
    selected: unlisted.error ? null : (unlisted.data ?? null),
  };
}

function SelectionError({
  error,
  missingText,
}: {
  error: Error | null;
  missingText: string;
}) {
  if (!error) return null;
  return (
    <p className="text-sm text-ink-soft">
      {isNotFound(error) ? missingText : error.message}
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

/** Applies the change to the latest brief, as the one on screen may be behind. */
async function updateBrief(
  shown: ResearchBrief,
  {
    title = shown.title,
    body = shown.body,
    ids,
    status,
  }: {
    title?: string;
    body?: string;
    ids: number[];
    status?: ResearchBrief["status"];
  },
) {
  const before = parseTaggedIds(shown.tagged_person_ids);
  const latest = await api.getResearchBrief(shown.id);
  const kept = parseTaggedIds(latest.tagged_person_ids).filter(
    (id) => ids.includes(id) || !before.includes(id),
  );
  const added = ids.filter((id) => !before.includes(id));
  return api.updateResearchBrief(shown.id, {
    status,
    title: title === shown.title ? latest.title : title,
    body: body === shown.body ? latest.body : body,
    person_ids: [...new Set([...kept, ...added])],
  });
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

function formatListCount(
  total: number | undefined,
  singular: string,
  plural: string,
): string | null {
  if (!total) return null;
  return `${total} ${total === 1 ? singular : plural}`;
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
  countLabel,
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
  countLabel?: string | null;
  onQueryChange: (value: string) => void;
  onPersonChange: (id: number | null) => void;
  onFilterChange: (value: string) => void;
  onSortChange: (value: string) => void;
}) {
  return (
    <>
      <div className="relative mb-2">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          aria-label={searchLabel}
          placeholder={placeholder}
          className="pl-9"
        />
      </div>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <div
          className={cn(
            "flex flex-wrap items-center gap-0.5",
            filterValue === "all" && "-ml-2",
          )}
        >
          <Dropdown
            value={filterValue}
            options={filterOptions}
            onChange={onFilterChange}
            label={filterLabel}
            icon={<ListFilter className="h-3.5 w-3.5" />}
            size="sm"
            active={filterValue !== "all"}
          />
          <PersonFilterControl personId={personId} onChange={onPersonChange} />
          <Dropdown
            value={sortValue}
            options={sortOptions}
            onChange={onSortChange}
            label={sortLabel}
            icon={<ArrowUpDown className="h-3.5 w-3.5" />}
            size="sm"
          />
        </div>
        {countLabel ? (
          <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-ink-subtle">
            {countLabel}
          </span>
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
  { value: "all", label: "Open questions" },
  { value: "history", label: "Research history" },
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

            <NotesListSection
              error={error}
              hasPage={Boolean(page)}
              isPending={isPending}
              onRetry={refetch}
              listKey={JSON.stringify(filters)}
              notes={items}
              more={more}
              selectedId={selectedNote?.id ?? null}
              grouped={sort !== "title" && !isPlaceholderData}
              emptyMessage={emptyNotesMessage(tab, narrowed)}
              onSelect={select}
              onAddNote={onAddNote}
            />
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
  transition,
  onBeforeSelect,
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
  transition: DrilldownTransition;
  onBeforeSelect: () => void;
  onQueryChange: (value: string) => void;
  onPersonChange: (id: number | null) => void;
  onStatusFilterChange: (value: ResearchStatusFilter) => void;
  onSortChange: (value: ResearchSort) => void;
  onEditBrief: (brief: ResearchBrief) => void;
  onAddBrief: () => void;
}) {
  const trimmed = query.trim();
  const filters: ResearchBriefQuery = {
    status: statusFilter === "history" ? "history" : "active",
    person_id: personId ?? undefined,
    untagged: statusFilter === "untagged" ? true : undefined,
    sort,
    contains: trimmed,
  };
  const narrowed = Boolean(
    trimmed || personId !== null || statusFilter !== "all",
  );

  const { items, page, isPending, isPlaceholderData, error, refetch, more } =
    usePagedList({
      queryKey: ["research-briefs", "list", filters],
      fetchPage: (range, signal) =>
        api.listResearchBriefs({ ...filters, ...range }, signal),
      idOf: (brief) => brief.id,
    });

  const {
    selectedId: selectedBriefId,
    error: selectionError,
    loading: loadingSelected,
    selected: selectedBrief,
    select: selectBrief,
    clear: clearBrief,
  } = useSelection({
    paramName: "brief",
    listKey: JSON.stringify(filters),
    items,
    loaded: page !== undefined && !isPlaceholderData,
    fetchOne: api.getResearchBrief,
    onBeforeSelect,
  });
  const detailOpen = selectedBriefId !== null;

  const updateBriefTagsMutation = useMutation({
    // One at a time, as each save replaces the whole brief.
    scope: { id: "brief-tags" },
    mutationFn: ({ brief, ids }: { brief: ResearchBrief; ids: number[] }) =>
      updateBrief(brief, { ids }),
  });

  const deleteBriefMutation = useMutation({
    mutationFn: (id: number) => api.deleteResearchBrief(id),
    onSuccess: (_, id) => {
      if (selectedBriefId === id) clearBrief(true);
    },
  });

  return (
    <>
      <title>{`${selectedBrief?.title || "Research"} - kin`}</title>
      <InboxSplitLayout
        detailOpen={detailOpen}
        transition={transition}
        list={
          <>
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
              countLabel={formatListCount(page?.total, "brief", "briefs")}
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
              grouped={sort !== "title" && !isPlaceholderData}
              narrowed={narrowed}
              onSelect={selectBrief}
              onAddBrief={onAddBrief}
            />
          </>
        }
        detail={
          selectedBrief ? (
            <ResearchDetailPane
              key={selectedBrief.id}
              brief={selectedBrief}
              onBack={() => clearBrief()}
              onTagsChange={(ids) =>
                updateBriefTagsMutation.mutate({ brief: selectedBrief, ids })
              }
              onEdit={() => onEditBrief(selectedBrief)}
              onDelete={() => deleteBriefMutation.mutate(selectedBrief.id)}
              deleting={
                deleteBriefMutation.isPending &&
                deleteBriefMutation.variables === selectedBrief.id
              }
            />
          ) : (
            <DetailFallback
              detailOpen={detailOpen}
              backLabel="Research"
              onBack={() => clearBrief()}
              error={selectionError}
              loading={loadingSelected}
              loadingText="Loading research brief..."
              missingText="This research brief no longer exists."
            />
          )
        }
      />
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
    params.get("filter") === "history"
      ? "history"
      : rawFilter === "untagged"
        ? "untagged"
        : "all";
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
  const detailOpen = isResearch
    ? parsePositiveInt(params.get("brief")) !== null
    : parsePositiveInt(params.get("note")) !== null;
  const { transition, saveListScroll } = useMobileDrilldown(detailOpen);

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

  /** Narrowing the list goes back to its first match. */
  function narrow(changes: Record<string, string | null>) {
    updateParams({ ...changes, note: null, brief: null });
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

  /** Its type decides the tab, which may not be the one it was saved from. */
  function showNote({ id, category }: Note) {
    const nextTab = category ?? "source";
    updateParams(
      {
        tab: nextTab === "memory" ? null : nextTab,
        filter: carryFilterToTab(noteFilter, nextTab),
        note: String(id),
      },
      nextTab === tab,
    );
  }

  function handlePersonChange(id: number | null) {
    narrow({
      person: id ? String(id) : null,
      filter: id && rawFilter === "untagged" ? null : rawFilter,
    });
  }

  function handleFilterChange(value: NoteStatusFilter | ResearchStatusFilter) {
    narrow({
      filter: value === "all" ? null : value,
      person: value === "untagged" ? null : personId ? String(personId) : null,
    });
  }

  return (
    <div className="overflow-x-clip lg:-mb-16 lg:flex lg:h-[calc(100dvh-57px)] lg:min-h-[32rem] lg:flex-col">
      <div
        className={cn(
          "shrink-0 border-b border-line bg-page",
          detailOpen && "max-lg:hidden",
        )}
      >
        <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Archive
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

      <main
        className={cn(
          "mx-auto w-full max-w-7xl px-4 sm:px-6 lg:min-h-0 lg:flex-1 lg:pt-6",
          detailOpen ? "pt-0" : "pt-6",
        )}
      >
        <div className="grid grid-cols-1 gap-x-12 gap-y-10 lg:h-full lg:grid-cols-12 lg:grid-rows-[minmax(0,1fr)]">
          {isResearch ? (
            <ResearchTabView
              query={query}
              personId={personId}
              statusFilter={researchFilter}
              sort={sort}
              transition={transition}
              onBeforeSelect={saveListScroll}
              onQueryChange={(q) => narrow({ q: q || null })}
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
              transition={transition}
              onBeforeSelect={saveListScroll}
              onQueryChange={(q) => narrow({ q: q || null })}
              onPersonChange={handlePersonChange}
              onStatusFilterChange={handleFilterChange}
              onSortChange={(s) =>
                updateParams({ sort: s === "newest" ? null : s })
              }
              onAddNote={() => setAddNoteOpen(true)}
              onNoteSaved={showNote}
            />
          )}
        </div>
      </main>

      <NoteDialog
        open={addNoteOpen}
        onClose={() => setAddNoteOpen(false)}
        onSaved={showNote}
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

function RecordPeople({
  ids,
  onChange,
}: {
  ids: number[];
  onChange: (ids: number[]) => void;
}) {
  const picker = (
    <PersonPicker
      value={ids}
      onChange={onChange}
      multiple
      linkToProfile
      popover
    />
  );
  if (ids.length > 4)
    return (
      <details>
        <summary className="cursor-pointer text-sm text-ink-muted hover:text-leaf">
          {ids.length} people
        </summary>
        <div className="mt-2">{picker}</div>
      </details>
    );
  return <DetailRow title="People">{picker}</DetailRow>;
}
