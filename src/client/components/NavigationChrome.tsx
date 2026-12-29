import { GitFork, Inbox, Search, Users } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "../lib/utils";

const NAV_ITEMS = [
  {
    to: "/",
    label: "Tree",
    icon: GitFork,
    match: (p: string) => p === "/" || p === "/tree",
  },
  {
    to: "/people",
    label: "People",
    icon: Users,
    match: (p: string) => p.startsWith("/people"),
  },
  {
    to: "/inbox",
    label: "Archive",
    icon: Inbox,
    match: (p: string) => p.startsWith("/inbox"),
  },
];

const ICON_BUTTON =
  "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-ink-subtle transition-colors hover:bg-hover hover:text-ink";

function SearchButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Search people"
      title="Search people (⌘K)"
      className={cn(ICON_BUTTON, className)}
    >
      <Search className="h-3.5 w-3.5" />
    </button>
  );
}

export function FloatingNavPill({
  onOpenSearch,
}: {
  onOpenSearch: () => void;
}) {
  const { pathname } = useLocation();

  return (
    <div className="fixed top-4 z-30 flex items-center gap-1.5 rounded-2xl border border-line-strong/80 bg-float/92 p-1.5 float-depth backdrop-blur-md max-sm:left-1/2 max-sm:-translate-x-1/2 sm:left-4">
      <Link
        to="/"
        aria-label="kin"
        className="flex shrink-0 items-center gap-1.5 rounded-xl px-2 py-1.5 text-leaf-dark transition-colors hover:bg-hover sm:px-2.5"
      >
        <span className="text-lg font-bold leading-none tracking-tight">
          kin
        </span>
      </Link>

      <div className="mx-0.5 h-5 w-px bg-line" />

      <nav aria-label="Primary" className="flex items-center gap-0.5">
        {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <Link
              key={to}
              to={to}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-leaf-fill text-white btn-depth-primary"
                  : "text-ink-muted hover:bg-hover hover:text-ink",
              )}
            >
              <Icon className="hidden h-3.5 w-3.5 sm:block" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mx-0.5 h-5 w-px bg-line" />

      <SearchButton onClick={onOpenSearch} className="rounded-xl" />
    </div>
  );
}

export function TopNavBar({ onOpenSearch }: { onOpenSearch: () => void }) {
  const { pathname } = useLocation();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-panel">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3 sm:gap-5">
          <Link
            to="/"
            className="flex shrink-0 items-center text-leaf-dark hover:opacity-90"
          >
            <span className="text-xl font-bold leading-none tracking-tight">
              kin
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="flex items-center gap-0.5 sm:gap-1"
          >
            {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
              const active = match(pathname);
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors sm:px-3",
                    active
                      ? "bg-leaf-wash text-leaf-dark ring-1 ring-inset ring-leaf-line/70"
                      : "text-ink-muted hover:bg-hover hover:text-ink",
                  )}
                >
                  <Icon className="hidden h-4 w-4 sm:block" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <SearchButton onClick={onOpenSearch} className="rounded-lg" />
      </div>
    </header>
  );
}
