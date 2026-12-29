import { X } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/utils";

const DEFAULT_POPOVER_WIDTH = 288;
const VIEWPORT_MARGIN = 12;
const POPOVER_GAP = 6;

interface PopoverPos {
  placement: "bottom" | "top";
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxListHeight: number;
}

function computePopoverPos(rect: DOMRect, preferredWidth: number): PopoverPos {
  const spaceBelow =
    window.innerHeight - rect.bottom - VIEWPORT_MARGIN - POPOVER_GAP;
  const spaceAbove = rect.top - VIEWPORT_MARGIN - POPOVER_GAP;
  const placement =
    spaceBelow < 260 && spaceAbove > spaceBelow ? "top" : "bottom";
  const available = placement === "top" ? spaceAbove : spaceBelow;
  // Reserve room for the search input and popover padding (~64px).
  const maxListHeight = Math.max(96, Math.min(256, available - 64));
  const width = Math.min(
    preferredWidth,
    window.innerWidth - VIEWPORT_MARGIN * 2,
  );
  const maxLeft = Math.max(
    VIEWPORT_MARGIN,
    window.innerWidth - width - VIEWPORT_MARGIN,
  );
  const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.left), maxLeft);
  return placement === "top"
    ? {
        placement,
        bottom: window.innerHeight - rect.top + POPOVER_GAP,
        left,
        width,
        maxListHeight,
      }
    : {
        placement,
        top: rect.bottom + POPOVER_GAP,
        left,
        width,
        maxListHeight,
      };
}

/**
 * Floating search popover on desktop and bottom sheet on mobile. Portals into
 * an enclosing open `<dialog>` so it stays in the top layer without clipping.
 */
export function PickerPopover({
  anchorRef,
  rootRef,
  title,
  width = DEFAULT_POPOVER_WIDTH,
  onClose,
  children,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  rootRef: RefObject<HTMLElement | null>;
  title: string;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<PopoverPos | null>(null);

  useLayoutEffect(() => {
    function update() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPos(computePopoverPos(rect, width));
    }
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [anchorRef, width]);

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (
        !rootRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        onClose();
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [rootRef, onClose]);

  const portalTarget =
    anchorRef.current?.closest("dialog[open]") ?? document.body;

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: stop synthetic clicks in portals from activating enclosing form labels
    // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard interaction is handled inside the search box
    <div onClick={(e) => e.stopPropagation()}>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] sm:hidden"
      />
      <div
        ref={popoverRef}
        style={
          pos
            ? ({
                "--popover-top":
                  pos.top !== undefined ? `${pos.top}px` : undefined,
                "--popover-bottom":
                  pos.bottom !== undefined ? `${pos.bottom}px` : undefined,
                "--popover-left": `${pos.left}px`,
                "--popover-w": `${pos.width}px`,
                "--popover-max-h": `${pos.maxListHeight}px`,
              } as CSSProperties)
            : undefined
        }
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-float p-3 pb-[max(1rem,env(safe-area-inset-bottom))] overlay-depth sm:inset-x-auto sm:left-[var(--popover-left)] sm:w-[var(--popover-w)] sm:rounded-xl sm:border sm:border-line-strong/80 sm:p-2 sm:float-depth",
          pos?.placement === "top"
            ? "sm:bottom-[var(--popover-bottom)] sm:top-auto"
            : "sm:top-[var(--popover-top)] sm:bottom-auto",
        )}
      >
        <div className="mb-2 flex items-center justify-between sm:hidden">
          <span className="text-xs font-semibold text-ink-subtle">{title}</span>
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
    </div>,
    portalTarget,
  );
}
