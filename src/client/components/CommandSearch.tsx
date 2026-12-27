import { GitFork, User } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { PersonSearch } from "./PersonSearch";
import { Dialog } from "./ui/primitives";

/** Jump to a person: on the tree when already there, otherwise their profile. */
export function CommandSearch({
  open,
  onClose,
  onTree,
  onOpenPerson,
}: {
  open: boolean;
  onClose: () => void;
  onTree: boolean;
  onOpenPerson: (person: { id: number; slug: string }) => void;
}) {
  const navigate = useNavigate();

  function go(path: string) {
    onClose();
    navigate(path);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Jump to a person"
      maxWidth="max-w-lg"
    >
      <PersonSearch
        placeholder="Search by name, alias or biography..."
        onPick={(p) => {
          onClose();
          onOpenPerson(p);
        }}
        renderActions={(p) => (
          <button
            type="button"
            title={onTree ? "Open profile" : "Show on the tree"}
            aria-label={onTree ? "Open profile" : "Show on the tree"}
            onClick={() => go(onTree ? `/people/${p.slug}` : `/?focus=${p.id}`)}
            className="shrink-0 cursor-pointer rounded-lg p-1.5 text-ink-muted hover:bg-surface hover:text-leaf-dark"
          >
            {onTree ? (
              <User className="h-3.5 w-3.5" />
            ) : (
              <GitFork className="h-3.5 w-3.5" />
            )}
          </button>
        )}
      />
    </Dialog>
  );
}
