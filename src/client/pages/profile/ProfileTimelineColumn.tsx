import {
  Calendar,
  FileText,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatDate } from "../../../shared/dates";
import type { FactWithNotes, Person } from "../../../shared/types";
import { api } from "../../api";
import { Badge, Button, toneForValue } from "../../components/ui/primitives";
import { useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { ageAtEvent, cn, formatFactType } from "../../lib/utils";

function TimelineFactCard({
  fact,
  birthDate,
  selected,
  onSelect,
  onEdit,
  onDelete,
}: {
  fact: FactWithNotes;
  birthDate: string | null;
  selected: boolean;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const age = ageAtEvent(birthDate, fact.date);
  return (
    <div className="relative group">
      <span
        className={cn(
          "absolute -left-5 top-4 h-3.5 w-3.5 rounded-full border-2 transition-colors",
          selected ? "border-leaf bg-leaf" : "border-ink-faint bg-white",
        )}
      />
      <div
        className={cn(
          "relative rounded-xl border transition-all",
          selected
            ? "border-leaf bg-leaf-mist ring-2 ring-leaf/15"
            : "border-line bg-white hover:border-line-bold hover:bg-panel",
        )}
      >
        <button
          type="button"
          onClick={onSelect}
          className="w-full p-3.5 text-left cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-ink">
                {formatFactType(fact.type)}
              </span>
              <Badge tone={toneForValue(fact.confidence)}>
                {fact.confidence}
              </Badge>
              {fact.created_by === "agent" ? (
                <Badge tone="stone">
                  <Sparkles className="h-2.5 w-2.5" />
                  agent
                </Badge>
              ) : null}
            </div>
            {age !== null ? (
              <span className="text-[11px] font-medium text-ink-subtle shrink-0">
                Age {age}
              </span>
            ) : null}
          </div>

          <p className="mt-1 text-sm text-ink">{fact.value}</p>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-ink-subtle">
            {fact.date ? (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatDate(fact.date)}
              </span>
            ) : null}
            {fact.place ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {fact.place}
              </span>
            ) : null}
            {fact.notes.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-leaf font-medium">
                <FileText className="h-3 w-3" />
                {fact.notes.length} source{fact.notes.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
        </button>

        <div className="absolute -right-2 -top-2 flex gap-1 reveal-on-hover">
          <button
            type="button"
            onClick={onEdit}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-line bg-white text-ink-subtle shadow-xs hover:border-leaf-line hover:bg-leaf-wash hover:text-leaf transition-colors cursor-pointer"
            title="Edit fact"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="flex h-6 w-6 items-center justify-center rounded-full border border-line bg-white text-ink-subtle shadow-xs hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
            title="Delete fact"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProfileTimelineColumn({
  person,
  facts,
  selectedFactId,
  onSelectFact,
  onAddFact,
  onEditFact,
}: {
  person: Person;
  facts: FactWithNotes[];
  selectedFactId: number | null;
  onSelectFact: (factId: number | null) => void;
  onAddFact: () => void;
  onEditFact: (fact: FactWithNotes) => void;
}) {
  const removal = useUndoableRemoval();

  const deleteFact = (fact: FactWithNotes) => {
    onSelectFact(null);
    removal.mutate({
      message: `Deleted ${formatFactType(fact.type).toLowerCase()} fact`,
      remove: () => api.deleteFact(fact.id),
      restore: () =>
        api.addFact(person.id, {
          type: fact.type,
          value: fact.value,
          date: fact.date,
          place: fact.place,
          confidence: fact.confidence,
          created_by: fact.created_by,
          note_ids: fact.notes.map((n) => n.id),
        }),
    });
  };

  return (
    <section className="rounded-2xl border border-line bg-white shadow-2xs overflow-hidden">
      <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
        <h2 className="text-sm font-semibold text-ink">Facts</h2>
        <Button variant="outline" size="sm" onClick={onAddFact}>
          <Plus className="h-3.5 w-3.5" />
          Add Fact
        </Button>
      </div>

      <div className="p-4">
        <div className="relative pl-5 space-y-3 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-line">
          {/* Birth anchor */}
          {person.birth_date ? (
            <div className="relative">
              <span className="absolute -left-5 top-3.5 h-3.5 w-3.5 rounded-full border-2 border-leaf bg-leaf-wash" />
              <div className="rounded-xl border border-line-soft bg-panel px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-leaf-dark">
                    Birth
                  </span>
                  <span className="text-[11px] font-medium text-ink-subtle">
                    Age 0
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-soft">
                  <Calendar className="h-3 w-3 text-ink-subtle" />
                  {formatDate(person.birth_date)}
                </div>
              </div>
            </div>
          ) : null}

          {/* Recorded facts */}
          {facts.map((fact) => (
            <TimelineFactCard
              key={fact.id}
              fact={fact}
              birthDate={person.birth_date}
              selected={selectedFactId === fact.id}
              onSelect={() =>
                onSelectFact(selectedFactId === fact.id ? null : fact.id)
              }
              onEdit={() => onEditFact(fact)}
              onDelete={() => deleteFact(fact)}
            />
          ))}

          {/* Death anchor */}
          {person.death_date ? (
            <div className="relative">
              <span className="absolute -left-5 top-3.5 h-3.5 w-3.5 rounded-full border-2 border-ink-muted bg-line" />
              <div className="rounded-xl border border-line-soft bg-panel px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-soft">
                    Death
                  </span>
                  {ageAtEvent(person.birth_date, person.death_date) !== null ? (
                    <span className="text-[11px] font-medium text-ink-subtle">
                      Age {ageAtEvent(person.birth_date, person.death_date)}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-ink-soft">
                  <Calendar className="h-3 w-3 text-ink-subtle" />
                  {formatDate(person.death_date)}
                </div>
              </div>
            </div>
          ) : null}

          {facts.length === 0 && !person.birth_date && !person.death_date ? (
            <p className="py-6 text-center text-xs text-ink-subtle">
              No facts yet.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
