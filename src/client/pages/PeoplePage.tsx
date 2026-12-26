import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  ArrowUpRight,
  Download,
  GitFork,
  Search,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, BACKUP_URL, GEDCOM_EXPORT_URL } from "../api";
import { useAppActions } from "../components/AppLayout";
import {
  Avatar,
  Button,
  buttonClass,
  Input,
  LoadError,
  Select,
} from "../components/ui/primitives";
import { formatLifespan, fullName, matchesPerson } from "../lib/utils";

type SortMode = "name" | "birth" | "facts";

export function PeoplePage() {
  const { addPerson, importGedcom } = useAppActions();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("name");

  const {
    data: people = [],
    isPending,
    error,
    refetch,
  } = useQuery({ queryKey: ["people"], queryFn: api.listPeople });

  const sorted = useMemo(() => {
    const copy = people.filter((p) => matchesPerson(p, query));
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
  }, [people, query, sort]);

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink">People</h1>
          <span className="rounded-full bg-line-soft px-2 py-0.5 text-xs font-medium tabular-nums text-ink-muted">
            {query ? `${sorted.length} of ${people.length}` : people.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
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
            onClick={importGedcom}
            title="Import a GEDCOM file"
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </Button>
          <a
            href={GEDCOM_EXPORT_URL}
            download
            className={buttonClass("secondary", "sm")}
            title="Export a GEDCOM file for other genealogy apps"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </a>
          <a
            href={BACKUP_URL}
            download
            className={buttonClass("secondary", "sm")}
            title="Download the whole database with all photos"
          >
            <Archive className="h-3.5 w-3.5" />
            Backup
          </a>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-white shadow-2xs overflow-hidden">
        {error && people.length === 0 ? (
          <LoadError error={error} onRetry={refetch} />
        ) : isPending ? (
          <div className="p-12 text-center text-sm text-ink-subtle">
            Loading people...
          </div>
        ) : sorted.length === 0 ? (
          <div className="p-12 text-center">
            <Users className="mx-auto h-8 w-8 text-line-bold" />
            <p className="mt-3 text-sm text-ink-muted">
              {query ? `No people matching "${query}".` : "No people yet."}
            </p>
            <Button variant="primary" className="mt-4" onClick={addPerson}>
              <UserPlus className="h-4 w-4" />
              Add Person
            </Button>
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-line-soft bg-panel text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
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
            <tbody className="divide-y divide-line-soft">
              {sorted.map((person) => {
                const lifespan = formatLifespan(
                  person.birth_date,
                  person.death_date,
                );
                return (
                  <tr
                    key={person.id}
                    className="group hover:bg-panel transition-colors"
                  >
                    <td className="py-3 pl-5 pr-4">
                      <Link
                        to={`/people/${person.id}`}
                        className="flex items-center gap-3.5 min-w-0"
                      >
                        <Avatar person={person} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2.5 flex-wrap">
                            <span className="text-sm font-semibold text-ink group-hover:text-leaf">
                              {fullName(person)}
                            </span>
                            {lifespan ? (
                              <span className="text-xs text-ink-subtle">
                                {lifespan}
                              </span>
                            ) : null}
                          </div>
                          {person.bio ? (
                            <p className="mt-0.5 text-xs text-ink-muted truncate max-w-xl">
                              {person.bio}
                            </p>
                          ) : null}
                        </div>
                      </Link>
                    </td>
                    <td className="hidden sm:table-cell py-3 px-4 text-right text-sm tabular-nums text-ink-muted">
                      {person.fact_count || "—"}
                    </td>
                    <td className="hidden sm:table-cell py-3 px-4 text-right text-sm tabular-nums text-ink-muted">
                      {person.note_count || "—"}
                    </td>
                    <td className="py-3 pl-4 pr-5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/?focus=${person.id}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-line-strong bg-white px-2.5 text-xs font-medium text-ink-muted hover:bg-leaf-wash hover:text-leaf-dark hover:border-leaf-line transition-colors"
                          title="Focus on Tree"
                        >
                          <GitFork className="h-3.5 w-3.5" />
                          <span className="hidden md:inline">Tree</span>
                        </Link>
                        <Link
                          to={`/people/${person.id}`}
                          className="inline-flex h-8 items-center gap-1 rounded-lg bg-line-soft px-2.5 text-xs font-medium text-ink hover:bg-leaf hover:text-white transition-colors"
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
  );
}
