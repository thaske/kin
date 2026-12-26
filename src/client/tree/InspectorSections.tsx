import {
  ChevronRight,
  ExternalLink,
  Paperclip,
  Pencil,
  Plus,
} from "lucide-react";
import type { ReactNode } from "react";
import { formatDate } from "../../shared/dates";
import type {
  FactWithNotes,
  Note,
  Person,
  PersonProfile,
} from "../../shared/types";
import { HintCard } from "../components/HintCard";
import { Button, LinkedText } from "../components/ui/primitives";
import { cn } from "../lib/utils";
import type { LifeEvent, ProfileGap } from "./lifeEvents";

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="px-5 py-4">
      <div className="mb-2 flex h-6 items-center justify-between">
        <h3 className="text-xs font-semibold text-ink-muted">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-mr-2 h-6 px-2 text-leaf"
      onClick={onClick}
    >
      <Plus className="h-3 w-3" />
      {label}
    </Button>
  );
}

export function InspectorHints({
  hints,
  notes,
  person,
}: {
  hints: FactWithNotes[];
  notes: Note[];
  person: Person;
}) {
  if (hints.length === 0) return null;
  const noteById = new Map(notes.map((note) => [note.id, note]));
  return (
    <Section title={hints.length === 1 ? "1 hint" : `${hints.length} hints`}>
      <div className="space-y-2.5">
        {hints.map((hint) => (
          <HintCard
            key={hint.id}
            factId={hint.id}
            fact={hint}
            notes={hint.notes.map((note) => noteById.get(note.id) ?? note)}
            vitals={person}
          />
        ))}
      </div>
    </Section>
  );
}

/** Quiet facts about a fact: age at the time, doubt, and backing notes. */
function eventRemarks({ age, fact }: LifeEvent): string {
  const sources = fact?.notes.length ?? 0;
  return [
    age !== null ? `age ${age}` : null,
    fact && fact.confidence !== "verified" ? fact.confidence : null,
    sources > 0 ? `${sources} source${sources === 1 ? "" : "s"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

function LifeEventRow({
  event,
  onEdit,
  onOpenPerson,
}: {
  event: LifeEvent;
  /** Absent for events told by a relative's record. */
  onEdit?: () => void;
  onOpenPerson: (id: number) => void;
}) {
  const { person } = event;
  const remarks = eventRemarks(event);
  return (
    <li className="group grid grid-cols-[76px_minmax(0,1fr)_24px] gap-x-3 py-1.5">
      <span className="pt-px text-xs leading-5 text-ink-subtle tabular-nums">
        {formatDate(event.date)}
      </span>
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <p className="text-sm leading-5 text-ink">
          <span className={cn(!person && "font-medium")}>{event.title}</span>
          {person ? (
            <>
              {" "}
              <button
                type="button"
                onClick={() => onOpenPerson(person.id)}
                className="cursor-pointer text-left font-medium hover:text-leaf hover:underline"
              >
                {person.name}
              </button>
            </>
          ) : null}
        </p>
        {event.details.map((detail) => (
          <p key={detail} className="text-xs leading-relaxed text-ink-soft">
            <LinkedText text={detail} />
          </p>
        ))}
        {remarks ? (
          <p className="text-[11px] leading-relaxed text-ink-subtle">
            {remarks}
          </p>
        ) : null}
      </div>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${event.title.toLowerCase()}`}
          title="Edit"
          className="reveal-on-hover flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint hover:bg-leaf-wash hover:text-leaf"
        >
          <Pencil className="h-3 w-3" />
        </button>
      ) : null}
    </li>
  );
}

export function InspectorLife({
  story,
  onAddFact,
  onEditFact,
  onEditPerson,
  onOpenPerson,
}: {
  story: { dated: LifeEvent[]; undated: LifeEvent[] };
  onAddFact: () => void;
  onEditFact: (fact: FactWithNotes) => void;
  onEditPerson: () => void;
  onOpenPerson: (id: number) => void;
}) {
  const { dated, undated } = story;

  function editorFor({ fact, person }: LifeEvent) {
    if (fact) return () => onEditFact(fact);
    return person ? undefined : onEditPerson;
  }
  const renderRows = (events: LifeEvent[]) => (
    <ol>
      {events.map((event) => (
        <LifeEventRow
          key={event.key}
          event={event}
          onEdit={editorFor(event)}
          onOpenPerson={onOpenPerson}
        />
      ))}
    </ol>
  );

  return (
    <Section
      title="Life"
      action={<AddButton label="Add fact" onClick={onAddFact} />}
    >
      {dated.length + undated.length === 0 ? (
        <p className="text-xs text-ink-subtle">Nothing recorded yet.</p>
      ) : null}
      {dated.length > 0 ? renderRows(dated) : null}
      {undated.length > 0 ? (
        <>
          {dated.length > 0 ? (
            <h4 className="mt-3 text-xs text-ink-subtle">Date unknown</h4>
          ) : null}
          {renderRows(undated)}
        </>
      ) : null}
    </Section>
  );
}

function NoteRow({ note }: { note: Note }) {
  return (
    <details className="group/note -mx-2 rounded-lg px-2 py-1.5 open:bg-panel hover:bg-panel">
      <summary className="flex cursor-pointer list-none items-start gap-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform group-open/note:rotate-90" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <span className="block text-sm leading-snug text-ink">
            {note.title || `Note #${note.id}`}
          </span>
          <span className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-ink-subtle group-open/note:hidden">
            {note.body}
          </span>
        </span>
        {note.file_path ? (
          <Paperclip className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-faint" />
        ) : null}
      </summary>
      <div className="mt-1 space-y-1.5 pl-5.5 text-xs leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
        <p className="whitespace-pre-wrap">
          <LinkedText text={note.body} />
        </p>
        {note.source ? (
          <p className="text-ink-subtle">
            Source: <LinkedText text={note.source} />
          </p>
        ) : null}
        {note.file_path ? (
          <a
            href={`/uploads/${note.file_path}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-leaf hover:underline"
          >
            View attachment
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : null}
      </div>
    </details>
  );
}

export function InspectorNotes({
  notes,
  onAddNote,
}: {
  notes: Note[];
  onAddNote: () => void;
}) {
  return (
    <Section
      title="Notes"
      action={<AddButton label="Add note" onClick={onAddNote} />}
    >
      {notes.length === 0 ? (
        <p className="text-xs text-ink-subtle">No notes yet.</p>
      ) : (
        notes.map((note) => <NoteRow key={note.id} note={note} />)
      )}
    </Section>
  );
}

const GAP_LABELS: Record<ProfileGap, { missing: string; action: string }> = {
  birth: { missing: "No birth date", action: "Add date" },
  death: { missing: "No death date", action: "Add date" },
  parents: { missing: "Parents unknown", action: "Add parent" },
  parent: { missing: "Only one parent known", action: "Add parent" },
};

export function InspectorGaps({
  gaps,
  person,
  onFill,
}: {
  gaps: ProfileGap[];
  person: PersonProfile["person"];
  onFill: (gap: ProfileGap) => void;
}) {
  if (gaps.length === 0) return null;
  return (
    <Section title={`Missing about ${person.first_name}`}>
      <ul className="space-y-1.5">
        {gaps.map((gap) => (
          <li key={gap}>
            <button
              type="button"
              onClick={() => onFill(gap)}
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2 text-left text-xs text-ink-muted transition-colors hover:border-leaf hover:bg-leaf-wash"
            >
              <span className="flex-1">{GAP_LABELS[gap].missing}</span>
              <span className="font-medium text-leaf">
                {GAP_LABELS[gap].action}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
