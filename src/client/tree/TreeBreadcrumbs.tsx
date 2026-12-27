import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  MoreHorizontal,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TreePerson } from "../../shared/types";
import { Avatar } from "../components/ui/primitives";
import { cn, fullName } from "../lib/utils";
import type { TreeFocusHistory } from "./state";

interface ResolvedCrumb {
  historyIndex: number;
  person: TreePerson;
}

function getVisibleWindow(
  total: number,
  activeIndex: number,
  maxVisible: number,
): { start: number; end: number } {
  if (total <= maxVisible) return { start: 0, end: total };
  const preferredStart = Math.max(0, activeIndex - (maxVisible - 2));
  const start = Math.min(preferredStart, total - maxVisible);
  return { start, end: start + maxVisible };
}

function useMaxVisibleCrumbs(inspectorOpen: boolean): number {
  const [maxVisible, setMaxVisible] = useState(5);

  useEffect(() => {
    const update = () => {
      const available = window.innerWidth - (inspectorOpen ? 440 : 40);
      if (available < 520) setMaxVisible(2);
      else if (available < 720) setMaxVisible(3);
      else if (available < 960) setMaxVisible(4);
      else setMaxVisible(5);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [inspectorOpen]);

  return maxVisible;
}

function CrumbItem({
  crumb,
  isCurrent,
  isForward,
  onJump,
}: {
  crumb: ResolvedCrumb;
  isCurrent: boolean;
  isForward: boolean;
  onJump: (index: number) => void;
}) {
  const name = fullName(crumb.person);

  if (isCurrent) {
    return (
      <span
        aria-current="location"
        title={name}
        className="inline-flex items-center gap-1.5 rounded-xl bg-leaf-fill-dark px-2 py-1 text-xs font-medium text-white shadow-2xs"
      >
        <Avatar
          person={crumb.person}
          className="h-4 w-4 rounded-sm text-[8px] ring-1 ring-white/25"
        />
        <span className="max-w-[120px] truncate">{name}</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onJump(crumb.historyIndex)}
      title={`Jump to ${name}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xl px-2 py-1 text-xs transition-colors cursor-pointer",
        isForward
          ? "text-ink-subtle opacity-75 hover:bg-hover hover:text-ink hover:opacity-100"
          : "text-ink-soft hover:bg-hover hover:text-ink",
      )}
    >
      <Avatar person={crumb.person} className="h-4 w-4 rounded-sm text-[8px]" />
      <span className="max-w-[116px] truncate">{name}</span>
    </button>
  );
}

function OverflowMenu({
  crumbs,
  activeIndex,
  onJump,
}: {
  crumbs: ResolvedCrumb[];
  activeIndex: number;
  onJump: (index: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Show earlier focus history"
        title="More focus history"
        className={cn(
          "inline-flex h-6 w-6 items-center justify-center rounded-lg text-ink-muted transition-colors cursor-pointer",
          open
            ? "bg-leaf-wash text-leaf-dark"
            : "hover:bg-hover hover:text-ink",
        )}
      >
        <MoreHorizontal className="h-3.5 w-3.5" />
      </button>

      {open ? (
        <div className="absolute bottom-full left-0 mb-2 w-56 rounded-xl border border-line-strong bg-surface/95 backdrop-blur-md p-1.5 shadow-xl">
          <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
            Focus History
          </div>
          <ul className="max-h-56 overflow-y-auto space-y-0.5">
            {crumbs.map((crumb) => {
              const name = fullName(crumb.person);
              const isForward = crumb.historyIndex > activeIndex;
              return (
                <li key={`${crumb.historyIndex}-${crumb.person.id}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onJump(crumb.historyIndex);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors cursor-pointer hover:bg-hover",
                      isForward ? "text-ink-subtle" : "text-ink",
                    )}
                  >
                    <Avatar
                      person={crumb.person}
                      className="h-5 w-5 shrink-0 rounded-sm text-[9px]"
                    />
                    <span className="truncate">{name}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function TreeBreadcrumbs({
  history,
  peopleById,
  inspectorOpen,
  onBack,
  onForward,
  onJump,
}: {
  history: TreeFocusHistory | null;
  peopleById: Map<number, TreePerson>;
  inspectorOpen: boolean;
  onBack: () => void;
  onForward: () => void;
  onJump: (index: number) => void;
}) {
  const maxVisible = useMaxVisibleCrumbs(inspectorOpen);

  const resolved = useMemo<ResolvedCrumb[]>(() => {
    if (!history) return [];
    const items: ResolvedCrumb[] = [];
    for (let i = 0; i < history.entries.length; i++) {
      const person = peopleById.get(history.entries[i].focusId);
      if (person) items.push({ historyIndex: i, person });
    }
    return items;
  }, [history, peopleById]);

  if (!history || resolved.length < 2) return null;

  const canGoBack = history.index > 0;
  const canGoForward = history.index < history.entries.length - 1;
  const activePos = resolved.findIndex((c) => c.historyIndex === history.index);
  const { start, end } = getVisibleWindow(
    resolved.length,
    activePos >= 0 ? activePos : resolved.length - 1,
    maxVisible,
  );
  const overflowCrumbs = [...resolved.slice(0, start), ...resolved.slice(end)];
  const visibleCrumbs = resolved.slice(start, end);

  return (
    <nav
      aria-label="Tree focus history"
      className={cn(
        "fixed bottom-[58px] left-4 z-30 flex items-center gap-1 rounded-2xl border border-line-strong bg-surface/92 backdrop-blur-md p-1 shadow-lg transition-all duration-200",
        inspectorOpen
          ? "max-w-[calc(100vw-434px)] max-xl:bottom-[118px]"
          : "max-w-[calc(100vw-32px)] max-md:bottom-[118px]",
      )}
    >
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          onClick={onBack}
          disabled={!canGoBack}
          aria-label="Previous focus person"
          title="Back (Alt+←)"
          className={cn(
            "inline-flex h-6 w-6 items-center justify-center rounded-lg transition-colors",
            canGoBack
              ? "text-ink-soft hover:bg-hover hover:text-ink cursor-pointer"
              : "text-line-bold cursor-not-allowed",
          )}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onForward}
          disabled={!canGoForward}
          aria-label="Next focus person"
          title="Forward (Alt+→)"
          className={cn(
            "inline-flex h-6 w-6 items-center justify-center rounded-lg transition-colors",
            canGoForward
              ? "text-ink-soft hover:bg-hover hover:text-ink cursor-pointer"
              : "text-line-bold cursor-not-allowed",
          )}
        >
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="h-4 w-px bg-line mx-0.5 shrink-0" />

      <div className="flex items-center gap-0.5 min-w-0">
        {overflowCrumbs.length > 0 ? (
          <>
            <OverflowMenu
              crumbs={overflowCrumbs}
              activeIndex={history.index}
              onJump={onJump}
            />
            <ChevronRight className="h-3 w-3 shrink-0 text-line-bold" />
          </>
        ) : null}

        {visibleCrumbs.map((crumb, idx) => (
          <div
            key={`${crumb.historyIndex}-${crumb.person.id}`}
            className="flex items-center gap-0.5 shrink-0"
          >
            {idx > 0 ? (
              <ChevronRight className="h-3 w-3 shrink-0 text-line-bold" />
            ) : null}
            <CrumbItem
              crumb={crumb}
              isCurrent={crumb.historyIndex === history.index}
              isForward={crumb.historyIndex > history.index}
              onJump={onJump}
            />
          </div>
        ))}
      </div>
    </nav>
  );
}
