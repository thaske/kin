import { Pencil, Trash2 } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { flushSync } from "react-dom";
import { Link } from "react-router-dom";
import { formatDate } from "../../../shared/dates";
import type { FactWithNotes, PersonProfile } from "../../../shared/types";
import { api } from "../../api";
import { LoadMore } from "../../components/ui/LoadMore";
import { AddButton, Remarks } from "../../components/ui/primitives";
import { useLazyItems } from "../../lib/lazyList";
import { buildLifeStory, type LifeEvent } from "../../lib/lifeEvents";
import { treePath } from "../../lib/trees";
import { relinkNotes, useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { cn, formatFactType } from "../../lib/utils";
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

function EventTitle({
  event,
  linkClassName,
}: {
  event: LifeEvent;
  linkClassName?: string;
}) {
  const { person } = event;
  return (
    <span className="block text-sm leading-5 text-ink">
      <span className={cn(!person && "font-medium")}>{event.title}</span>
      {person ? (
        <>
          {" "}
          <Link
            to={treePath(`/people/${person.slug}`)}
            className={cn(
              "font-medium hover:text-leaf hover:underline",
              linkClassName,
            )}
          >
            {person.name}
          </Link>
        </>
      ) : null}
    </span>
  );
}

function milestoneDotClass(type: string): string {
  if (type === "birth") return "border-leaf bg-leaf-wash";
  if (type === "death") return "border-ink-muted bg-line";
  return "border-line-strong bg-page";
}

/** Vital anchor or family milestone derived from the person or their relatives. */
function MilestoneRow({ event }: { event: LifeEvent }) {
  return (
    <li className="relative flex gap-3 pl-7.5 py-1.5">
      <TimelineDot className={milestoneDotClass(event.type)} />
      <TimelineDate date={event.date} age={event.age} />
      <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <EventTitle event={event} />
      </div>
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
  event,
  fact,
  leading,
  selected,
  sources,
  onSelect,
  onEdit,
  onDelete,
}: {
  event: LifeEvent;
  fact: FactWithNotes;
  leading?: ReactNode;
  selected: boolean;
  sources: ReactNode;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const sourceCount = fact.notes.length;
  const remarks = [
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
          "relative flex items-start rounded-lg transition-colors",
          selected ? "bg-leaf-wash" : "hover:bg-hover",
        )}
      >
        <button
          type="button"
          onClick={selectInPlace}
          aria-pressed={selected}
          aria-label={
            event.person ? `${event.title} ${event.person.name}` : event.title
          }
          className="absolute inset-0 cursor-pointer rounded-lg"
        />
        <div className="pointer-events-none flex min-w-0 flex-1 gap-3 py-1.5 pl-2.5 [overflow-wrap:anywhere]">
          {leading}
          <span className="min-w-0 flex-1">
            <EventTitle
              event={event}
              linkClassName="pointer-events-auto relative z-10"
            />
            {event.details.map((detail, index) => (
              <span
                key={detail}
                className={cn(
                  "block whitespace-pre-line",
                  index === 0
                    ? "text-sm text-ink-soft"
                    : "mt-0.5 text-xs leading-5 text-ink-muted",
                )}
              >
                {splitDetails(detail)}
              </span>
            ))}
            <Remarks className="mt-0.5" items={remarks} />
          </span>
        </div>

        <div className="relative z-10 flex shrink-0 gap-0.5 p-1.5 reveal-on-hover">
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

export function ProfileTimelineColumn({
  profile,
  selectedFactId,
  sources,
  onSelectFact,
  onAddFact,
  onEditFact,
}: {
  profile: PersonProfile;
  selectedFactId: number | null;
  /** The selected fact's sources, shown under it where there is no room beside. */
  sources: ReactNode;
  onSelectFact: (factId: number | null) => void;
  onAddFact: () => void;
  onEditFact: (fact: FactWithNotes) => void;
}) {
  const { person } = profile;
  const removal = useUndoableRemoval();
  const story = buildLifeStory(profile, { includeAliases: true });
  const dated = useLazyItems(story.dated);
  const undated = useLazyItems(story.undated);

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

  const hasTimeline = story.dated.length > 0;
  const hasUndated = story.undated.length > 0;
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
            {dated.items.map((event) => {
              const { fact } = event;
              if (!fact) {
                return <MilestoneRow key={event.key} event={event} />;
              }
              return (
                <li key={event.key} className="group relative pl-5">
                  <TimelineDot
                    className={
                      selectedFactId === fact.id
                        ? "border-leaf bg-leaf"
                        : "border-ink-faint bg-surface"
                    }
                  />
                  <FactRow
                    event={event}
                    fact={fact}
                    leading={<TimelineDate date={event.date} age={event.age} />}
                    selected={selectedFactId === fact.id}
                    sources={sources}
                    onSelect={() =>
                      onSelectFact(selectedFactId === fact.id ? null : fact.id)
                    }
                    onEdit={() => onEditFact(fact)}
                    onDelete={() => deleteFact(fact)}
                  />
                </li>
              );
            })}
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
            {undated.items.map((event) => {
              const { fact } = event;
              if (!fact) return null;
              return (
                <li key={event.key} className="group -mx-2.5">
                  <FactRow
                    event={event}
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
              );
            })}
          </ul>
          <LoadMore more={undated.more} />
        </ProfileSection>
      ) : null}
    </div>
  );
}
