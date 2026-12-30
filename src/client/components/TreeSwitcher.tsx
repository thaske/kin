import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Pencil, Plus, Trash2, X } from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { DEFAULT_TREE_SLUG, type TreeInfo } from "../../shared/types";
import { api } from "../api";
import { INLINE_ERROR } from "../lib/queryClient";
import { toastInfo } from "../lib/toast";
import { stripTreePrefix, treePath } from "../lib/trees";
import { cn } from "../lib/utils";
import { Button, Dialog, ErrorAlert, Field, Input } from "./ui/primitives";

const VIEWPORT_MARGIN = 12;
const MENU_GAP = 6;
const MIN_MENU_WIDTH = 224;

function computePopoverStyle(rect: DOMRect): CSSProperties {
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(rect.left, window.innerWidth - MIN_MENU_WIDTH - VIEWPORT_MARGIN),
  );
  const top = Math.round(rect.bottom + MENU_GAP);
  const maxHeight = Math.max(120, window.innerHeight - top - VIEWPORT_MARGIN);
  return {
    "--ts-left": `${Math.round(left)}px`,
    "--ts-top": `${top}px`,
    "--ts-max-h": `${Math.min(320, maxHeight)}px`,
  } as CSSProperties;
}

/** Destination path when switching to another tree from the current screen. */
function targetPathForTree(currentPathname: string, nextSlug: string): string {
  const sub = stripTreePrefix(currentPathname);
  if (sub === "/people") return treePath("/people", nextSlug);
  if (sub === "/archive") return treePath("/archive", nextSlug);
  return treePath("/", nextSlug);
}

