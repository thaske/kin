import { Check, ChevronDown, X } from "lucide-react";
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "../../lib/utils";

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
}

interface DropdownProps<T extends string> {
  value: T;
  options: readonly DropdownOption<T>[];
  onChange: (value: T) => void;
  /** Accessible name and mobile sheet heading. */
  label: string;
  /** Quiet leading icon shown in the closed trigger. */
  icon?: ReactNode;
  align?: "left" | "right";
  size?: "sm" | "md";
  /** Highlights the trigger when a non-default filter is active. */
  active?: boolean;
  disabled?: boolean;
  className?: string;
}

function moveHighlight(
  key: string,
  current: number,
  count: number,
): number | null {
  if (key === "ArrowDown") return (current + 1) % count;
  if (key === "ArrowUp") return (current - 1 + count) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return null;
}

function handleDropdownKey<T extends string>(
  e: ReactKeyboardEvent,
  state: {
    open: boolean;
    disabled: boolean;
    highlighted: number;
    selectedIndex: number;
    options: readonly DropdownOption<T>[];
    onOpen: (index: number) => void;
    onHighlight: (index: number) => void;
    onChoose: (value: T) => void;
    onClose: () => void;
  },
) {
  if (state.disabled || state.options.length === 0) return;
  if (!state.open) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      state.onOpen(state.selectedIndex);
    }
    return;
  }
  const moved = moveHighlight(e.key, state.highlighted, state.options.length);
  if (moved !== null) {
    e.preventDefault();
    state.onHighlight(moved);
    return;
  }
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    const option = state.options[state.highlighted];
    if (option) state.onChoose(option.value);
  } else if (e.key === "Tab") {
    state.onClose();
  }
}

function DropdownMenu<T extends string>({
  listId,
  label,
  value,
  options,
  highlighted,
  align,
  onHighlight,
  onChoose,
  onClose,
  onKeyDown,
}: {
  listId: string;
  label: string;
  value: T;
  options: readonly DropdownOption<T>[];
  highlighted: number;
  align: "left" | "right";
  onHighlight: (index: number) => void;
  onChoose: (value: T) => void;
  onClose: () => void;
  onKeyDown: (e: ReactKeyboardEvent) => void;
}) {
  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-black/35 backdrop-blur-[1px] sm:hidden"
      />
      <div
        id={listId}
        role="listbox"
        aria-label={label}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-surface pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 overlay-depth",
          "sm:absolute sm:inset-x-auto sm:bottom-auto sm:top-full sm:z-30 sm:mt-1.5 sm:min-w-44 sm:max-w-[calc(100vw-2rem)] sm:rounded-xl sm:border sm:border-line-strong/80 sm:p-1 sm:float-depth",
          align === "right" ? "sm:right-0" : "sm:left-0",
        )}
      >
        <div className="mb-1 flex flex-col items-center sm:hidden">
          <div className="mb-2 h-1 w-9 rounded-full bg-line-bold" />
          <div className="flex w-full items-center justify-between px-4 pb-1">
            <span className="text-xs font-semibold text-ink-subtle">
              {label}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="-mr-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-ink-subtle hover:bg-hover hover:text-ink"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="max-h-[60vh] space-y-1 overflow-y-auto px-2 sm:max-h-72 sm:space-y-0.5 sm:px-0">
          {options.map((option, index) => {
            const isSelected = option.value === value;
            const isHighlighted = index === highlighted;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => onHighlight(index)}
                onClick={() => onChoose(option.value)}
                className={cn(
                  "flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] transition-colors",
                  "sm:min-h-0 sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-sm",
                  isSelected
                    ? "bg-leaf-wash font-medium text-leaf-dark"
                    : isHighlighted
                      ? "bg-hover text-ink"
                      : "text-ink-soft hover:bg-hover hover:text-ink",
                )}
              >
                <span className="truncate">{option.label}</span>
                {isSelected ? (
                  <Check className="h-4 w-4 shrink-0 text-leaf sm:h-3.5 sm:w-3.5" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}

/**
 * Compact menu picker: opens as a popover on desktop and as a bottom sheet on
 * narrow viewports so touch targets stay easy to reach without clipping.
 */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  label,
  icon,
  align = "left",
  size = "md",
  active = false,
  disabled = false,
  className,
}: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function openMenu(index = selectedIndex) {
    if (disabled || options.length === 0) return;
    setHighlighted(index);
    setOpen(true);
  }

  function choose(next: T) {
    setOpen(false);
    if (next !== value) onChange(next);
    triggerRef.current?.focus();
  }

  const handleKeyDown = (e: ReactKeyboardEvent) =>
    handleDropdownKey(e, {
      open,
      disabled,
      highlighted,
      selectedIndex,
      options,
      onOpen: openMenu,
      onHighlight: setHighlighted,
      onChoose: choose,
      onClose: () => setOpen(false),
    });

  return (
    <div ref={rootRef} className={cn("relative inline-block", className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
        className={cn(
          "inline-flex cursor-pointer items-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf/30 disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm" ? "h-7 px-2 text-xs" : "h-9 px-2.5 text-sm",
          active
            ? "bg-leaf-wash text-leaf-dark ring-1 ring-inset ring-leaf-line/70 hover:bg-leaf-wash"
            : open
              ? "bg-hover text-ink"
              : "text-ink-muted hover:bg-hover hover:text-ink",
        )}
      >
        {icon ? (
          <span
            aria-hidden="true"
            className={cn("shrink-0", active ? "text-leaf" : "text-ink-subtle")}
          >
            {icon}
          </span>
        ) : null}
        <span>{selected?.label ?? ""}</span>
        <ChevronDown
          className={cn(
            "shrink-0 text-ink-subtle transition-transform duration-150",
            size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <DropdownMenu
          listId={listId}
          label={label}
          value={value}
          options={options}
          highlighted={highlighted}
          align={align}
          onHighlight={setHighlighted}
          onChoose={choose}
          onClose={() => setOpen(false)}
          onKeyDown={handleKeyDown}
        />
      ) : null}
    </div>
  );
}
