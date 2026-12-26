import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, GitFork, Search, UserPlus, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { CommandSearch } from "../components/CommandSearch";
import { TopNavBar } from "../components/NavigationChrome";
import { PersonFormDialog } from "../components/PersonFormDialog";
import { Avatar, Button, Input, Select } from "../components/ui/primitives";
import { formatLifespan, fullName } from "../lib/utils";

type SortMode = "name" | "birth" | "facts";

export function PeoplePage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("name");
  const [searchOpen, setSearchOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const { data: people = [], isLoading } = useQuery({
    queryKey: ["people", query],
    queryFn: () => api.listPeople(query.trim() || undefined),
  });

  const sorted = useMemo(() => {
    const copy = [...people];
    if (sort === "birth") {
      copy.sort((a, b) =>
        (a.birth_date ?? "9999").localeCompare(b.birth_date ?? "9999"),
      );
    } else if (sort === "facts") {
      copy.sort((a, b) => b.fact_count - a.fact_count);
    } else {
      copy.sort((a, b) => fullName(a).localeCompare(fullName(b)));
    }
    return copy;
  }, [people, sort]);

  return (
    <div className="min-h-screen bg-[#F7F5F0] pb-16">
      <TopNavBar
        onOpenSearch={() => setSearchOpen(true)}
        onAddPerson={() => setAddOpen(true)}
      />

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-bold text-[#1C1917]">
              People Directory
            </h1>
            <p className="mt-1 text-sm text-[#78716C]">
              {people.length} {people.length === 1 ? "person" : "people"} in
              your family archive
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A8A29E]" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter by name or bio..."
                className="pl-9"
              />
            </div>
            <Select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortMode)}
              className="w-40"
            >
              <option value="name">Sort: Name</option>
              <option value="birth">Sort: Birth Year</option>
              <option value="facts">Sort: Most Facts</option>
            </Select>
          </div>
        </div>

        <div className="mt-6 rounded-2xl border border-[#E5E0D5] bg-white shadow-2xs overflow-hidden">
          {isLoading ? (
            <div className="p-12 text-center text-sm text-[#78716C]">
              Loading people...
            </div>
          ) : sorted.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="mx-auto h-8 w-8 text-[#C7C0B2]" />
              <p className="mt-3 text-sm text-[#57534E]">
                {query ? `No people matching "${query}".` : "No people yet."}
              </p>
              <Button
                variant="primary"
                className="mt-4"
                onClick={() => setAddOpen(true)}
              >
                <UserPlus className="h-4 w-4" />
                Add Person
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-[#EFECE4]">
              {sorted.map((person) => (
                <div
                  key={person.id}
                  className="group flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-[#FAF9F6] transition-colors"
                >
                  <Link
                    to={`/people/${person.id}`}
                    className="flex items-center gap-3.5 min-w-0 flex-1"
                  >
                    <Avatar person={person} size="md" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2.5 flex-wrap">
                        <span className="font-serif text-base font-semibold text-[#1C1917] group-hover:text-[#2D6A4F]">
                          {fullName(person)}
                        </span>
                        <span className="text-xs text-[#78716C]">
                          {formatLifespan(person.birth_date, person.death_date)}
                        </span>
                      </div>
                      {person.bio ? (
                        <p className="mt-0.5 text-xs text-[#57534E] truncate max-w-2xl">
                          {person.bio}
                        </p>
                      ) : null}
                    </div>
                  </Link>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="hidden sm:flex items-center gap-3 text-xs text-[#78716C]">
                      <span>{person.fact_count} facts</span>
                      <span>·</span>
                      <span>{person.note_count} notes</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/?focus=${person.id}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#DDD7CB] bg-white px-2.5 text-xs font-medium text-[#57534E] hover:bg-[#E6F4EC] hover:text-[#1B4332] hover:border-[#B7DEC8] transition-colors"
                        title="Focus on Tree"
                      >
                        <GitFork className="h-3.5 w-3.5" />
                        <span className="hidden md:inline">Tree</span>
                      </Link>
                      <Link
                        to={`/people/${person.id}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#EFECE4] px-2.5 text-xs font-medium text-[#1C1917] hover:bg-[#2D6A4F] hover:text-white transition-colors"
                      >
                        <span>Profile</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <PersonFormDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSaved={(p) => navigate(`/people/${p.id}`)}
      />
    </div>
  );
}
