import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  GitFork,
  Search,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { CommandSearch } from "../components/CommandSearch";
import { ImportGedcomDialog } from "../components/ImportGedcomDialog";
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
  const [importOpen, setImportOpen] = useState(false);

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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
              People
            </h1>
            <span className="rounded-full bg-[#EFECE4] px-2 py-0.5 text-xs font-medium tabular-nums text-[#57534E]">
              {people.length}
            </span>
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
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setImportOpen(true)}
            >
              <Upload className="h-3.5 w-3.5" />
              Import GEDCOM
            </Button>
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
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EFECE4] bg-[#FAF9F6] text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  <th className="py-2.5 pl-5 pr-4">Name</th>
                  <th className="hidden sm:table-cell py-2.5 px-4 text-right w-24">
                    Facts
                  </th>
                  <th className="hidden sm:table-cell py-2.5 px-4 text-right w-24">
                    Notes
                  </th>
                  <th className="py-2.5 pl-4 pr-5 text-right w-40">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {sorted.map((person) => {
                  const lifespan = formatLifespan(
                    person.birth_date,
                    person.death_date,
                  );
                  return (
                    <tr
                      key={person.id}
                      className="group hover:bg-[#FAF9F6] transition-colors"
                    >
                      <td className="py-3 pl-5 pr-4">
                        <Link
                          to={`/people/${person.id}`}
                          className="flex items-center gap-3.5 min-w-0"
                        >
                          <Avatar person={person} size="md" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-2.5 flex-wrap">
                              <span className="text-sm font-semibold text-[#1C1917] group-hover:text-[#2D6A4F]">
                                {fullName(person)}
                              </span>
                              {lifespan ? (
                                <span className="text-xs text-[#78716C]">
                                  {lifespan}
                                </span>
                              ) : null}
                            </div>
                            {person.bio ? (
                              <p className="mt-0.5 text-xs text-[#57534E] truncate max-w-xl">
                                {person.bio}
                              </p>
                            ) : null}
                          </div>
                        </Link>
                      </td>
                      <td className="hidden sm:table-cell py-3 px-4 text-right text-sm tabular-nums text-[#57534E]">
                        {person.fact_count || "—"}
                      </td>
                      <td className="hidden sm:table-cell py-3 px-4 text-right text-sm tabular-nums text-[#57534E]">
                        {person.note_count || "—"}
                      </td>
                      <td className="py-3 pl-4 pr-5 text-right">
                        <div className="inline-flex items-center gap-1.5">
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
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </main>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <PersonFormDialog
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onSaved={(p) => navigate(`/people/${p.id}`)}
      />
      <ImportGedcomDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
      />
    </div>
  );
}
