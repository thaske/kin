import { useQuery } from "@tanstack/react-query";
import { GitFork, Inbox, Leaf, Plus, Search, Users } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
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
    label: "Inbox",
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
    queryKey: ["review"],
    queryFn: api.getReview,
    staleTime: 15_000,
  });
  return data?.count ?? 0;
}

export function FloatingNavPill({
  onOpenSearch,
}: {
  onOpenSearch: () => void;
}) {
  const { pathname } = useLocation();
  const pendingCount = usePendingReviewCount();

  return (
    <div className="fixed left-4 top-4 z-30 flex items-center gap-1.5 rounded-2xl border border-[#DDD7CB] bg-white/92 backdrop-blur-md p-1.5 shadow-lg">
      <Link
        to="/"
        className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-[#1B4332] hover:bg-[#F2EFE9] transition-colors"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#2D6A4F] text-white">
          <GitFork className="h-3.5 w-3.5" />
        </span>
        <span className="font-serif text-base font-bold tracking-tight">
          Kin
        </span>
      </Link>

      <div className="h-5 w-px bg-[#E5E0D5] mx-0.5" />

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
                  ? "bg-[#2D6A4F] text-white shadow-2xs"
                  : "text-[#57534E] hover:bg-[#F2EFE9] hover:text-[#1C1917]",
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
                      : "bg-[#E6F4EC] text-[#1B4332]",
                  )}
                >
                  {pendingCount}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="h-5 w-px bg-[#E5E0D5] mx-0.5" />

      <button
        type="button"
        onClick={onOpenSearch}
        className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs text-[#78716C] hover:bg-[#F2EFE9] hover:text-[#1C1917] transition-colors cursor-pointer"
        title="Jump to person (⌘K)"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Jump to...</span>
        <kbd className="hidden md:inline-block rounded border border-[#E5E0D5] bg-[#F7F5F0] px-1.5 py-0.5 text-[10px] font-mono text-[#78716C]">
          ⌘K
        </kbd>
      </button>
    </div>
  );
}

export function TopNavBar({
  onOpenSearch,
  onAddPerson,
}: {
  onOpenSearch: () => void;
  onAddPerson?: () => void;
}) {
  const { pathname } = useLocation();
  const pendingCount = usePendingReviewCount();

  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E0D5] bg-white/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-5">
          <Link
            to="/"
            className="flex items-center gap-2 text-[#1B4332] hover:opacity-90"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2D6A4F] text-white">
              <GitFork className="h-4 w-4" />
            </span>
            <span className="font-serif text-lg font-bold tracking-tight">
              Kin
            </span>
          </Link>

          <nav className="flex items-center gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
              const active = match(pathname);
              const isReview = to === "/review";
              return (
                <Link
                  key={to}
                  to={to}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-[#E6F4EC] text-[#1B4332]"
                      : "text-[#57534E] hover:bg-[#F2EFE9] hover:text-[#1C1917]",
                  )}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  {isReview && pendingCount > 0 ? (
                    <span className="rounded-full bg-[#2D6A4F] px-1.5 py-0.5 text-[10px] font-semibold text-white">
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
            className="flex items-center gap-2 rounded-lg border border-[#DDD7CB] bg-[#FAF9F6] px-3 py-1.5 text-xs text-[#78716C] hover:border-[#C7C0B2] hover:text-[#1C1917] transition-colors cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search people...</span>
            <kbd className="hidden sm:inline rounded border border-[#E5E0D5] bg-white px-1 py-0.5 text-[10px] font-mono">
              ⌘K
            </kbd>
          </button>

          {onAddPerson ? (
            <Button variant="primary" size="sm" onClick={onAddPerson}>
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Add Person</span>
            </Button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
