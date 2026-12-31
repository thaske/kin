import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import {
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
} from "react-router-dom";
import { DEFAULT_TREE_SLUG, type TreeInfo } from "../../shared/types";
import { api } from "../api";
import { setLiveUpdatesTree } from "../lib/liveUpdates";
import { stripTreePrefix, treePath, treeSlugFromPath } from "../lib/trees";
import { CommandSearch } from "./CommandSearch";
import { ImportGedcomDialog } from "./ImportGedcomDialog";
import { FloatingNavPill, TopNavBar } from "./NavigationChrome";
import { PersonFormDialog } from "./PersonForm";
import { Toaster } from "./Toaster";
import { TreeNameDialog } from "./TreeSwitcher";

interface AppActions {
  addPerson: () => void;
  importGedcom: () => void;
  createTree: () => void;
  /** The active tree metadata, once loaded. */
  currentTree: TreeInfo | undefined;
  /** All trees in this Kin instance. */
  trees: TreeInfo[];
  /** Someone the tree should select and bring into view. */
  revealId: number | null;
  clearReveal: () => void;
}

/** Dialogs that every page can open; they live in the shared layout. */
export function useAppActions(): AppActions {
  return useOutletContext<AppActions>();
}

/** Navigation, search and global dialogs around every page. */
export function AppLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const treeSlug = treeSlugFromPath(pathname);
  const subPath = stripTreePrefix(pathname);

  const [openDialog, setOpenDialog] = useState<
    "search" | "person" | "import" | "new-tree" | "rename-tree" | null
  >(null);
  const [renamingTree, setRenamingTree] = useState<TreeInfo | null>(null);

  // Going back or forward leaves the page a dialog was opened on.
  const [dialogPath, setDialogPath] = useState(pathname);
  if (dialogPath !== pathname) {
    setDialogPath(pathname);
    setOpenDialog(null);
  }

  // Drop cached data from the previous tree immediately when switching trees.
  const [activeTreeSlug, setActiveTreeSlug] = useState(treeSlug);
  if (activeTreeSlug !== treeSlug) {
    setActiveTreeSlug(treeSlug);
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== "trees",
    });
  }

  useEffect(() => {
    setLiveUpdatesTree(treeSlug);
  }, [treeSlug]);

  const { data: treesData } = useQuery({
    queryKey: ["trees"],
    queryFn: api.listTrees,
  });
  const trees = treesData?.trees ?? [];
  const currentTree = trees.find((t) => t.slug === treeSlug);

  // If the URL points to a tree that no longer exists, return to the main tree.
  useEffect(() => {
    if (
      treesData &&
      treeSlug !== DEFAULT_TREE_SLUG &&
      !treesData.trees.some((t) => t.slug === treeSlug)
    ) {
      navigate("/", { replace: true });
    }
  }, [treesData, treeSlug, navigate]);

  const [revealId, setRevealId] = useState<number | null>(null);
  const clearReveal = useCallback(() => setRevealId(null), []);
  const onTree = subPath === "/" || subPath === "/tree";

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      setOpenDialog((current) => {
        if (current === "search") return null;
        // Don't throw away a form that is being filled in.
        return document.querySelector("dialog[open]") ? current : "search";
      });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const openSearch = () => setOpenDialog("search");
  const openNewTree = () => {
    setRenamingTree(null);
    setOpenDialog("new-tree");
  };
  const openRenameTree = (tree: TreeInfo) => {
    setRenamingTree(tree);
    setOpenDialog("rename-tree");
  };
  const closeDialog = () => setOpenDialog(null);
  const actions: AppActions = {
    addPerson: () => setOpenDialog("person"),
    importGedcom: () => setOpenDialog("import"),
    createTree: openNewTree,
    currentTree,
    trees,
    revealId,
    clearReveal,
  };
  const openPerson = ({ id, slug }: { id: number; slug: string }) =>
    onTree ? setRevealId(id) : navigate(treePath(`/people/${slug}`, treeSlug));

  return (
    <>
      {onTree ? (
        <>
          <FloatingNavPill
            trees={trees}
            activeSlug={treeSlug}
            onOpenSearch={openSearch}
            onNewTree={openNewTree}
            onRenameTree={openRenameTree}
          />
          <Outlet key={treeSlug} context={actions} />
        </>
      ) : (
        <div className="min-h-screen bg-surface pb-16">
          <TopNavBar
            trees={trees}
            activeSlug={treeSlug}
            onOpenSearch={openSearch}
            onNewTree={openNewTree}
            onRenameTree={openRenameTree}
          />
          <Outlet key={treeSlug} context={actions} />
        </div>
      )}

      <CommandSearch
        open={openDialog === "search"}
        onClose={closeDialog}
        onTree={onTree}
        onOpenPerson={openPerson}
      />
      <PersonFormDialog
        open={openDialog === "person"}
        onClose={closeDialog}
        onSaved={openPerson}
      />
      <ImportGedcomDialog
        open={openDialog === "import"}
        treeName={trees.length > 1 ? currentTree?.name : undefined}
        onClose={closeDialog}
      />
      <TreeNameDialog
        open={openDialog === "new-tree" || openDialog === "rename-tree"}
        tree={openDialog === "rename-tree" ? renamingTree : null}
        onClose={closeDialog}
        onCreated={(created) => navigate(treePath("/", created.slug))}
      />
      <Toaster />
    </>
  );
}
