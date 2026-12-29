import { FilePlus2 } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Note, NoteSort, ResearchBrief } from "../../shared/types";
import { NoteDialog } from "../components/NoteDialog";
import { Button } from "../components/ui/primitives";
import { cn } from "../lib/utils";
import { type NoteStatusFilter, NotesTabView } from "./inbox/NotesTabView";
import {
  ResearchBriefDialog,
  type ResearchStatusFilter,
  ResearchTabView,
} from "./inbox/ResearchTabView";
import { parsePositiveInt, useMobileDrilldown } from "./inbox/shared";

type NotesTab = "memory" | "source" | "research";

const TABS: { value: NotesTab; label: string }[] = [
  { value: "memory", label: "Memories" },
  { value: "source", label: "Sources" },
  { value: "research", label: "Research" },
];

const VALID_TABS = new Set<NotesTab>(["memory", "source", "research"]);
const VALID_NOTE_FILTERS = new Set<NoteStatusFilter>([
  "all",
  "agent",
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