function TreeSwitcherRow({
  tree,
  isSelected,
  managing,
  deleting,
  onSelect,
  onRename,
  onDelete,
}: {
  tree: TreeInfo;
  isSelected: boolean;
  managing: boolean;
  deleting: boolean;
  onSelect: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className={cn(
        "group relative flex min-h-11 items-center rounded-xl transition-colors sm:min-h-0 sm:rounded-lg",
        isSelected
          ? "bg-leaf-wash text-leaf-dark"
          : "text-ink-soft hover:bg-hover hover:text-ink",
      )}
    >
      <button
        type="button"
        role="menuitemradio"
        aria-checked={isSelected}
        onClick={onSelect}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-2.5 text-left text-[15px] focus-visible:outline-none sm:px-2.5 sm:py-1.5 sm:text-sm"
      >
        <Check
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            isSelected ? "text-leaf" : "opacity-0",
          )}
        />
        <span
          className={cn("min-w-0 flex-1 truncate", isSelected && "font-medium")}
        >
          {tree.name}
        </span>
      </button>

      {/* Resting count stays razor-straight; swaps to actions on hover or edit */}
      <div className="relative flex shrink-0 items-center pr-2.5 sm:pr-2">
        <span
          className={cn(
            "text-xs tabular-nums transition-opacity",
            isSelected ? "text-leaf-dark/70" : "text-ink-subtle",
            managing
              ? "pointer-events-none opacity-0"
              : "sm:group-hover:opacity-0 sm:group-focus-within:opacity-0",
          )}
        >
          {tree.person_count || "—"}
        </span>
        <div
          className={cn(
            "absolute right-1.5 flex items-center gap-0.5 transition-opacity",
            managing
              ? "opacity-100"
              : "pointer-events-none opacity-0 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100 sm:group-focus-within:pointer-events-auto sm:group-focus-within:opacity-100",
          )}
        >
          <button
            type="button"
            onClick={onRename}
            aria-label={`Rename ${tree.name}`}
            title={`Rename ${tree.name}`}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-surface/80 hover:text-ink"
          >
            <Pencil className="h-3 w-3" />
          </button>
          {!tree.is_default ? (
            <button
              type="button"
              disabled={deleting}
              onClick={onDelete}
              aria-label={`Delete ${tree.name}`}
              title={`Delete ${tree.name}`}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-ink-subtle hover:bg-danger-wash hover:text-danger disabled:opacity-50"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function TreeSwitcher({
  trees,
  activeSlug,
  compact = false,
  onNewTree,
  onRenameTree,
}: {
  trees: TreeInfo[];
  activeSlug: string;
  compact?: boolean;
  onNewTree: () => void;
  onRenameTree: (tree: TreeInfo) => void;
}) {
  const [open, setOpen] = useState(false);
  const [managing, setManaging] = useState(false);
  const [style, setStyle] = useState<CSSProperties | undefined>();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const deleteMutation = useMutation({
    mutationFn: (slug: string) => api.deleteTree(slug),
    onSuccess: (_data, deletedSlug) => {
      void queryClient.invalidateQueries({ queryKey: ["trees"] });
      toastInfo("Tree deleted");
      if (deletedSlug === activeSlug) {
        navigate("/", { replace: true });
      }
    },
  });

  useLayoutEffect(() => {
    if (!open) return;
    function update() {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect) setStyle(computePopoverStyle(rect));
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

  // Only surface the switcher once a second tree exists.
  if (trees.length <= 1) return null;

  const active = trees.find((tree) => tree.slug === activeSlug) ?? trees[0];

  function close() {
    setOpen(false);
    setManaging(false);
  }

  function handleSelect(slug: string) {
    close();
    if (slug !== activeSlug) {
      navigate(targetPathForTree(pathname, slug));
    }
  }

  function handleDelete(tree: TreeInfo) {
    const peopleNote =
      tree.person_count > 0
        ? ` All ${tree.person_count} ${tree.person_count === 1 ? "person" : "people"}, notes, and uploads in it will be permanently removed.`
        : " Any notes or uploads in it will be permanently removed.";
    if (!window.confirm(`Delete "${tree.name}"?${peopleNote}`)) return;
    close();
    deleteMutation.mutate(tree.slug);
  }

  return (
    <div ref={rootRef} className="relative flex min-w-0 items-center">
      <span
        aria-hidden="true"
        className={cn(
          "select-none text-line-bold",
          compact ? "mr-0.5 text-sm" : "ml-2 mr-1 text-base",
        )}
      >
        /
      </span>
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Switch tree (current: ${active.name})`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className={cn(
          "inline-flex min-w-0 cursor-pointer items-center gap-1 font-medium text-ink transition-colors hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-leaf/30",
          compact
            ? "max-w-24 rounded-xl px-2 py-1.5 text-xs sm:max-w-36"
            : "max-w-36 rounded-lg px-2 py-1.5 text-sm sm:max-w-48",
          open && "bg-hover",
        )}
      >
        <span className="truncate">{active.name}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-150",
            open && "rotate-180",
          )}
        />
      </button>

      {open && typeof document !== "undefined"
        ? createPortal(
            <div>
              <div
                aria-hidden="true"
                onClick={close}
                className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] sm:hidden"
              />
              <div
                ref={menuRef}
                id={listId}
                role="menu"
                aria-label="Family trees"
                style={style}
                className={cn(
                  "fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-line bg-float pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 overlay-depth",
                  "sm:bottom-auto sm:left-[var(--ts-left)] sm:right-auto sm:top-[var(--ts-top)] sm:min-w-60 sm:max-w-72 sm:rounded-xl sm:border sm:border-line-strong/80 sm:p-1 sm:float-depth",
                )}
              >
                <div className="mb-1 flex flex-col items-center sm:hidden">
                  <div className="mb-2 h-1 w-9 rounded-full bg-line-bold" />
                  <div className="flex w-full items-center justify-between px-4 pb-1">
                    <span className="text-xs font-semibold text-ink-subtle">
                      Trees
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setManaging((m) => !m)}
                        className="cursor-pointer rounded-md px-2 py-0.5 text-xs font-medium text-ink-muted hover:bg-hover hover:text-ink"
                      >
                        {managing ? "Done" : "Edit"}
                      </button>
                      <button
                        type="button"
                        onClick={close}
                        aria-label="Close"
                        className="-mr-1.5 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-ink-subtle hover:bg-hover hover:text-ink"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="max-h-[60vh] space-y-0.5 overflow-y-auto px-2 sm:max-h-[var(--ts-max-h,20rem)] sm:px-0">
                  {trees.map((tree) => (
                    <TreeSwitcherRow
                      key={tree.slug}
                      tree={tree}
                      isSelected={tree.slug === activeSlug}
                      managing={managing}
                      deleting={deleteMutation.isPending}
                      onSelect={() => handleSelect(tree.slug)}
                      onRename={() => {
                        close();
                        onRenameTree(tree);
                      }}
                      onDelete={() => handleDelete(tree)}
                    />
                  ))}
                </div>

                <div className="mt-1 border-t border-line px-2 pt-1 sm:px-0">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      close();
                      onNewTree();
                    }}
                    className="flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium text-ink-muted transition-colors hover:bg-hover hover:text-ink sm:min-h-0 sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-sm"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                    <span>New tree</span>
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/** Compact dialog for creating a new tree or renaming an existing one. */
export function TreeNameDialog({
  open,
  tree,
  onClose,
  onCreated,
}: {
  open: boolean;
  /** When set, renames this tree instead of creating a new one. */
  tree: TreeInfo | null;
  onClose: () => void;
  onCreated: (created: TreeInfo) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={tree ? "Rename tree" : "New tree"}
    >
      <TreeNameForm
        key={tree?.slug ?? "new"}
        tree={tree}
        onClose={onClose}
        onCreated={onCreated}
      />
    </Dialog>
  );
}

function TreeNameForm({
  tree,
  onClose,
  onCreated,
}: {
  tree: TreeInfo | null;
  onClose: () => void;
  onCreated: (created: TreeInfo) => void;
}) {
  const [name, setName] = useState(tree?.name ?? "");
  const queryClient = useQueryClient();

  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: (trimmed: string) =>
      tree ? api.renameTree(tree.slug, trimmed) : api.createTree(trimmed),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["trees"] });
      onClose();
      if (tree) {
        toastInfo("Tree renamed");
      } else {
        toastInfo(`Created "${saved.name}"`);
        onCreated(saved);
      }
    },
  });

  const trimmed = name.trim();
  const unchanged = tree ? trimmed === tree.name : false;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!trimmed || unchanged) return;
        mutation.mutate(trimmed);
      }}
      className="space-y-3"
    >
      <ErrorAlert message={mutation.error?.message} />

      <Field label="Name">
        <Input
          autoFocus
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={mutation.isPending}
          placeholder={tree ? undefined : "e.g. Biological family"}
        />
      </Field>

      {!tree ? (
        <p className="text-xs text-ink-subtle">
          Starts empty with its own people, notes, uploads, and GEDCOM imports.
        </p>
      ) : null}

      <div className="flex justify-end gap-1.5 pt-1">
        <Button variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          size="sm"
          disabled={!trimmed || unchanged || mutation.isPending}
        >
          {mutation.isPending ? "Saving..." : tree ? "Save" : "Create tree"}
        </Button>
      </div>
    </form>
  );
}

/** Helper to format page titles with the active tree name when not the main tree. */
export function pageTitle(section: string, tree: TreeInfo | undefined): string {
  if (!tree || tree.slug === DEFAULT_TREE_SLUG) return `${section} - kin`;
  return `${section} - ${tree.name} - kin`;
}
