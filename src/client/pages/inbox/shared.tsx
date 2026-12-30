import { useQuery } from "@tanstack/react-query";
import { ArrowUpDown, ChevronLeft, ListFilter, Search } from "lucide-react";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { isNotFound } from "../../api";
import { PersonPicker } from "../../components/PersonSearch";
import { Dropdown } from "../../components/ui/Dropdown";
import { Input, LoadError } from "../../components/ui/primitives";
import { cn } from "../../lib/utils";
import { PersonFilterControl } from "./PersonFilterControl";

export type DrilldownTransition = "to-detail" | "to-list" | null;

export function parsePositiveInt(raw: string | null): number | null {
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function parseTaggedIds(raw?: string | null): number[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** The date on the reader's own calendar, as YYYY-MM-DD. */
export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatListCount(
  total: number | undefined,
  singular: string,
  plural: string,
): string | null {
  if (!total) return null;
  return `${total} ${total === 1 ? singular : plural}`;
}

function isDesktopLayout(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(min-width: 1024px)").matches
  );
}

export function useMobileDrilldown(detailOpen: boolean) {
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

export function MobileDetailHeader({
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

export function InboxSplitLayout({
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

export function DetailFallback({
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
      {error ? (
        <p className="text-sm text-ink-soft">
          {isNotFound(error) ? missingText : error.message}
        </p>
      ) : null}
      {detailOpen && !error && loading ? (
        <p className="py-10 text-center text-sm text-ink-subtle">
          {loadingText}
        </p>
      ) : null}
    </>
  );
}

export function ListState({
  error,
  hasPage,
  isPending,
  loadingText,
  onRetry,
  children,
}: {
  error: Error | null;
  hasPage: boolean;
  isPending: boolean;
  loadingText: string;
  onRetry: () => void;
  children: ReactNode;
}) {
  if (error && !hasPage) return <LoadError error={error} onRetry={onRetry} />;
  if (isPending) {
    return (
      <div className="py-10 text-center text-sm text-ink-subtle">
        {loadingText}
      </div>
    );
  }
  return children;
}

export function TimeGroupHeader({ label }: { label: string }) {
  return (
    <div className="mb-1.5 border-b border-line-soft bg-surface/95 px-2.5 pb-1.5 pt-1 text-xs font-semibold tracking-wide text-ink-muted backdrop-blur-xs lg:sticky lg:top-0 lg:z-10">
      {label}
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
export function useSelection<T extends { id: number }>({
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

export function ListToolbar({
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

/** One key-value row in a record's front matter block. */
export function FrontMatterRow({
  label,
  align = "text",
  children,
}: {
  label: string;
  align?: "text" | "chips";
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-start gap-x-3">
      <dt
        className={cn(
          "text-[11px] font-medium text-ink-subtle",
          align === "chips" ? "leading-8" : "leading-5",
        )}
      >
        {label}
      </dt>
      <dd
        className={cn(
          "min-w-0 text-[13px]",
          align === "chips" ? "min-h-8" : "leading-5",
        )}
      >
        {children}
      </dd>
    </div>
  );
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

export function RecordPeople({
  ids,
  onChange,
}: {
  ids: number[];
  onChange: (ids: number[]) => void;
}) {
  return (
    <DetailRow title="People">
      <PersonPicker
        value={ids}
        onChange={onChange}
        multiple
        linkToProfile
        popover
      />
    </DetailRow>
  );
}
