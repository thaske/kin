import {
  ArrowLeft,
  FilePlus2,
  HelpCircle,
  Home,
  Leaf,
  Lightbulb,
  Maximize2,
  Minus,
  Plus,
  UserPlus,
} from "lucide-react";
import { useState } from "react";
import { Button } from "../components/ui/primitives";
import { cn } from "../lib/utils";

interface HypothesesEntry {
  open: number;
  error: Error | null;
  /** Opens the list, or loads it again after an error. */
  onOpen: () => void;
}

function hypothesesLabel({ open, error }: HypothesesEntry) {
  if (error) return "Retry loading hypotheses";
  return open ? `Hypotheses, ${open} open` : "Hypotheses";
}

/** Phones get one short row in place of the trays below; a pinch zooms. */
export function MobileTreeBar({
  onBack,
  onHome,
  onFit,
  hypotheses,
}: {
  hypotheses: HypothesesEntry;
  onBack?: () => void;
  onHome?: () => void;
  onFit: () => void;
}) {
  const buttons = [
    { label: "Previous focus person", icon: ArrowLeft, onClick: onBack },
    { label: "Reset to home person", icon: Home, onClick: onHome },
    { label: "Fit to view", icon: Maximize2, onClick: onFit },
  ];
  return (
    <div className="fixed bottom-4 left-4 z-30 flex md:hidden rounded-2xl border border-line-strong bg-surface/92 p-0.5 shadow-lg backdrop-blur-md">
      {buttons.map(({ label, icon: Icon, onClick }) =>
        onClick ? (
          <Button
            key={label}
            variant="ghost"
            size="icon"
            className="h-10 w-11 rounded-xl"
            onClick={onClick}
            aria-label={label}
          >
            <Icon className="h-4 w-4" />
          </Button>
        ) : null,
      )}
      <Button
        variant="ghost"
        className="h-10 min-w-11 justify-center gap-1 rounded-xl px-2 text-xs"
        onClick={hypotheses.onOpen}
        aria-label={hypothesesLabel(hypotheses)}
      >
        <Lightbulb className="h-4 w-4" />
        {hypotheses.open ? (
          <span className="font-semibold tabular-nums">{hypotheses.open}</span>
        ) : null}
      </Button>
    </div>
  );
}

