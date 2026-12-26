import { useCallback, useEffect, useState } from "react";
import {
  Outlet,
  useLocation,
  useNavigate,
  useOutletContext,
} from "react-router-dom";
import { cn } from "../lib/utils";
import { CommandSearch } from "./CommandSearch";
import { ImportGedcomDialog } from "./ImportGedcomDialog";
import { FloatingNavPill, TopNavBar } from "./NavigationChrome";
import { PersonFormDialog } from "./PersonForm";
import { Toaster } from "./Toaster";

interface AppActions {
  addPerson: () => void;
  importGedcom: () => void;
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
  const [openDialog, setOpenDialog] = useState<
    "search" | "person" | "import" | null
  >(null);
  const [revealId, setRevealId] = useState<number | null>(null);
  const clearReveal = useCallback(() => setRevealId(null), []);
  // People pages are flat text on white; the others set cards on a tinted page.
  const onPeople = pathname.startsWith("/people");
  const onTree = pathname === "/" || pathname === "/tree";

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
  const closeDialog = () => setOpenDialog(null);
  const actions: AppActions = {
    addPerson: () => setOpenDialog("person"),
    importGedcom: () => setOpenDialog("import"),
    revealId,
    clearReveal,
  };
  const openPerson = (id: number) =>
    onTree ? setRevealId(id) : navigate(`/people/${id}`);

  return (
    <>
      {onTree ? (
        <>
          <FloatingNavPill onOpenSearch={openSearch} />
          <Outlet context={actions} />
        </>
      ) : (
        <div
          className={cn(
            "min-h-screen pb-16",
            onPeople ? "bg-white" : "bg-page",
          )}
        >
          <TopNavBar
            onOpenSearch={openSearch}
            onAddPerson={actions.addPerson}
          />
          <Outlet context={actions} />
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
        onSaved={(p) => openPerson(p.id)}
      />
      <ImportGedcomDialog
        open={openDialog === "import"}
        onClose={closeDialog}
      />
      <Toaster />
    </>
  );
}
