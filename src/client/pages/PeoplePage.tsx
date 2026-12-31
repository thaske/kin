import {
  Archive,
  ArrowUpDown,
  Download,
  GitFork,
  ListFilter,
  MoreHorizontal,
  Plus,
  Search,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import type {
  PeopleFilter,
  PeopleSort,
  PersonSummary,
} from "../../shared/types";
import { api } from "../api";
import { useAppActions } from "../components/AppLayout";
import { pageTitle } from "../components/TreeSwitcher";
import { Dropdown, type DropdownOption } from "../components/ui/Dropdown";
import { LoadMore } from "../components/ui/LoadMore";
import { Avatar, Button, Input, LoadError } from "../components/ui/primitives";
import { usePagedList } from "../lib/lazyList";
import { groupByBucket, timeBucket } from "../lib/timeBuckets";
import { backupUrl, gedcomExportUrl, treePath } from "../lib/trees";
import { cn, formatLifespan, formatYear, fullName } from "../lib/utils";

/** Splits people already sorted by name into runs sharing a first letter. */
function groupByInitial(people: PersonSummary[]) {
  const groups: { initial: string; people: PersonSummary[] }[] = [];
  for (const person of people) {
    // Drop accents so "É" files under "E", as localeCompare sorts it.
    const first = fullName(person).normalize("NFD").charAt(0).toUpperCase();
    // These two sort as "AE" and "OE", among the other names in A and O.
    const letter = { Æ: "A", Œ: "O" }[first] ?? first;
    const initial = /\p{L}/u.test(letter) ? letter : "#";
    const last = groups.at(-1);
    if (last?.initial === initial) last.people.push(person);
    else groups.push({ initial, people: [person] });
  }
  return groups;
}

function PersonRow({
  person,
  initial,
  birthOnly = false,
}: {
  person: PersonSummary;
  /** The letter beside the row; undefined when the list has no letters. */
  initial?: string;
  /** Show just the birth year rather than the full lifespan range. */
  birthOnly?: boolean;
}) {
  const yearDisplay = birthOnly
    ? (formatYear(person.birth_date) ?? "")
    : formatLifespan(person.birth_date, person.death_date);
  const cell = "px-2 py-1.5 transition-colors group-hover:bg-hover";
  const numberCell = cn(
    cell,
    "hidden text-right text-sm tabular-nums text-ink-muted sm:table-cell",
  );

  return (
    <tr className="group relative">
      {initial !== undefined ? (
        <td className="text-sm font-semibold text-ink-subtle">{initial}</td>
      ) : null}
      <td className={cn(cell, "rounded-l-lg")}>
        {/* The link stretches over the row, so all of it opens the profile. */}
        <Link
          to={treePath(`/people/${person.slug}`)}
          className="flex items-center gap-3 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-leaf"
        >
          <Avatar person={person} size="sm" />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <div className="text-sm font-medium text-ink group-hover:text-leaf">
              {fullName(person)}
            </div>
            {person.aliases.length ? (
              <p className="line-clamp-1 text-xs text-ink-subtle">
                Also known as {person.aliases.join(", ")}
              </p>
            ) : null}
            {yearDisplay ? (
              <div className="text-xs tabular-nums text-ink-subtle sm:hidden">
                {birthOnly ? `Born ${yearDisplay}` : yearDisplay}
              </div>
            ) : null}
            {person.bio ? (
              <p className="line-clamp-1 text-xs text-ink-subtle">
                {person.bio}
              </p>
            ) : null}
          </div>
        </Link>
      </td>
      <td
        className={cn(
          cell,
          "hidden whitespace-nowrap text-sm tabular-nums text-ink-muted sm:table-cell",
        )}
      >
        {yearDisplay ||
          (birthOnly ? <span className="text-ink-faint">—</span> : null)}
      </td>
      <td className={numberCell}>
        {person.fact_count || <span className="text-ink-faint">—</span>}
      </td>
      <td className={numberCell}>
        {person.note_count || <span className="text-ink-faint">—</span>}
      </td>
      <td className={cn(cell, "rounded-r-lg text-right")}>
        <Link
          to={treePath(`/?focus=${person.id}`)}
          className="reveal-on-hover relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-subtle hover:bg-line hover:text-leaf-dark"
          title="View in tree"
          aria-label={`View ${fullName(person)} in tree`}
        >
          <GitFork className="h-4 w-4" />
        </Link>
      </td>
    </tr>
  );
}

/** Splits people already sorted by surname into family groups. */
function groupBySurname(people: PersonSummary[]) {
  const groups: { surname: string; people: PersonSummary[] }[] = [];
  for (const person of people) {
    const surname = person.last_name?.trim() || "No surname";
    const key = surname.toLowerCase();
    const last = groups.at(-1);
    if (last && last.surname.toLowerCase() === key) last.people.push(person);
    else groups.push({ surname, people: [person] });
  }
  return groups;
}

type PeopleGrouping = "initial" | "surname" | "recent" | "none";

function buildPeopleGroups(
  people: PersonSummary[],
  grouping: PeopleGrouping,
): { label: string; people: PersonSummary[] }[] {
  if (grouping === "initial") {
    return groupByInitial(people).map((g) => ({
      label: g.initial,
      people: g.people,
    }));
  }
  if (grouping === "surname") {
    return groupBySurname(people).map((g) => ({
      label: g.surname,
      people: g.people,
    }));
  }
  if (grouping === "recent") {
    const now = new Date();
    return groupByBucket(people, (p) => timeBucket(p.created_at, now)).map(
      (g) => ({ label: g.label, people: g.items }),
    );
  }
  return [{ label: "", people }];
}

function PeopleTable({
  people,
  grouping,
  birthOnly = false,
}: {
  people: PersonSummary[];
  /** How to group consecutive rows: by first letter, surname, recency, or flat. */
  grouping: PeopleGrouping;
  birthOnly?: boolean;
}) {
  const byInitial = grouping === "initial";
  const hasSectionHeader = grouping === "surname" || grouping === "recent";
  const groups = buildPeopleGroups(people, grouping);

  return (
    <table className="mt-4 w-full table-fixed border-separate border-spacing-0 text-left">
      <thead className="text-xs text-ink-subtle">
        <tr>
          {byInitial ? (
            <th className="w-7 sm:w-10">
              <span className="sr-only">Initial</span>
            </th>
          ) : null}
          <th className="px-2 py-2 font-normal">Name</th>
          <th className="hidden w-36 px-2 py-2 font-normal sm:table-cell">
            {birthOnly ? "Born" : "Years"}
          </th>
          <th className="hidden w-16 px-2 py-2 text-right font-normal sm:table-cell">
            Facts
          </th>
          <th className="hidden w-16 px-2 py-2 text-right font-normal sm:table-cell">
            Notes
          </th>
          <th className="w-12">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody
          key={`${grouping}-${group.label}-${group.people[0]?.id ?? "empty"}`}
          className="before:block before:h-5 before:content-[''] first-of-type:before:hidden"
        >
          {hasSectionHeader ? (
            <tr>
              <th
                colSpan={5}
                scope="colgroup"
                className="border-b border-line-soft px-2 pb-1.5 pt-1 text-xs font-semibold tracking-wide text-ink-muted"
              >
                {group.label}
              </th>
            </tr>
          ) : null}
          {group.people.map((person, index) => (
            <PersonRow
              key={person.id}
              person={person}
              initial={byInitial ? (index === 0 ? group.label : "") : undefined}
              birthOnly={birthOnly}
            />
          ))}
        </tbody>
      ))}
    </table>
  );
}

