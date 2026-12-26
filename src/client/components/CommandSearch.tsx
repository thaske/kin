import { useQuery } from "@tanstack/react-query";
import { GitFork, Search, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { formatLifespan, fullName } from "../lib/utils";
import { Avatar } from "./ui/primitives";

export function CommandSearch({
  open,
  onClose,
  onSelectOnTree,
}: {
  open: boolean;
  onClose: () => void;
  onSelectOnTree?: (personId: number) => void;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  const { data: people = [] } = useQuery({
    queryKey: ["people"],
    queryFn: () => api.listPeople(),
    enabled: open,
  });

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && open) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const trimmed = query.trim().toLowerCase();
  const matches = trimmed
    ? people.filter((p) => {
        const name = fullName(p).toLowerCase();
        const bio = (p.bio ?? "").toLowerCase();
        return name.includes(trimmed) || bio.includes(trimmed);
      })
    : people.slice(0, 8);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[14vh] p-4">
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px] cursor-default"
      />
      <div className="relative z-10 w-full max-w-lg rounded-2xl border border-[#DDD7CB] bg-white shadow-2xl overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-[#EFECE4] px-4 py-3">
          <Search className="h-4 w-4 text-[#78716C]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a person by name or bio..."
            className="w-full bg-transparent text-sm text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none"
          />
          <kbd className="rounded border border-[#E5E0D5] bg-[#F7F5F0] px-1.5 py-0.5 text-[10px] font-medium text-[#78716C]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {matches.length === 0 ? (
            <p className="py-8 text-center text-xs text-[#78716C]">
              No people matching "{query}".
            </p>
          ) : (
            <ul className="space-y-0.5">
              {matches.map((person) => (
                <li
                  key={person.id}
                  className="flex items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-[#F7F5F0] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onSelectOnTree) {
                        onSelectOnTree(person.id);
                      } else {
                        navigate(`/people/${person.id}`);
                      }
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Avatar person={person} size="sm" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#1C1917] truncate">
                        {fullName(person)}
                      </div>
                      <div className="text-xs text-[#78716C] truncate">
                        {formatLifespan(person.birth_date, person.death_date)}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        if (onSelectOnTree) {
                          onSelectOnTree(person.id);
                        } else {
                          navigate(`/?focus=${person.id}`);
                        }
                      }}
                      className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#E6F4EC] hover:text-[#1B4332] cursor-pointer"
                      title="Focus in Tree"
                    >
                      <GitFork className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        navigate(`/people/${person.id}`);
                      }}
                      className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#E6F4EC] hover:text-[#1B4332] cursor-pointer"
                      title="Open Profile"
                    >
                      <User className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
