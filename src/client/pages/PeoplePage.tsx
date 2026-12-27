import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  Download,
  GitFork,
  Search,
  Upload,
  UserPlus,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PersonSummary } from "../../shared/types";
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
import { cn, formatLifespan, fullName, matchesPerson } from "../lib/utils";

type SortMode = "name" | "birth" | "facts";

/** Splits people already sorted by name into runs sharing a first letter. */
function groupByInitial(people: PersonSummary[]) {
  const groups: { initial: string; people: PersonSummary[] }[] = [];
  for (const person of people) {
    // Drop accents so "É" files under "E", as localeCompare sorts it.
    const letter = fullName(person).normalize("NFD").charAt(0).toUpperCase();
    const initial = /\p{L}/u.test(letter) ? letter : "#";
    const last = groups.at(-1);
    if (last?.initial === initial) last.people.push(person);
    else groups.push({ initial, people: [person] });
  }
  return groups;
}

function PersonRow({
  person,
  initial,
}: {
  person: PersonSummary;
  /** The letter beside the row; undefined when the list has no letters. */
  initial?: string;
}) {
  const lifespan = formatLifespan(person.birth_date, person.death_date);
  const cell = "px-2 py-1.5 transition-colors group-hover:bg-hover";
  const numberCell = cn(
    cell,
    "hidden text-right text-sm tabular-nums text-ink-muted sm:table-cell",
  );

  return (
    <tr className="group relative">
      {initial !== undefined ? (
        <td className="text-sm font-semibold text-ink-subtle">{initial}</td>
      ) : null}
      <td className={cn(cell, "rounded-l-lg")}>
        {/* The link stretches over the row, so all of it opens the profile. */}
        <Link
          to={`/people/${person.slug}`}
          className="flex items-center gap-3 after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-leaf"
        >
          <Avatar person={person} size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-medium text-ink group-hover:text-leaf">
              {fullName(person)}
            </div>
            {person.aliases.length ? (
              <p className="line-clamp-1 text-xs text-ink-subtle">
                Also known as {person.aliases.join(", ")}
              </p>
            ) : null}
            {lifespan ? (
              <div className="text-xs tabular-nums text-ink-subtle sm:hidden">
                {lifespan}
              </div>
            ) : null}
            {person.bio ? (
              <p className="line-clamp-1 text-xs text-ink-subtle">
                {person.bio}
              </p>
            ) : null}
          </div>
        </Link>
      </td>
      <td
        className={cn(
          cell,
          "hidden whitespace-nowrap text-sm tabular-nums text-ink-muted sm:table-cell",
        )}
      >
        {lifespan}
      </td>
      <td className={numberCell}>
        {person.fact_count || <span className="text-ink-faint">—</span>}
      </td>
      <td className={numberCell}>
        {person.note_count || <span className="text-ink-faint">—</span>}
      </td>
      <td className={cn(cell, "rounded-r-lg text-right")}>
        <Link
          to={`/?focus=${person.id}`}
          className="reveal-on-hover relative z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-subtle hover:bg-line hover:text-leaf-dark"
          title="View in tree"
          aria-label={`View ${fullName(person)} in tree`}
        >
          <GitFork className="h-4 w-4" />
        </Link>
      </td>
    </tr>
  );
}

function PeopleTable({
  people,
  byInitial,
}: {
  people: PersonSummary[];
  /** Set when sorted by name, to group people under their first letter. */
  byInitial: boolean;
}) {
  const groups = byInitial ? groupByInitial(people) : [{ initial: "", people }];

  return (
    <table className="mt-4 w-full border-separate border-spacing-0 text-left">
      <thead className="text-xs text-ink-subtle">
        <tr>
          {byInitial ? (
            <th className="w-7 sm:w-10">
              <span className="sr-only">Initial</span>
            </th>
          ) : null}
          <th className="px-2 py-2 font-normal">Name</th>
          <th className="hidden w-36 px-2 py-2 font-normal sm:table-cell">
            Years
          </th>
          <th className="hidden w-16 px-2 py-2 text-right font-normal sm:table-cell">
            Facts
          </th>
          <th className="hidden w-16 px-2 py-2 text-right font-normal sm:table-cell">
            Notes
          </th>
          <th className="w-12">
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody
          key={group.initial}
          className="before:block before:h-4 before:content-[''] first-of-type:before:hidden"
        >
          {group.people.map((person, index) => (
            <PersonRow
              key={person.id}
              person={person}
              initial={
                byInitial ? (index === 0 ? group.initial : "") : undefined
              }
            />
          ))}
        </tbody>
      ))}
    </table>
  );
}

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
    <>
      <div className="border-b border-line bg-page">
        <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-6 sm:px-6 md:flex-row md:items-center md:justify-between">
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-ink">
            People
            <span className="text-sm font-normal tracking-normal tabular-nums text-ink-subtle">
              {query ? `${sorted.length} of ${people.length}` : people.length}
            </span>
          </h1>

          <div className="-ml-3 flex flex-wrap items-center md:-mr-3 md:ml-0">
            <Button
              variant="ghost"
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
              className={buttonClass("ghost", "sm")}
              title="Export a GEDCOM file for other genealogy apps"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </a>
            <a
              href={BACKUP_URL}
              download
              className={buttonClass("ghost", "sm")}
              title="Download the whole database with all photos"
            >
              <Archive className="h-3.5 w-3.5" />
              Backup
            </a>
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-4xl px-4 pt-5 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="relative min-w-0 flex-1 sm:max-w-72">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-faint" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter people"
              placeholder="Filter by name, alias or bio..."
              className="pl-9"
            />
          </div>
          <Select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortMode)}
            aria-label="Sort people"
            className="w-auto shrink-0 border-transparent bg-transparent text-ink-muted hover:text-ink"
          >
            <option value="name">Sort: Name</option>
            <option value="birth">Sort: Birth Year</option>
            <option value="facts">Sort: Most Facts</option>
          </Select>
        </div>

        {error && people.length === 0 ? (
          <LoadError error={error} onRetry={refetch} />
        ) : isPending ? (
          <p className="py-12 text-center text-sm text-ink-subtle">
            Loading people...
          </p>
        ) : sorted.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm text-ink-muted">
              {query ? `No people matching "${query}".` : "No people yet."}
            </p>
            <Button variant="primary" className="mt-4" onClick={addPerson}>
              <UserPlus className="h-4 w-4" />
              Add Person
            </Button>
          </div>
        ) : (
          <PeopleTable people={sorted} byInitial={sort === "name"} />
        )}
      </main>
    </>
  );
}