/** Bottom-left: how much of the tree is showing, Home, and the legend. */
export function TreeStatusTray({
  visibleCount,
  peopleCount,
  inspectorOpen,
  onHome,
  hypotheses,
}: {
  hypotheses: HypothesesEntry;
  visibleCount: number;
  peopleCount: number;
  inspectorOpen: boolean;
  onHome?: () => void;
}) {
  const [legendOpen, setLegendOpen] = useState(false);

  return (
    <div
      className={cn(
        "fixed bottom-4 left-4 z-30 flex items-end gap-2 max-md:hidden",
        // Sits above the controls wherever the two do not fit side by side.
        inspectorOpen && "max-xl:bottom-16",
      )}
    >
      <div className="relative">
        {legendOpen ? (
          <div className="absolute bottom-full left-0 mb-2 w-60 rounded-xl border border-line-strong bg-surface/95 backdrop-blur-md p-3 text-xs text-ink-soft shadow-xl space-y-2">
            <div className="font-semibold text-ink">Tree Legend</div>
            <div className="flex items-center gap-2">
              <span className="h-0.5 w-6 bg-ink-subtle inline-block" />
              <span>Biological parent–child</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-0.5 w-6 border-t-2 border-dashed border-ink-subtle inline-block" />
              <span>Unspecified, adoptive or step</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-0.5 w-6 bg-union inline-block" />
              <span>Married</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-0.5 w-6 border-t-2 border-dashed border-union inline-block" />
              <span>Partner</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-6 border-t-[3px] border-dotted border-status-researching" />
              <span>Hypothesis</span>
            </div>
            <div className="flex items-center gap-2">
              <svg
                viewBox="0 0 24 10"
                className="h-2.5 w-6 stroke-union"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path d="M0 5H24" />
                <path d="M8 10L12 0M12 10L16 0" strokeWidth={1.5} />
              </svg>
              <span>Divorced</span>
            </div>
            <div className="flex items-center gap-2">
              <Leaf className="h-3.5 w-3.5 text-leaf" />
              <span>Pending hints</span>
            </div>
          </div>
        ) : null}

        <div className="flex items-center gap-1 rounded-2xl border border-line-strong bg-surface/92 backdrop-blur-md px-2.5 py-1.5 shadow-lg text-xs text-ink-muted">
          <span className="font-medium text-ink tabular-nums">
            {visibleCount < peopleCount
              ? `${visibleCount} of ${peopleCount} shown`
              : `${peopleCount} ${peopleCount === 1 ? "person" : "people"}`}
          </span>
          {onHome ? (
            <>
              <span className="text-line-strong mx-1">|</span>
              <button
                type="button"
                onClick={onHome}
                className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 hover:bg-hover hover:text-ink cursor-pointer"
                title="Reset to home person"
              >
                <Home className="h-3.5 w-3.5" />
                <span>Home</span>
              </button>
            </>
          ) : null}
          <span className="text-line-strong mx-1">|</span>
          <button
            type="button"
            onClick={() => setLegendOpen((o) => !o)}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 hover:bg-hover hover:text-ink cursor-pointer"
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>Legend</span>
          </button>
          <span className="text-line-strong mx-1">|</span>
          <button
            type="button"
            onClick={hypotheses.onOpen}
            aria-label={hypothesesLabel(hypotheses)}
            title={hypotheses.error?.message ?? "Connections not yet proven"}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 hover:bg-hover hover:text-ink cursor-pointer"
          >
            <Lightbulb className="h-3.5 w-3.5" />
            {/* The tray has to fit beside the controls on a tablet. */}
            <span className="max-lg:hidden">
              {hypotheses.error ? "Retry hypotheses" : "Hypotheses"}
            </span>
            {hypotheses.open ? (
              <span className="font-semibold text-ink tabular-nums">
                {hypotheses.open}
              </span>
            ) : null}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Bottom-right: quick add buttons and zoom. */
export function TreeControls({
  scale,
  inspectorOpen,
  onAddNote,
  onAddPerson,
  onZoom,
  onFit,
}: {
  scale: number;
  inspectorOpen: boolean;
  onAddNote: () => void;
  onAddPerson: () => void;
  onZoom: (factor: number) => void;
  onFit: () => void;
}) {
  return (
    <div
      className={cn(
        "fixed bottom-4 z-30 flex items-center gap-2 transition-all duration-200 max-md:hidden",
        inspectorOpen ? "right-[418px]" : "right-4",
      )}
    >
      <div className="flex items-center gap-1 rounded-2xl border border-line-strong bg-surface/92 backdrop-blur-md p-1 shadow-lg">
        <Button
          variant="ghost"
          size="sm"
          className="h-6 rounded-xl px-2.5"
          onClick={onAddNote}
          title="Quick capture research note"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
          Note
        </Button>
        <Button
          variant="primary"
          size="sm"
          className="h-6 rounded-xl px-2.5"
          onClick={onAddPerson}
        >
          <UserPlus className="h-3.5 w-3.5" />
          Add Person
        </Button>
      </div>

      <div className="flex items-center gap-0.5 rounded-2xl border border-line-strong bg-surface/92 backdrop-blur-md p-1 shadow-lg">
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-7 rounded-xl"
          onClick={() => onZoom(0.82)}
          aria-label="Zoom out"
        >
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <button
          type="button"
          onClick={onFit}
          className="px-2 text-[11px] font-medium text-ink-muted hover:text-ink cursor-pointer tabular-nums"
          title="Fit tree to view"
        >
          {Math.round(scale * 100)}%
        </button>
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-7 rounded-xl"
          onClick={() => onZoom(1.22)}
          aria-label="Zoom in"
        >
          <Plus className="h-3.5 w-3.5" />
        </Button>
        <div className="h-4 w-px bg-line mx-0.5" />
        <Button
          variant="ghost"
          size="icon"
          className="h-6 w-7 rounded-xl"
          onClick={onFit}
          aria-label="Fit to view"
          title="Fit to view"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
