import { useMutation } from "@tanstack/react-query";
import { Bot, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useState } from "react";
import { formatDate } from "../../../shared/dates";
import type { ResearchBrief, ResearchSort } from "../../../shared/types";
import { api, type ResearchBriefQuery } from "../../api";
import { useEvidence } from "../../components/Evidence";
import { FormActions } from "../../components/FormActions";
import { NoteBody } from "../../components/NoteBody";
import { NotePreview } from "../../components/NotePreview";
import { PersonPicker } from "../../components/PersonSearch";
import { LoadMore } from "../../components/ui/LoadMore";
import {
  Button,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Textarea,
} from "../../components/ui/primitives";
import { type MoreItems, usePagedList } from "../../lib/lazyList";
import { INLINE_ERROR } from "../../lib/queryClient";
import {
  formatShortTimestamp,
  groupByBucket,
  timeBucket,
} from "../../lib/timeBuckets";
import { cn } from "../../lib/utils";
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

export type ResearchStatusFilter = "all" | "untagged" | "history";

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

export function ResearchBriefDialog({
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
  const { historyButton, historyPane, citation } = useEvidence("brief", brief);
  if (historyPane) return historyPane;

  const actions = (
    <>
      {historyButton}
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

      <div className="pb-8 lg:-mx-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-4 lg:pb-12">
        <header className="border-b border-line-soft pb-5">
          <div className="flex items-start justify-between gap-4">
            <h2 className="min-w-0 flex-1 text-[22px] font-bold leading-snug tracking-tight text-ink [overflow-wrap:anywhere]">
              {brief.title}
            </h2>
            <div className="-mt-0.5 hidden shrink-0 items-center gap-0.5 lg:flex">
              {actions}
            </div>
          </div>

          <dl className="mt-4 space-y-1.5">
            <FrontMatterRow label="People" align="chips">
              <PersonPicker
                value={parseTaggedIds(brief.tagged_person_ids)}
                onChange={onTagsChange}
                multiple
                linkToProfile
                popover
              />
            </FrontMatterRow>
            <FrontMatterRow label="Status">
              <span className="text-ink-soft">
                {brief.status === "history"
                  ? "Research history"
                  : "Open question"}
              </span>
            </FrontMatterRow>
            <FrontMatterRow label="Updated">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-ink-soft">
                <time
                  dateTime={updated.toISOString()}
                  title={updated.toLocaleString()}
                >
                  {formatDate(localDay(updated))}
                </time>
                {brief.updated_by === "agent" ? (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] text-ink-faint"
                    title="Updated by agent"
                  >
                    <Bot className="h-3 w-3 shrink-0" />
                    <span>by agent</span>
                  </span>
                ) : null}
              </div>
            </FrontMatterRow>
          </dl>
        </header>

        <div className="mt-6 text-[15px] leading-relaxed text-ink">
          <NoteBody text={brief.body} />
          {citation}
        </div>
      </div>
    </article>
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

export function ResearchTabView({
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

            <ListState
              error={error}
              hasPage={Boolean(page)}
              isPending={isPending}
              loadingText="Loading research briefs..."
              onRetry={refetch}
            >
              <ResearchList
                key={JSON.stringify(filters)}
                briefs={items}
                more={more}
                selectedId={selectedBrief?.id ?? null}
                grouped={sort !== "title" && !isPlaceholderData}
                emptyMessage={
                  narrowed
                    ? "No matching research briefs."
                    : "No research briefs yet."
                }
                onSelect={selectBrief}
                onAddBrief={onAddBrief}
              />
            </ListState>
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
