import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Plus, Search, X } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { PersonSummary } from "../../shared/types";
import { api } from "../api";
import { cn, formatLifespan, fullName } from "../lib/utils";
import { Avatar, Button, Input } from "./ui/primitives";

const MAX_RESULTS = 8;

function SearchField({
  spotlight,
  ...props
}: ComponentProps<"input"> & { spotlight: boolean }) {
  if (!spotlight) return <Input {...props} />;
  return (
    <div className="flex items-center gap-3 px-4">
      <Search className="h-5 w-5 shrink-0 text-ink-subtle" />
      <input
        {...props}
        className="h-14 min-w-0 flex-1 bg-transparent text-xl text-ink outline-none placeholder:text-ink-faint"
      />
    </div>
  );
}

function PersonSummaryLine({ person }: { person: PersonSummary }) {
  return (
    <>
      <Avatar person={person} size="sm" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-ink">
          {fullName(person)}
          {person.aliases.length ? (
            <span className="font-normal text-ink-subtle">
              {` (${person.aliases.join(", ")})`}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-xs text-ink-subtle">
          {formatLifespan(person.birth_date, person.death_date)}
        </span>
      </span>
    </>
  );
}

function emptyMessage(query: string, isPending: boolean, error: Error | null) {
  if (error) return error.message;
  if (isPending) return "Loading...";
  return query ? `No one matches "${query}".` : "No one to choose from yet.";
}

/** A search box over everyone in the tree: type, arrow keys, Enter. */
export function PersonSearch({
  onPick,
  excludeIds = [],
  placeholder = "Search by name or alias...",
  autoFocus = false,
  spotlight = false,
  renderActions,
}: {
  onPick: (person: PersonSummary) => void;
  excludeIds?: number[];
  placeholder?: string;
  autoFocus?: boolean;
  /** One large, frameless field, with results only once something is typed. */
  spotlight?: boolean;
  renderActions?: (person: PersonSummary) => ReactNode;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const idle = spotlight && !query.trim();
  const search = { q: query.trim(), exclude: excludeIds, limit: MAX_RESULTS };
  const { data, isPending, isPlaceholderData, error, refetch } = useQuery({
    queryKey: ["people", "search", search],
    queryFn: ({ signal }) => api.listPeople(search, signal),
    enabled: !idle,
    // Results stay up while the next ones load.
    placeholderData: keepPreviousData,
  });
  const matches = idle
    ? []
    : (data?.items ?? []).filter((p) => !excludeIds.includes(p.id));
  const active = Math.min(activeIndex, matches.length - 1);

  function pick(person: PersonSummary) {
    setQuery("");
    setActiveIndex(0);
    onPick(person);
  }

  function moveActive(step: number) {
    if (matches.length === 0) return;
    setActiveIndex((active + step + matches.length) % matches.length);
  }

  async function pickActive() {
    if (idle) return;
    if (!isPending && !isPlaceholderData) {
      if (matches[active]) pick(matches[active]);
      return;
    }
    // Enter came before the results: wait for them, not for what they replace.
    const { data: fresh } = await refetch({ cancelRefetch: false });
    if (fresh?.items[0]) pick(fresh.items[0]);
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      moveActive(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      // Never submit a surrounding form from the search box.
      e.preventDefault();
      void pickActive();
    }
  }

  const inputProps: ComponentProps<"input"> = {
    role: "combobox",
    "aria-label": placeholder,
    "aria-expanded": matches.length > 0,
    "aria-controls": listId,
    "aria-activedescendant": matches[active]
      ? `${listId}-${matches[active].id}`
      : undefined,
    autoComplete: "off",
    autoFocus,
    value: query,
    onChange: (e) => {
      setQuery(e.target.value);
      setActiveIndex(0);
    },
    onKeyDown: handleKeyDown,
    placeholder,
  };

  return (
    <div className={cn(!spotlight && "space-y-1.5")}>
      <SearchField spotlight={spotlight} {...inputProps} />
      {idle ? null : matches.length === 0 ? (
        <p
          className={cn(
            "text-ink-subtle",
            spotlight
              ? "border-t border-line px-4 py-4 text-sm"
              : "px-1 py-2 text-xs",
          )}
        >
          {emptyMessage(query, isPending, error)}
        </p>
      ) : (
        <div
          id={listId}
          role="listbox"
          className={cn(
            "space-y-0.5 overflow-y-auto",
            spotlight
              ? "max-h-[min(25rem,60vh)] border-t border-line p-2"
              : "max-h-64 sm:max-h-[clamp(6rem,calc(100dvh-var(--popover-top,0px)-5rem),16rem)]",
          )}
        >
          {matches.map((person, index) => (
            <div
              key={person.id}
              className={cn(
                "flex items-center gap-1 rounded-lg pr-2",
                index === active && "bg-leaf-wash",
              )}
            >
              <button
                type="button"
                id={`${listId}-${person.id}`}
                role="option"
                aria-selected={index === active}
                tabIndex={-1}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => pick(person)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2 py-1.5 text-left"
              >
                <PersonSummaryLine person={person} />
              </button>
              {renderActions?.(person)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const POPOVER_WIDTH = 288;
const VIEWPORT_MARGIN = 12;

function PersonSearchPopover({
  anchorRef,
  popoverRef,
  onClose,
  children,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  popoverRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    function update() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      const maxLeft = Math.max(
        VIEWPORT_MARGIN,
        window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN,
      );
      setPos({
        top: rect.bottom + 6,
        left: Math.min(Math.max(VIEWPORT_MARGIN, rect.left), maxLeft),
      });
    }
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchorRef]);

  return createPortal(
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] sm:hidden"
      />
      <div
        ref={popoverRef}
        style={
          pos
            ? {
                ["--popover-top" as string]: `${pos.top}px`,
                ["--popover-left" as string]: `${pos.left}px`,
              }
            : undefined
        }
        className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-surface p-3 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-[var(--popover-left)] sm:top-[var(--popover-top)] sm:w-72 sm:rounded-xl sm:border sm:border-line-strong sm:p-2 sm:shadow-lg"
      >
        <div className="mb-2 flex items-center justify-between sm:hidden">
          <span className="text-xs font-semibold text-ink-subtle">
            Add person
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
        {children}
      </div>
    </>,
    document.body,
  );
}

function AddPersonButton({
  adding,
  popover,
  buttonRef,
  onToggle,
  onClose,
  searchBox,
}: {
  adding: boolean;
  popover: boolean;
  buttonRef: RefObject<HTMLButtonElement | null>;
  onToggle: () => void;
  onClose: () => void;
  searchBox: ReactNode;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!popover || !adding) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        onClose();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [popover, adding, onClose]);

  return (
    <div ref={rootRef} className="inline-flex first:-ml-3">
      <Button
        ref={buttonRef}
        variant="ghost"
        size="sm"
        className="rounded-full"
        aria-expanded={adding}
        onClick={onToggle}
      >
        {adding ? (
          <X className="h-3.5 w-3.5" />
        ) : (
          <Plus className="h-3.5 w-3.5" />
        )}
        {adding ? "Cancel" : "Add person"}
      </Button>
      {popover && adding ? (
        <PersonSearchPopover
          anchorRef={buttonRef}
          popoverRef={popoverRef}
          onClose={onClose}
        >
          {searchBox}
        </PersonSearchPopover>
      ) : null}
    </div>
  );
}

/** Picks one person, or several when `multiple` is set. */
export function PersonPicker({
  value,
  onChange,
  multiple = false,
  excludeIds = [],
  linkToProfile = false,
  popover = false,
}: {
  value: number[];
  onChange: (ids: number[]) => void;
  multiple?: boolean;
  excludeIds?: number[];
  linkToProfile?: boolean;
  /** Opens the add-person search as a floating dropdown instead of inline. */
  popover?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const { data } = useQuery({
    queryKey: ["people", "ids", value],
    queryFn: ({ signal }) => api.listPeople({ ids: value }, signal),
    enabled: value.length > 0,
    placeholderData: keepPreviousData,
  });
  const selected = (data?.items ?? []).filter((p) => value.includes(p.id));

  function stopAdding() {
    setAdding(false);
    addButton.current?.focus();
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (!adding || e.key !== "Escape") return;
    // Close only the search, not a dialog around it.
    e.preventDefault();
    e.stopPropagation();
    stopAdding();
  }

  const searchBox = (
    <PersonSearch
      autoFocus={multiple}
      excludeIds={[...excludeIds, ...value]}
      onPick={(p) => {
        onChange(multiple ? [...value, p.id] : [p.id]);
        if (multiple) stopAdding();
      }}
    />
  );

  const showInline = !popover && (multiple ? adding : value.length === 0);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: catches Escape from the search box inside
    <div className="space-y-2" onKeyDown={handleKeyDown}>
      {selected.length > 0 || multiple ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {selected.map((person) => (
            <PersonChip
              key={person.id}
              person={person}
              linkToProfile={linkToProfile}
              onRemove={() => onChange(value.filter((id) => id !== person.id))}
            />
          ))}
          {multiple ? (
            <AddPersonButton
              adding={adding}
              popover={popover}
              buttonRef={addButton}
              onToggle={() => setAdding(!adding)}
              onClose={stopAdding}
              searchBox={searchBox}
            />
          ) : null}
        </div>
      ) : null}
      {showInline ? (
        <div className={cn(multiple && "max-w-sm")}>{searchBox}</div>
      ) : null}
    </div>
  );
}

function PersonChip({
  person,
  onRemove,
  linkToProfile = false,
}: {
  person: PersonSummary;
  onRemove: () => void;
  linkToProfile?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full bg-hover pr-2 text-sm font-medium text-ink",
        !linkToProfile && "py-1 pl-1",
      )}
    >
      {linkToProfile ? (
        <Link
          to={`/people/${person.slug}`}
          className="group inline-flex items-center gap-2 rounded-l-full py-1 pl-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
        >
          <Avatar person={person} size="sm" className="h-6 w-6" />
          <span className="underline-offset-2 group-hover:underline">
            {fullName(person)}
          </span>
        </Link>
      ) : (
        <>
          <Avatar person={person} size="sm" className="h-6 w-6" />
          <span>{fullName(person)}</span>
        </>
      )}
      <button
        type="button"
        aria-label={`Remove ${fullName(person)}`}
        onClick={onRemove}
        className="cursor-pointer rounded-full p-0.5 text-ink-subtle transition-colors hover:bg-danger-wash hover:text-danger"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
