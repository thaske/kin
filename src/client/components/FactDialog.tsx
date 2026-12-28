import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { formatDate } from "../../shared/dates";
import { ALIAS_TYPES } from "../../shared/peopleSearch";
import type {
  FactConfidence,
  FactWithNotes,
  InboxNote,
} from "../../shared/types";
import { api } from "../api";
import { INLINE_ERROR } from "../lib/queryClient";
import { changedFields, formatFactType } from "../lib/utils";
import { DateInput } from "./DateInput";
import { FormActions } from "./FormActions";
import { NotePicker } from "./NotePicker";
import { PersonPicker } from "./PersonSearch";
import { Dialog, ErrorAlert, Field, Input, Select } from "./ui/primitives";

const CUSTOM_TYPE = "__custom__";

const FACT_TYPE_PRESETS = [
  "residence",
  "occupation",
  "employer",
  "education",
  "birth",
  "marriage",
  "military",
  "immigration",
  "death",
  "burial",
  ...ALIAS_TYPES,
];

function isPresetType(value: string): boolean {
  return FACT_TYPE_PRESETS.includes(value);
}

function factTypeLabel(value: string): string {
  return value === "aka" ? "AKA" : formatFactType(value);
}

interface FactFormProps {
  onClose: () => void;
  /** Edit this fact instead of adding one. */
  fact?: FactWithNotes;
  /** The person the fact is about; without it the form asks. */
  personId?: number;
  /** Suggested people, preselected when there is just one. */
  suggestedPersonIds?: number[];
  /** A note to link the new fact to. */
  note?: InboxNote;
  onAdded?: () => void;
}

export function FactDialog({
  open,
  ...props
}: FactFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={props.onClose}
      title={props.fact ? "Edit Fact" : "Add Fact"}
    >
      <FactForm {...props} />
    </Dialog>
  );
}

function FactForm({
  onClose,
  fact,
  personId,
  suggestedPersonIds = [],
  note,
  onAdded,
}: FactFormProps) {
  const [person, setPerson] = useState<number[]>(
    suggestedPersonIds.length === 1 ? suggestedPersonIds : [],
  );
  const [type, setType] = useState(fact?.type ?? "residence");
  const [customType, setCustomType] = useState(
    Boolean(fact && !isPresetType(fact.type)),
  );
  const [value, setValue] = useState(fact?.value ?? "");
  const [date, setDate] = useState(formatDate(fact?.date));
  const [place, setPlace] = useState(fact?.place ?? "");
  const [confidence, setConfidence] = useState<FactConfidence>(
    fact?.confidence ?? "unverified",
  );
  const [notes, setNotes] = useState<InboxNote[]>(note ? [note] : []);

  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () => {
      const input = {
        type,
        value,
        date: date.trim() || null,
        place: place.trim() || null,
        confidence,
      };
      return fact
        ? api.updateFact(
            fact.id,
            changedFields(
              { ...fact, date: formatDate(fact.date) || null },
              { ...fact, ...input },
            ),
          )
        : api.addFact(personId ?? person[0], {
            ...input,
            note_ids: notes.map((n) => n.id),
          });
    },
    onSuccess: () => {
      onClose();
      if (!fact) onAdded?.();
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className="space-y-2.5"
    >
      <ErrorAlert message={mutation.error?.message} />

      {!fact && personId === undefined ? (
        <Field label="Person *" group>
          <PersonPicker value={person} onChange={setPerson} />
        </Field>
      ) : null}

      <Field label="Type *">
        <Select
          value={customType ? CUSTOM_TYPE : type}
          onChange={(e) => {
            const next = e.target.value;
            if (next === CUSTOM_TYPE) {
              setCustomType(true);
              if (isPresetType(type)) setType("");
            } else {
              setCustomType(false);
              setType(next);
            }
          }}
        >
          {FACT_TYPE_PRESETS.map((preset) => (
            <option key={preset} value={preset}>
              {factTypeLabel(preset)}
            </option>
          ))}
          <option value={CUSTOM_TYPE}>Other...</option>
        </Select>
      </Field>

      {customType ? (
        <Field label="Custom type *">
          <Input
            required
            autoFocus
            value={type}
            onChange={(e) => setType(e.target.value)}
          />
        </Field>
      ) : null}

      <Field label="Description *">
        <Input
          required
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </Field>

      <Field label="Date">
        <DateInput value={date} onChange={setDate} />
      </Field>

      <Field label="Place">
        <Input value={place} onChange={(e) => setPlace(e.target.value)} />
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

      {!fact ? (
        <Field label="Supporting notes" group>
          <NotePicker multiple value={notes} onChange={setNotes} />
        </Field>
      ) : null}

      <FormActions
        onCancel={onClose}
        submitLabel={fact ? "Save Changes" : "Add Fact"}
        pending={mutation.isPending}
        disabled={!fact && personId === undefined && person.length === 0}
      />
    </form>
  );
}
