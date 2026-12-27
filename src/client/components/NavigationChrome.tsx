import { useQuery } from "@tanstack/react-query";
import {
  GitFork,
  Inbox,
  Leaf,
  Moon,
  Plus,
  Search,
  Sun,
  Users,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import { toggleTheme, useTheme } from "../lib/theme";
import { cn } from "../lib/utils";
import { Button } from "./ui/primitives";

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
    label: "Notes",
    icon: Inbox,
    match: (p: string) => p.startsWith("/inbox"),
  },
  {
    to: "/review",
    label: "Hints",
    icon: Leaf,
    match: (p: string) => p.startsWith("/review"),
  },
];

function usePendingReviewCount(): number {
  const { data } = useQuery({
    queryKey: ["review", "count"],
    queryFn: api.getReviewCount,
  });
  return data?.count ?? 0;
}

function ThemeToggle({ className }: { className?: string }) {
  const dark = useTheme() === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className={cn(
        "flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center text-ink-subtle transition-colors hover:bg-hover hover:text-ink",
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}

export function FloatingNavPill({
  onOpenSearch,
}: {
  onOpenSearch: () => void;
}) {
  const { pathname } = useLocation();
  const pendingCount = usePendingReviewCount();

  return (
    <div className="fixed left-4 top-4 z-30 flex items-center gap-1.5 rounded-2xl border border-line-strong bg-surface/92 backdrop-blur-md p-1.5 shadow-lg">
      <Link
        to="/"
        className="flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-leaf-dark hover:bg-hover transition-colors"
      >
        <img
          src="/logo.png"
          alt=""
          className="h-5 w-5 shrink-0 object-contain dark:brightness-150"
        />
        <span className="max-[380px]:hidden font-serif text-lg font-semibold leading-none tracking-tight">
          kin
        </span>
      </Link>

      <div className="h-5 w-px bg-line mx-0.5" />

      <nav className="flex items-center gap-0.5">
        {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
          const active = match(pathname);
          const isReview = to === "/review";
          return (
            <Link
              key={to}
              to={to}
              className={cn(
                "flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors",
                active
                  ? "bg-leaf-fill text-white shadow-2xs"
                  : "text-ink-muted hover:bg-hover hover:text-ink",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
              {isReview && pendingCount > 0 ? (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] font-semibold",
                    active
                      ? "bg-white/20 text-white"
                      : "bg-leaf-wash text-leaf-dark",
                  )}
                >
                  {pendingCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="h-5 w-px bg-line mx-0.5" />

      <button
        type="button"
        onClick={onOpenSearch}
        className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs text-ink-subtle hover:bg-hover hover:text-ink transition-colors cursor-pointer"
        title="Jump to person (⌘K)"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Jump to...</span>
        <kbd className="hidden md:inline-block rounded border border-line bg-page px-1.5 py-0.5 text-[10px] font-medium text-ink-subtle">
          ⌘K
        </kbd>
      </button>

      <ThemeToggle className="h-7 w-7 rounded-xl" />
    </div>
  );
}

export function TopNavBar({
  onOpenSearch,
  onAddPerson,
}: {
  onOpenSearch: () => void;
  onAddPerson: () => void;
}) {
  const { pathname } = useLocation();
  const pendingCount = usePendingReviewCount();

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-panel">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-y-1 px-3 py-2 sm:px-6 md:h-14 md:flex-nowrap md:py-0">
        <div className="contents md:flex md:items-center md:gap-5">
          <Link
            to="/"
            className="flex items-center gap-1.5 text-leaf-dark hover:opacity-90"
          >
            <img
              src="/logo.png"
              alt=""
              className="h-6 w-6 shrink-0 object-contain dark:brightness-150"
            />
            <span className="font-serif text-xl font-semibold leading-none tracking-tight">
              kin
            </span>
          </Link>

          <nav className="order-last flex w-full justify-between gap-1 md:order-none md:w-auto">
            {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
              const active = match(pathname);
              const isReview = to === "/review";
              return (
                <Link
                  key={to}
                  to={to}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-medium transition-colors md:px-3 md:py-1.5",
                    active
                      ? "bg-leaf-wash text-leaf-dark"
                      : "text-ink-muted hover:bg-hover hover:text-ink",
                  )}
                >
                  <Icon className="hidden h-4 w-4 sm:block" />
                  <span>{label}</span>
                  {isReview && pendingCount > 0 ? (
                    <span className="rounded-full bg-leaf-fill px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {pendingCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search people"
            className="flex items-center gap-2 rounded-lg border border-line-strong bg-panel px-3 py-1.5 text-xs text-ink-subtle hover:border-line-bold hover:text-ink transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search people...</span>
            <kbd className="hidden sm:inline rounded border border-line bg-surface px-1.5 py-0.5 text-[10px] font-medium">
              ⌘K
            </kbd>
          </button>

          <ThemeToggle className="rounded-lg" />

          <Button variant="primary" size="sm" onClick={onAddPerson}>
            <Plus className="h-3.5 w-3.5" />
            <span>Add person</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