const VALID_SORTS = new Set<PeopleSort>([
  "name",
  "surname",
  "birth",
  "documented",
  "recent",
]);
const VALID_FILTERS = new Set<PeopleFilter>([
  "agent",
  "missing_dates",
  "sparse",
]);

const FILTER_OPTIONS: readonly DropdownOption<PeopleFilter | "">[] = [
  { value: "", label: "All people" },
  { value: "agent", label: "Added by agent" },
  { value: "missing_dates", label: "Missing birth date" },
  { value: "sparse", label: "No facts or notes" },
];

const SORT_OPTIONS: readonly DropdownOption<PeopleSort>[] = [
  { value: "name", label: "First name" },
  { value: "surname", label: "Last name" },
  { value: "birth", label: "Birth year" },
  { value: "documented", label: "Most documented" },
  { value: "recent", label: "Recently added" },
];

const SEARCH_SORT_OPTIONS: readonly DropdownOption<"match">[] = [
  { value: "match", label: "Best match" },
];

function FilterSelect({
  filter,
  onChange,
}: {
  filter: PeopleFilter | "";
  onChange: (filter: PeopleFilter | "") => void;
}) {
  return (
    <Dropdown
      value={filter}
      options={FILTER_OPTIONS}
      onChange={onChange}
      label="Filter people"
      icon={<ListFilter className="h-3.5 w-3.5" />}
      align="right"
      active={filter !== ""}
    />
  );
}

