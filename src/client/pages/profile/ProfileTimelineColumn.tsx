import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  FileText,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api, type FactWithNotes, type Person } from "../../api";
import { Badge, Button, toneForValue } from "../../components/ui/primitives";
import { ageAtEvent, cn, formatDate, formatFactType } from "../../lib/utils";

function TimelineFactCard({
  fact,
  birthDate,
  selected,
  onSelect,
  onDelete,
}: {
  fact: FactWithNotes;
  birthDate: string | null;
  selected: boolean;
  onSelect: () => void;
  onDelete: () => void;
}) {
  const age = ageAtEvent(birthDate, fact.date);
  return (
    <div className="relative group">
      <span
        className={cn(
          "absolute -left-5 top-4 h-3.5 w-3.5 rounded-full border-2 transition-colors",
          selected
            ? "border-[#2D6A4F] bg-[#2D6A4F]"
            : "border-[#A8A29E] bg-white",
        )}
      />
      <div
        className={cn(
          "relative rounded-xl border transition-all",
          selected
            ? "border-[#2D6A4F] bg-[#F3F9F5] ring-2 ring-[#2D6A4F]/15"
            : "border-[#E8E3D9] bg-white hover:border-[#C7C0B2] hover:bg-[#FAF9F6]",
        )}
      >
        <button
          type="button"
          onClick={onSelect}
          className="w-full p-3.5 pr-9 text-left cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-[#1C1917]">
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
              <span className="text-[11px] font-medium text-[#78716C] shrink-0">
                Age {age}
              </span>
            ) : null}
          </div>

          <p className="mt-1 text-sm text-[#292524]">{fact.value}</p>

          <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#78716C]">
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
              <span className="inline-flex items-center gap-1 text-[#2D6A4F] font-medium">
                <FileText className="h-3 w-3" />
                {fact.notes.length} source{fact.notes.length === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>
        </button>

        <button
          type="button"
          onClick={onDelete}
          className="absolute right-2.5 top-3 rounded p-1 text-[#A8A29E] opacity-0 group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 transition-all cursor-pointer"
          title="Delete fact"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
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
}: {
  person: Person;
  facts: FactWithNotes[];
  selectedFactId: number | null;
  onSelectFact: (factId: number | null) => void;
  onAddFact: () => void;
}) {
  const qc = useQueryClient();

  const deleteFactMutation = useMutation({
    mutationFn: (factId: number) => api.deleteFact(factId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["person", person.id] });
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["tree"] });
      onSelectFact(null);
    },
  });

  return (
    <section className="rounded-2xl border border-[#E5E0D5] bg-white shadow-2xs overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#EFECE4] px-4 py-3">
        <div>
          <h2 className="font-serif text-base font-semibold text-[#1C1917]">
            Facts & Timeline
          </h2>
          <p className="text-[11px] text-[#78716C]">
            Click a fact to highlight its linked sources
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onAddFact}>
          <Plus className="h-3.5 w-3.5" />
          Add Fact
        </Button>
      </div>

      <div className="p-4">
        <div className="relative pl-5 space-y-3 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-0.5 before:bg-[#E5E0D5]">
          {/* Birth anchor */}
          {person.birth_date ? (
            <div className="relative">
              <span className="absolute -left-5 top-3.5 h-3.5 w-3.5 rounded-full border-2 border-[#2D6A4F] bg-[#E6F4EC]" />
              <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1B4332]">
                    Birth
                  </span>
                  <span className="text-[11px] font-medium text-[#78716C]">
                    Age 0
                  </span>
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-[#44403C]">
                  <Calendar className="h-3 w-3 text-[#78716C]" />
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
              onDelete={() => deleteFactMutation.mutate(fact.id)}
            />
          ))}

          {/* Death anchor */}
          {person.death_date ? (
            <div className="relative">
              <span className="absolute -left-5 top-3.5 h-3.5 w-3.5 rounded-full border-2 border-[#57534E] bg-[#E7E5E4]" />
              <div className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] px-3.5 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#44403C]">
                    Death
                  </span>
                  {ageAtEvent(person.birth_date, person.death_date) !== null ? (
                    <span className="text-[11px] font-medium text-[#78716C]">
                      Age {ageAtEvent(person.birth_date, person.death_date)}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 flex items-center gap-1.5 text-xs text-[#44403C]">
                  <Calendar className="h-3 w-3 text-[#78716C]" />
                  {formatDate(person.death_date)}
                </div>
              </div>
            </div>
          ) : null}

          {facts.length === 0 && !person.birth_date && !person.death_date ? (
            <p className="py-6 text-center text-xs text-[#78716C]">
              No timeline events yet. Add a birth date or life fact to start
              building this timeline.
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
