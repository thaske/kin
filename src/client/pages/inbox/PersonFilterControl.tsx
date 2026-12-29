import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, User, X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { PersonSearch } from "../../components/PersonSearch";
import { Avatar } from "../../components/ui/primitives";
import { cn, fullName } from "../../lib/utils";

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

export function PersonFilterControl({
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
