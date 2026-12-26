import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import type { PersonSummary } from "../../shared/types";
import { api } from "../api";
import { cn, formatLifespan, fullName, matchesPerson } from "../lib/utils";
import { Avatar, Input } from "./ui/primitives";

const MAX_RESULTS = 8;

/** A search box over everyone in the tree: type, arrow keys, Enter. */
export function PersonSearch({
  onPick,
  excludeIds = [],
  placeholder = "Search by name...",
  renderActions,
}: {
  onPick: (person: PersonSummary) => void;
  excludeIds?: number[];
  placeholder?: string;
  renderActions?: (person: PersonSummary) => ReactNode;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const {
    data: people = [],
    isPending,
    error,
  } = useQuery({ queryKey: ["people"], queryFn: api.listPeople });

  const matches = people
    .filter((p) => !excludeIds.includes(p.id) && matchesPerson(p, query))
    .slice(0, MAX_RESULTS);
  const active = Math.min(activeIndex, matches.length - 1);

  function pick(person: PersonSummary) {
    setQuery("");
    setActiveIndex(0);
    onPick(person);
  }

  function moveActive(step: number) {
    if (matches.length === 0) return;
    setActiveIndex((active + step + matches.length) % matches.length);
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      moveActive(e.key === "ArrowDown" ? 1 : -1);
    } else if (e.key === "Enter") {
      // Never submit a surrounding form from the search box.
      e.preventDefault();
      if (matches[active]) pick(matches[active]);
    }
  }

  return (
    <div className="space-y-1.5">
      <Input
        role="combobox"
        aria-label={placeholder}
        aria-expanded={matches.length > 0}
        aria-controls={listId}
        aria-activedescendant={
          matches[active] ? `${listId}-${matches[active].id}` : undefined
        }
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActiveIndex(0);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
      />
      {matches.length === 0 ? (
        <p className="px-1 py-2 text-xs text-ink-subtle">
          {error
            ? error.message
            : isPending
              ? "Loading..."
              : query
                ? `No one matches "${query}".`
                : "No one to choose from yet."}
        </p>
      ) : (
        <div
          id={listId}
          role="listbox"
          className="max-h-64 space-y-0.5 overflow-y-auto"
        >
          {matches.map((person, index) => (
            <div
              key={person.id}
              className={cn(
                "flex items-center gap-1 rounded-lg pr-2",
                index === active && "bg-leaf-wash",
              )}
            >
              <button
                type="button"
                id={`${listId}-${person.id}`}
                role="option"
                aria-selected={index === active}
                tabIndex={-1}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => pick(person)}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-2 py-1.5 text-left"
              >
                <Avatar person={person} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">
                    {fullName(person)}
                  </span>
                  <span className="block truncate text-xs text-ink-subtle">
                    {formatLifespan(person.birth_date, person.death_date)}
                  </span>
                </span>
              </button>
              {renderActions?.(person)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Picks one person, or several when `multiple` is set. */
export function PersonPicker({
  value,
  onChange,
  multiple = false,
  excludeIds = [],
}: {
  value: number[];
  onChange: (ids: number[]) => void;
  multiple?: boolean;
  excludeIds?: number[];
}) {
  const { data: people = [] } = useQuery({
    queryKey: ["people"],
    queryFn: api.listPeople,
  });
  const selected = people.filter((p) => value.includes(p.id));

  return (
    <div className="space-y-1.5">
      {selected.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((person) => (
            <PersonChip
              key={person.id}
              person={person}
              onRemove={() => onChange(value.filter((id) => id !== person.id))}
            />
          ))}
        </div>
      ) : null}
      {multiple || value.length === 0 ? (
        <PersonSearch
          excludeIds={[...excludeIds, ...value]}
          onPick={(p) => onChange(multiple ? [...value, p.id] : [p.id])}
        />
      ) : null}
    </div>
  );
}

function PersonChip({
  person,
  onRemove,
}: {
  person: PersonSummary;
  onRemove: () => void;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-leaf bg-leaf-wash py-1 pl-2.5 pr-1.5 text-xs font-medium text-leaf-dark">
      {fullName(person)}
      <button
        type="button"
        aria-label={`Remove ${fullName(person)}`}
        onClick={onRemove}
        className="cursor-pointer rounded-full p-0.5 hover:bg-leaf-line"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}