function SortSelect({
  sort,
  onChange,
  searching,
}: {
  sort: PeopleSort;
  onChange: (sort: PeopleSort) => void;
  /** Search results come closest match first instead. */
  searching: boolean;
}) {
  const icon = <ArrowUpDown className="h-3.5 w-3.5" />;
  if (searching) {
    return (
      <Dropdown
        value="match"
        options={SEARCH_SORT_OPTIONS}
        onChange={() => {}}
        label="Sort people"
        icon={icon}
        align="right"
        disabled
      />
    );
  }
  return (
    <Dropdown
      value={sort}
      options={SORT_OPTIONS}
      onChange={onChange}
      label="Sort people"
      icon={icon}
      align="right"
    />
  );
}

function parsePeopleParams(params: URLSearchParams) {
  const query = params.get("q") ?? "";
  const rawSort = params.get("sort") as PeopleSort | null;
  const sort: PeopleSort =
    rawSort && VALID_SORTS.has(rawSort) ? rawSort : "name";
  const rawFilter = params.get("filter") as PeopleFilter | null;
  const filter: PeopleFilter | "" =
    rawFilter && VALID_FILTERS.has(rawFilter) ? rawFilter : "";
  return { query, sort, filter };
}

function peopleGrouping(
  sort: PeopleSort,
  searching: boolean,
  isPlaceholderData: boolean,
): PeopleGrouping {
  if (searching || isPlaceholderData) return "none";
  if (sort === "name") return "initial";
  if (sort === "surname") return "surname";
  if (sort === "recent") return "recent";
  return "none";
}

function PeopleEmptyState({
  narrowed,
  query,
  onClear,
  onAdd,
}: {
  narrowed: boolean;
  query: string;
  onClear: () => void;
  onAdd: () => void;
}) {
  const message = !narrowed
    ? "No people yet."
    : query
      ? `No people matching "${query}".`
      : "No people match this filter.";
  return (
    <div className="py-12 text-center">
      <p className="text-sm text-ink-muted">{message}</p>
      {narrowed ? (
        <Button variant="outline" className="mt-4" onClick={onClear}>
          Clear filters
        </Button>
      ) : (
        <Button variant="primary" className="mt-4" onClick={onAdd}>
          <UserPlus className="h-4 w-4" />
          Add Person
        </Button>
      )}
    </div>
  );
}

function formatPeopleCount(
  page: { total: number; everyone: number } | undefined,
  narrowed: boolean,
): string | null {
  if (!page?.total) return null;
  if (narrowed) {
    const noun = page.everyone === 1 ? "person" : "people";
    return `${page.total} of ${page.everyone} ${noun}`;
  }
  return `${page.total} ${page.total === 1 ? "person" : "people"}`;
}

const MENU_ITEM_CLASS =
  "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[15px] text-ink-soft transition-colors hover:bg-hover hover:text-ink focus-visible:bg-hover focus-visible:text-ink focus-visible:outline-none sm:min-h-0 sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-sm";

const MENU_ICON_CLASS = "h-4 w-4 shrink-0 text-ink-subtle sm:h-3.5 sm:w-3.5";

function PeopleActionsMenu({
  onCreateTree,
  onImportGedcom,
}: {
  onCreateTree: () => void;
  onImportGedcom: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useLayoutEffect(() => {
    if (!open) return;
    function update() {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPos({
        top: Math.round(rect.bottom + 6),
        right: Math.round(Math.max(12, window.innerWidth - rect.right)),
      });
    }
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !menuRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  function handleTriggerKeyDown(e: ReactKeyboardEvent<HTMLButtonElement>) {
    if (e.key !== "ArrowDown" || open) return;
    e.preventDefault();
    setOpen(true);
    requestAnimationFrame(() => {
      menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    });
  }

  function handleMenuKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key === "Tab") {
      setOpen(false);
      return;
    }
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const current = items.indexOf(document.activeElement as HTMLElement);
    let next: number | null = null;
    if (e.key === "ArrowDown") next = (current + 1) % items.length;
    else if (e.key === "ArrowUp")
      next = (current - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next !== null) {
      e.preventDefault();
      items[next]?.focus();
    }
  }

  const style: CSSProperties | undefined = pos
    ? ({
        "--menu-top": `${pos.top}px`,
        "--menu-right": `${pos.right}px`,
      } as CSSProperties)
    : undefined;

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        title="More actions"
        onClick={() => setOpen((was) => !was)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          "inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-line-soft hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf/30",
          open && "bg-line-soft text-ink",
        )}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div>
              <div
                aria-hidden="true"
                onClick={() => setOpen(false)}
                className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] sm:hidden"
              />
              <div
                ref={menuRef}
                id={menuId}
                role="menu"
                aria-label="Tree and data actions"
                style={style}
                onKeyDown={handleMenuKeyDown}
                className={cn(
                  "fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-float pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 overlay-depth",
                  "sm:bottom-auto sm:left-auto sm:right-[var(--menu-right)] sm:top-[var(--menu-top)] sm:min-w-52 sm:rounded-xl sm:border sm:border-line-strong/80 sm:p-1 sm:float-depth",
                )}
              >
                <div className="mb-1 flex flex-col items-center sm:hidden">
                  <div className="mb-2 h-1 w-9 rounded-full bg-line-bold" />
                  <div className="flex w-full items-center justify-between px-4 pb-1">
                    <span className="text-xs font-semibold text-ink-subtle">
                      Actions
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close"
                      className="-mr-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-ink-subtle hover:bg-hover hover:text-ink"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="space-y-0.5 px-2 sm:px-0">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onCreateTree();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <Plus className={MENU_ICON_CLASS} />
                    <span>New tree</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpen(false);
                      onImportGedcom();
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <Upload className={MENU_ICON_CLASS} />
                    <span>Import GEDCOM</span>
                  </button>

                  <hr className="my-1 border-0 border-t border-line" />

                  <a
                    href={gedcomExportUrl()}
                    download
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className={MENU_ITEM_CLASS}
                  >
                    <Download className={MENU_ICON_CLASS} />
                    <span>Export GEDCOM 5.5.1</span>
                  </a>
                  <a
                    href={gedcomExportUrl("7")}
                    download
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className={MENU_ITEM_CLASS}
                  >
                    <Download className={MENU_ICON_CLASS} />
                    <span>Export GEDCOM 7</span>
                  </a>
                  <a
                    href={backupUrl()}
                    download
                    role="menuitem"
                    onClick={() => setOpen(false)}
                    className={MENU_ITEM_CLASS}
                  >
                    <Archive className={MENU_ICON_CLASS} />
                    <span>Download backup</span>
                  </a>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

