import { Check, ChevronDown, X } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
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
  /** "ghost" for toolbar filters/sorts and inline pickers; "field" for form inputs. */
  variant?: "ghost" | "field";
  /** Highlights the trigger when a non-default filter is active. */
  active?: boolean;
  disabled?: boolean;
  className?: string;
}

const VIEWPORT_MARGIN = 12;
const MENU_GAP = 6;
const MIN_MENU_WIDTH = 176;
const MAX_MENU_HEIGHT = 288;

interface MenuPosition {
  placement: "bottom" | "top";
  horizontal: "left" | "right";
  style: CSSProperties;
}

function computeMenuPosition(
  rect: DOMRect,
  align: "left" | "right",
  variant: "ghost" | "field",
): MenuPosition {
  const spaceBelow =
    window.innerHeight - rect.bottom - VIEWPORT_MARGIN - MENU_GAP;
  const spaceAbove = rect.top - VIEWPORT_MARGIN - MENU_GAP;
  const placement =
    spaceBelow < 220 && spaceAbove > spaceBelow ? "top" : "bottom";
  const maxHeight = Math.max(
    96,
    Math.min(MAX_MENU_HEIGHT, placement === "top" ? spaceAbove : spaceBelow),
  );
  const minWidth =
    variant === "field"
      ? Math.min(
          Math.max(rect.width, MIN_MENU_WIDTH),
          window.innerWidth - VIEWPORT_MARGIN * 2,
        )
      : MIN_MENU_WIDTH;

  const horizontal: "left" | "right" = variant === "field" ? "left" : align;

  const vars: Record<string, string> = {
    "--dd-min-w": `${Math.round(minWidth)}px`,
    "--dd-max-h": `${Math.round(maxHeight)}px`,
  };

  if (placement === "top") {
    vars["--dd-bottom"] =
      `${Math.round(window.innerHeight - rect.top + MENU_GAP)}px`;
  } else {
    vars["--dd-top"] = `${Math.round(rect.bottom + MENU_GAP)}px`;
  }

  if (horizontal === "right") {
    const right = Math.max(
      VIEWPORT_MARGIN,
      Math.min(
        window.innerWidth - rect.right,
        window.innerWidth - minWidth - VIEWPORT_MARGIN,
      ),
    );
    vars["--dd-right"] = `${Math.round(right)}px`;
  } else {
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(rect.left, window.innerWidth - minWidth - VIEWPORT_MARGIN),
    );
    vars["--dd-left"] = `${Math.round(left)}px`;
  }

  return { placement, horizontal, style: vars as CSSProperties };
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
  variant,
  anchorRef,
  menuRef,
  portalTarget,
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
  variant: "ghost" | "field";
  anchorRef: RefObject<HTMLButtonElement | null>;
  menuRef: RefObject<HTMLDivElement | null>;
  portalTarget: Element;
  onHighlight: (index: number) => void;
  onChoose: (value: T) => void;
  onClose: () => void;
  onKeyDown: (e: ReactKeyboardEvent) => void;
}) {
  const [pos, setPos] = useState<MenuPosition | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useLayoutEffect(() => {
    function update() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPos(computeMenuPosition(rect, align, variant));
    }
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchorRef, align, variant]);

  useEffect(() => {
    optionRefs.current[highlighted]?.scrollIntoView({ block: "nearest" });
  }, [highlighted]);

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: stop synthetic clicks in portals from activating enclosing form labels
    // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard interaction is handled on the listbox/trigger
    <div onClick={(e) => e.stopPropagation()}>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] sm:hidden"
      />
      <div
        ref={menuRef}
        id={listId}
        role="listbox"
        aria-label={label}
        tabIndex={-1}
        style={pos?.style}
        onKeyDown={onKeyDown}
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-float pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 overlay-depth",
          "sm:min-w-[var(--dd-min-w)] sm:max-w-[calc(100vw-1.5rem)] sm:rounded-xl sm:border sm:border-line-strong/80 sm:p-1 sm:float-depth",
          pos?.placement === "top"
            ? "sm:bottom-[var(--dd-bottom)] sm:top-auto"
            : "sm:top-[var(--dd-top)] sm:bottom-auto",
          pos?.horizontal === "right"
            ? "sm:right-[var(--dd-right)] sm:left-auto"
            : "sm:left-[var(--dd-left)] sm:right-auto",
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

        <div className="max-h-[60vh] space-y-1 overflow-y-auto px-2 sm:max-h-[var(--dd-max-h,18rem)] sm:space-y-0.5 sm:px-0">
          {options.map((option, index) => {
            const isSelected = option.value === value;
            const isHighlighted = index === highlighted;
            return (
              <button
                key={option.value}
                ref={(el) => {
                  optionRefs.current[index] = el;
                }}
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
    </div>,
    portalTarget,
  );
}

function triggerClassName({
  variant,
  size,
  active,
  open,
}: {
  variant: "ghost" | "field";
  size: "sm" | "md";
  active: boolean;
  open: boolean;
}): string {
  if (variant === "field") {
    return cn(
      "flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border bg-control px-3 py-2 text-left text-sm text-ink btn-depth-outline transition-colors hover:bg-control-hover focus-visible:border-leaf focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf/15 disabled:cursor-not-allowed disabled:opacity-50",
      open ? "border-leaf ring-2 ring-leaf/15" : "border-line-strong",
    );
  }
  return cn(
    "inline-flex cursor-pointer items-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf/30 disabled:cursor-not-allowed disabled:opacity-50",
    size === "sm" ? "h-7 px-2 text-xs" : "h-9 px-2.5 text-sm",
    active
      ? "bg-leaf-wash text-leaf-dark ring-1 ring-inset ring-leaf-line/70 hover:bg-leaf-wash"
      : open
        ? "bg-hover text-ink"
        : "text-ink-muted hover:bg-hover hover:text-ink",
  );
}

function useDropdownDismiss(
  open: boolean,
  refs: {
    root: RefObject<HTMLDivElement | null>;
    menu: RefObject<HTMLDivElement | null>;
    trigger: RefObject<HTMLButtonElement | null>;
  },
  onClose: () => void,
) {
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (
        !refs.root.current?.contains(target) &&
        !refs.menu.current?.contains(target)
      ) {
        onClose();
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      // Close only this menu, not an enclosing dialog or sheet.
      e.preventDefault();
      e.stopPropagation();
      onClose();
      refs.trigger.current?.focus();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, refs.root, refs.menu, refs.trigger, onClose]);
}

/**
 * Menu picker: opens as a popover on desktop and as a bottom sheet on narrow
 * viewports so touch targets stay easy to reach without clipping.
 */
export function Dropdown<T extends string>({
  value,
  options,
  onChange,
  label,
  icon,
  align = "left",
  size = "md",
  variant = "ghost",
  active = false,
  disabled = false,
  className,
}: DropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value),
  );
  const selected = options[selectedIndex];

  useDropdownDismiss(
    open,
    { root: rootRef, menu: menuRef, trigger: triggerRef },
    () => setOpen(false),
  );

  function openMenu(index = selectedIndex) {
    if (disabled || options.length === 0) return;
    setHighlighted(index);
    setOpen(true);
  }

  function choose(next: T) {
    setOpen(false);
    if (next !== value) {
      onChange(next);
      // Notify enclosing ModalShell dirty tracking just like a native control.
      triggerRef.current?.dispatchEvent(new Event("input", { bubbles: true }));
    }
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

  const portalTarget =
    open && typeof document !== "undefined"
      ? (rootRef.current?.closest("dialog[open]") ?? document.body)
      : null;

  return (
    <div
      ref={rootRef}
      className={cn(
        variant === "field" ? "relative block w-full" : "relative inline-block",
        className,
      )}
    >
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
        className={triggerClassName({ variant, size, active, open })}
      >
        {icon ? (
          <span
            aria-hidden="true"
            className={cn("shrink-0", active ? "text-leaf" : "text-ink-subtle")}
          >
            {icon}
          </span>
        ) : null}
        <span className={variant === "field" ? "min-w-0 truncate" : undefined}>
          {selected?.label ?? ""}
        </span>
        <ChevronDown
          className={cn(
            "shrink-0 text-ink-subtle transition-transform duration-150",
            variant === "ghost" && size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4",
            open && "rotate-180",
          )}
        />
      </button>

      {open && portalTarget ? (
        <DropdownMenu
          listId={listId}
          label={label}
          value={value}
          options={options}
          highlighted={highlighted}
          align={align}
          variant={variant}
          anchorRef={triggerRef}
          menuRef={menuRef}
          portalTarget={portalTarget}
          onHighlight={setHighlighted}
          onChoose={choose}
          onClose={() => setOpen(false)}
          onKeyDown={handleKeyDown}
        />
      ) : null}
    </div>
  );
}
