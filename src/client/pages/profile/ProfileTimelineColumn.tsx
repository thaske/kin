import { Pencil, Trash2 } from "lucide-react";
import { Fragment, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { formatDate, isBefore } from "../../../shared/dates";
import type { FactWithNotes, Person } from "../../../shared/types";
import { api } from "../../api";
import { LoadMore } from "../../components/ui/LoadMore";
import { AddButton, Remarks } from "../../components/ui/primitives";
import { useLazyItems } from "../../lib/lazyList";
import { relinkNotes, useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { ageAtEvent, cn, formatFactType } from "../../lib/utils";
import { ProfileSection } from "./ProfileSection";

function TimelineDot({ className }: { className: string }) {
  return (
    <span
      className={cn(
        "absolute left-0 top-2.5 h-3.5 w-3.5 rounded-full border-2 transition-colors",
        className,
      )}
    />
  );
}

/** When it happened, in a column of its own so dates line up down the rail. */
function TimelineDate({
  date,
  age,
}: {
  date: string | null;
  age: string | null;
}) {
  return (
    <span className="w-22 shrink-0 text-xs leading-5 text-ink-subtle tabular-nums">
      {date ? <span className="block">{formatDate(date, "short")}</span> : null}
      {age !== null ? <span className="block">age {age}</span> : null}
    </span>
  );
}

/** Birth or death as recorded on the person rather than as a fact. */
function TimelineAnchor({
  title,
  date,
  age,
  dotClass,
}: {
  title: string;
  date: string;
  age: string | null;
  dotClass: string;
}) {
  return (
    <li className="relative flex gap-3 pl-7.5 py-1.5">
      <TimelineDot className={dotClass} />
      <TimelineDate date={date} age={age} />
      <p className="text-sm font-medium text-ink">{title}</p>
    </li>
  );
}

/** Imported records run "Label: value; Label: value" together; give each a line. */
function splitDetails(value: string): string {
  return value.replace(/;\s+(?=[A-Z][^:;]*:\s)/g, "\n");
}

/** Enough of a fact to tell it from others of its type. */
function shorten(value: string): string {
  return value.length > 50 ? `${value.slice(0, 50).trimEnd()}…` : value;
}

function FactRow({
  fact,
  leading,
  selected,
  sources,
  onSelect,
  onEdit,
  onDelete,
}: {
  fact: FactWithNotes;
  leading?: ReactNode;
  selected: boolean;
  sources: ReactNode;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const sourceCount = fact.notes.length;
  // Imported facts often carry the place as their value too.
  const place =
    fact.place && !fact.value.includes(fact.place) ? fact.place : null;
  const remarks = [
    fact.confidence,
    sourceCount > 0
      ? `${sourceCount} citation${sourceCount === 1 ? "" : "s"}`
      : null,
  ];
  /** Sources opening or closing further up must not move the fact just pressed. */
  function selectInPlace({ currentTarget }: MouseEvent<HTMLButtonElement>) {
    const { top } = currentTarget.getBoundingClientRect();
    flushSync(onSelect);
    window.scrollBy(0, currentTarget.getBoundingClientRect().top - top);
  }
  const actionClass =
    "flex h-6 w-6 items-center justify-center rounded text-ink-faint transition-colors cursor-pointer";
  return (
    <>
      <div
        className={cn(
          "flex items-start rounded-lg transition-colors",
          selected ? "bg-leaf-wash" : "hover:bg-hover",
        )}
      >
        <button
          type="button"
          onClick={selectInPlace}
          aria-pressed={selected}
          className="flex min-w-0 flex-1 gap-3 py-1.5 pl-2.5 text-left cursor-pointer [overflow-wrap:anywhere]"
        >
          {leading}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-ink">
              {formatFactType(fact.type)}
            </span>
            <span className="block whitespace-pre-line text-sm text-ink-soft">
              {splitDetails(fact.value)}
            </span>
            {place ? (
              <span className="mt-0.5 block text-xs leading-5 text-ink-muted">
                {place}
              </span>
            ) : null}
            <Remarks className="mt-0.5" items={remarks} />
          </span>
        </button>

        <div className="flex shrink-0 gap-0.5 p-1.5 reveal-on-hover">
          <button
            type="button"
            onClick={onEdit}
            className={cn(actionClass, "hover:bg-surface hover:text-leaf")}
            title="Edit fact"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className={cn(
              actionClass,
              "hover:bg-danger-wash hover:text-danger",
            )}
            title="Delete fact"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
      {selected ? (
        <div className="pt-4 pb-6 pl-2.5 lg:hidden">{sources}</div>
      ) : null}
    </>
  );
}

/** A fact with the same date already tells it; a differing date still shows. */
function isTold(facts: FactWithNotes[], type: "birth" | "death", date: string) {
  return facts.some((fact) => fact.type === type && fact.date === date);
}

function DeathAnchor({
  person: { birth_date, death_date },
  facts,
}: {
  person: Person;
  facts: FactWithNotes[];
}) {
  if (!death_date || isTold(facts, "death", death_date)) return null;
  return (
    <TimelineAnchor
      title="Death"
      date={death_date}
      age={ageAtEvent(birth_date, death_date)}
      dotClass="border-ink-muted bg-line"
    />
  );
}

/** A burial or a probate comes after the death, not before it. */
function findAfterDeath(facts: FactWithNotes[], death: string | null) {
  if (!death) return [];
  const first = facts.findIndex(
    ({ type, date }) =>
      type === "burial" || (date !== null && isBefore(death, date)),
  );
  return first < 0 ? [] : facts.slice(first);
}

export function ProfileTimelineColumn({
  person,
  facts,
  selectedFactId,
  sources,
  onSelectFact,
  onAddFact,
  onEditFact,
}: {
  person: Person;
  facts: FactWithNotes[];
  selectedFactId: number | null;
  /** The selected fact's sources, shown under it where there is no room beside. */
  sources: ReactNode;
  onSelectFact: (factId: number | null) => void;
  onAddFact: () => void;
  onEditFact: (fact: FactWithNotes) => void;
}) {
  const removal = useUndoableRemoval();
  const datedFacts = facts.filter((fact) => Boolean(fact.date));
  const undatedFacts = facts.filter((fact) => !fact.date);
  const dated = useLazyItems(datedFacts);
  const undated = useLazyItems(undatedFacts);

  const deleteFact = (fact: FactWithNotes) => {
    onSelectFact(null);
    removal.mutate({
      message: `Deleted ${formatFactType(fact.type).toLowerCase()}: ${shorten(fact.value)}`,
      remove: () => api.deleteFact(fact.id),
      restore: async () => {
        const restored = await api.addFact(person.id, {
          type: fact.type,
          value: fact.value,
          date: fact.date,
          place: fact.place,
          confidence: fact.confidence,
          created_by: fact.created_by,
        });
        await relinkNotes(fact.notes, (note) =>
          api.linkFactToNote(restored.id, note.id),
        );
      },
    });
  };

  const deathAnchor = <DeathAnchor person={person} facts={datedFacts} />;
  const afterDeath = findAfterDeath(datedFacts, person.death_date);

  const hasTimeline =
    datedFacts.length > 0 ||
    Boolean(person.birth_date) ||
    Boolean(person.death_date);
  const hasUndated = undatedFacts.length > 0;
  const addAction = <AddButton label="Add fact" onClick={onAddFact} />;

  if (!hasTimeline && !hasUndated) {
    return (
      <ProfileSection title="Facts" action={addAction}>
        <p className="text-xs text-ink-subtle">No facts yet.</p>
      </ProfileSection>
    );
  }

  return (
    <div className="space-y-8">
      {hasTimeline ? (
        <ProfileSection title="Timeline" action={addAction}>
          <ol className="relative space-y-2 before:absolute before:left-1.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-line-strong">
            {person.birth_date &&
            !isTold(datedFacts, "birth", person.birth_date) ? (
              <TimelineAnchor
                title="Birth"
                date={person.birth_date}
                age={null}
                dotClass="border-leaf bg-leaf-wash"
              />
            ) : null}
            {dated.items.map((fact) => (
              <Fragment key={fact.id}>
                {fact === afterDeath[0] ? deathAnchor : null}
                <li className="group relative pl-5">
                  <TimelineDot
                    className={
                      selectedFactId === fact.id
                        ? "border-leaf bg-leaf"
                        : "border-ink-faint bg-surface"
                    }
                  />
                  <FactRow
                    fact={fact}
                    leading={
                      <TimelineDate
                        date={fact.date}
                        age={
                          fact.type === "birth" || afterDeath.includes(fact)
                            ? null
                            : ageAtEvent(person.birth_date, fact.date)
                        }
                      />
                    }
                    selected={selectedFactId === fact.id}
                    sources={sources}
                    onSelect={() =>
                      onSelectFact(selectedFactId === fact.id ? null : fact.id)
                    }
                    onEdit={() => onEditFact(fact)}
                    onDelete={() => deleteFact(fact)}
                  />
                </li>
              </Fragment>
            ))}
            {!dated.more.hasMore && afterDeath.length === 0
              ? deathAnchor
              : null}
          </ol>
          <LoadMore more={dated.more} />
        </ProfileSection>
      ) : null}

      {hasUndated ? (
        <ProfileSection
          title={hasTimeline ? "Other facts" : "Facts"}
          action={hasTimeline ? undefined : addAction}
        >
          <ul className="space-y-1">
            {undated.items.map((fact) => (
              <li key={fact.id} className="group -mx-2.5">
                <FactRow
                  fact={fact}
                  selected={selectedFactId === fact.id}
                  sources={sources}
                  onSelect={() =>
                    onSelectFact(selectedFactId === fact.id ? null : fact.id)
                  }
                  onEdit={() => onEditFact(fact)}
                  onDelete={() => deleteFact(fact)}
                />
              </li>
            ))}
          </ul>
          <LoadMore more={undated.more} />
        </ProfileSection>
      ) : null}
    </div>
  );
}