export function PeoplePage() {
  const { addPerson, importGedcom, createTree, currentTree } = useAppActions();
  const [params, setParams] = useSearchParams();
  const { query, sort, filter } = parsePeopleParams(params);
  const searching = query.trim() !== "";
  const narrowed = searching || filter !== "";

  function updateParam(key: string, value: string | null) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!value) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );
  }

  const {
    items: people,
    page,
    isPending,
    isPlaceholderData,
    error,
    refetch,
    more,
  } = usePagedList({
    queryKey: ["people", "list", sort, filter, query.trim()],
    fetchPage: (range, signal) =>
      api.listPeople(
        { q: query, sort, filter: filter || undefined, ...range },
        signal,
      ),
    idOf: (person) => person.id,
  });

  const countLabel = formatPeopleCount(page, narrowed);

  return (
    <>
      <title>{pageTitle("People", currentTree)}</title>
      <div className="border-b border-line bg-page">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-6 sm:px-6">
          <h1 className="text-2xl font-bold tracking-tight text-ink">People</h1>

          <PeopleActionsMenu
            onCreateTree={createTree}
            onImportGedcom={importGedcom}
          />
        </div>
      </div>

      <main className="mx-auto max-w-4xl px-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="relative w-full sm:min-w-44 sm:max-w-72 sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
            <Input
              value={query}
              onChange={(e) => updateParam("q", e.target.value || null)}
              aria-label="Filter people"
              placeholder="Filter by name, alias or bio..."
              className="pl-9"
            />
          </div>
          <div
            className={cn(
              "flex flex-wrap items-center gap-1 sm:order-3 sm:ml-auto sm:shrink-0",
              !filter && "max-sm:-ml-2.5",
            )}
          >
            <FilterSelect
              filter={filter}
              onChange={(next) => updateParam("filter", next || null)}
            />
            <SortSelect
              sort={sort}
              onChange={(next) =>
                updateParam("sort", next === "name" ? null : next)
              }
              searching={searching}
            />
          </div>
          {countLabel ? (
            <span className="ml-auto whitespace-nowrap text-xs tabular-nums text-ink-subtle sm:order-2 sm:ml-0">
              {countLabel}
            </span>
          ) : null}
        </div>

        {error && !page ? (
          <LoadError error={error} onRetry={refetch} />
        ) : isPending ? (
          <p className="py-12 text-center text-sm text-ink-subtle">
            Loading people...
          </p>
        ) : people.length === 0 ? (
          <PeopleEmptyState
            narrowed={narrowed}
            query={query}
            onClear={() => setParams({}, { replace: true })}
            onAdd={addPerson}
          />
        ) : (
          <>
            <PeopleTable
              people={people}
              grouping={peopleGrouping(sort, searching, isPlaceholderData)}
              birthOnly={sort === "birth" && !searching}
            />
            <LoadMore more={more} />
          </>
        )}
      </main>
    </>
  );
}
