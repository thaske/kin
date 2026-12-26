import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { api, type FactConfidence } from "../api";
import { cn, fullName } from "../lib/utils";
import {
  Button,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Select,
} from "./ui/primitives";

const FACT_TYPE_PRESETS = [
  "birth",
  "residence",
  "occupation",
  "employer",
  "education",
  "marriage",
  "military",
  "immigration",
  "death",
  "burial",
  "nickname",
];

export function AddFactDialog({
  open,
  onClose,
  personId: fixedPersonId,
  defaultNoteId,
}: {
  open: boolean;
  onClose: () => void;
  personId?: number;
  defaultNoteId?: number;
}) {
  const qc = useQueryClient();
  const [personId, setPersonId] = useState<string>("");
  const [type, setType] = useState("residence");
  const [value, setValue] = useState("");
  const [date, setDate] = useState("");
  const [place, setPlace] = useState("");
  const [confidence, setConfidence] = useState<FactConfidence>("unverified");
  const [noteIds, setNoteIds] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const { data: people = [] } = useQuery({
    queryKey: ["people"],
    queryFn: () => api.listPeople(),
    enabled: open && !fixedPersonId,
  });

  const { data: notes = [] } = useQuery({
    queryKey: ["notes"],
    queryFn: () => api.listNotes(),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setPersonId(fixedPersonId ? String(fixedPersonId) : "");
    setType("residence");
    setValue("");
    setDate("");
    setPlace("");
    setConfidence("unverified");
    setNoteIds(defaultNoteId ? [defaultNoteId] : []);
    setError(null);
  }, [open, fixedPersonId, defaultNoteId]);

  const mutation = useMutation({
    mutationFn: async () => {
      const targetPersonId = fixedPersonId ?? Number(personId);
      if (!targetPersonId) throw new Error("Please choose a person.");
      return api.addFact(targetPersonId, {
        type,
        value,
        date: date || null,
        place: place || null,
        confidence,
        note_ids: noteIds,
      });
    },
    onSuccess: () => {
      const targetPersonId = fixedPersonId ?? Number(personId);
      qc.invalidateQueries({ queryKey: ["person", targetPersonId] });
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["tree"] });
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  function toggleNote(id: number) {
    setNoteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Add Life Fact"
      subtitle="Add a dated event or attribute to the chronological timeline."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorAlert message={error} />

        {!fixedPersonId ? (
          <Field label="Person *">
            <Select
              required
              value={personId}
              onChange={(e) => setPersonId(e.target.value)}
            >
              <option value="">Choose a person...</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {fullName(p)}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Event / Fact Type *">
            <Input
              required
              list="fact-type-presets"
              value={type}
              onChange={(e) => setType(e.target.value)}
              placeholder="e.g. residence, occupation"
            />
            <datalist id="fact-type-presets">
              {FACT_TYPE_PRESETS.map((preset) => (
                <option key={preset} value={preset} />
              ))}
            </datalist>
          </Field>
          <Field label="Confidence">
            <Select
              value={confidence}
              onChange={(e) => setConfidence(e.target.value as FactConfidence)}
            >
              <option value="verified">Verified</option>
              <option value="likely">Likely</option>
              <option value="unverified">Unverified</option>
            </Select>
          </Field>
        </div>

        <Field label="Description / Value *">
          <Input
            required
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. 418 Fillmore Ave, or High school history teacher"
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Date" hint="YYYY-MM-DD">
            <Input
              value={date}
              onChange={(e) => setDate(e.target.value)}
              placeholder="e.g. 1940"
            />
          </Field>
          <Field label="Place">
            <Input
              value={place}
              onChange={(e) => setPlace(e.target.value)}
              placeholder="e.g. Buffalo, NY"
            />
          </Field>
        </div>

        {notes.length > 0 ? (
          <Field label="Link Supporting Sources / Notes">
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
              {notes.map((n) => {
                const active = noteIds.includes(n.id);
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => toggleNote(n.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer max-w-[220px] truncate",
                      active
                        ? "border-[#2D6A4F] bg-[#E6F4EC] text-[#1B4332] font-medium"
                        : "border-[#DDD7CB] bg-white text-[#57534E] hover:bg-[#F7F5F0]",
                    )}
                  >
                    {n.title || `Note #${n.id}`}
                  </button>
                );
              })}
            </div>
          </Field>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving..." : "Add Fact"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
