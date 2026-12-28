import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import type {
  Gender,
  ParentChildType,
  PartnershipType,
  PersonProfile,
  RelationKind,
} from "../../shared/types";
import { api } from "../api";
import { INLINE_ERROR } from "../lib/queryClient";
import { toastInfo } from "../lib/toast";
import { cn, fullName } from "../lib/utils";
import { DateInput, LifespanWarning } from "./DateInput";
import { FormActions } from "./FormActions";
import { GenderSelect } from "./PersonForm";
import { PersonPicker } from "./PersonSearch";
import {
  PARTNERSHIP_DATE_LABELS,
  ParentTypeOptions,
  PartnershipTypeOptions,
} from "./RelationshipTypes";
import { Dialog, ErrorAlert, Field, Input, Select } from "./ui/primitives";

const TITLES: Record<RelationKind, string> = {
  parent: "Add Parent",
  partner: "Add Partner",
  child: "Add Child",
  sibling: "Add Sibling",
};

function dialogTitle(relation: RelationKind, gender?: Gender): string {
  if (relation === "parent" && gender === "male") return "Add Father";
  if (relation === "parent" && gender === "female") return "Add Mother";
  return TITLES[relation];
}

export function AddRelativeDialog({
  profile,
  relation,
  gender,
  onClose,
}: {
  profile: PersonProfile;
  relation: RelationKind;
  /** Filled in to start with, when the place being filled implies it. */
  gender?: Gender;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onClose={onClose}
      title={dialogTitle(relation, gender)}
      subtitle={`For ${fullName(profile.person)}`}
    >
      <AddRelativeForm
        profile={profile}
        relation={relation}
        initialGender={gender}
        onClose={onClose}
      />
    </Dialog>
  );
}

function PartnershipFields({
  type,
  onTypeChange,
  startDate,
  onStartDateChange,
  endDate,
  onEndDateChange,
}: {
  type: PartnershipType;
  onTypeChange: (type: PartnershipType) => void;
  startDate: string;
  onStartDateChange: (date: string) => void;
  endDate: string;
  onEndDateChange: (date: string) => void;
}) {
  const labels = PARTNERSHIP_DATE_LABELS[type];
  const divorced = type === "divorced";
  return (
    <div className="grid grid-cols-2 gap-2.5">
      <div className={divorced ? "col-span-2" : undefined}>
        <Field label="Relationship">
          <Select
            value={type}
            onChange={(e) => onTypeChange(e.target.value as PartnershipType)}
          >
            <PartnershipTypeOptions />
          </Select>
        </Field>
      </div>
      <Field label={labels.start}>
        <DateInput value={startDate} onChange={onStartDateChange} />
      </Field>
      {divorced ? (
        <Field label={labels.end}>
          <DateInput value={endDate} onChange={onEndDateChange} />
        </Field>
      ) : null}
    </div>
  );
}

function AddRelativeForm({
  profile,
  relation,
  initialGender,
  onClose,
}: {
  profile: PersonProfile;
  relation: RelationKind;
  initialGender?: Gender;
  onClose: () => void;
}) {
  const { person, parents, partners, children, siblings } = profile;
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [existing, setExisting] = useState<number[]>([]);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState(
    relation === "sibling" ? (person.last_name ?? "") : "",
  );
  const [birthDate, setBirthDate] = useState("");
  const [deathDate, setDeathDate] = useState("");
  const [gender, setGender] = useState<Gender | "">(initialGender ?? "");
  const [parentType, setParentType] = useState<ParentChildType>("biological");
  const [partnerType, setPartnerType] = useState<PartnershipType>("married");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [otherParentId, setOtherParentId] = useState("");
  const [sameParents, setSameParents] = useState(parents.length > 0);

  const alreadyRelated = {
    parent: parents,
    partner: partners,
    child: children,
    // Any sibling may still be missing one of the parents.
    sibling: sameParents ? [] : siblings.filter((s) => s.link_created_by),
  }[relation].map((p) => p.id);

  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () =>
      api.addRelative(person.id, {
        relation,
        ...(mode === "existing"
          ? { person_id: existing[0] }
          : {
              person: {
                first_name: firstName,
                last_name: lastName,
                birth_date: birthDate,
                death_date: deathDate,
                gender,
              },
            }),
        ...{
          parent: { parent_type: parentType },
          child: {
            parent_type: parentType,
            other_parent_id: Number(otherParentId) || undefined,
          },
          partner: {
            partnership_type: partnerType,
            start_date: startDate,
            end_date: partnerType === "divorced" ? endDate : undefined,
          },
          sibling: { same_parents: sameParents },
        }[relation],
      }),
    onSuccess: (added) => {
      onClose();
      toastInfo(`Added ${fullName(added)}`);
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

      <div className="grid grid-cols-2 rounded-xl bg-line-soft dark:bg-canvas p-1">
        {(["new", "existing"] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              "rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer",
              mode === m
                ? "bg-surface dark:bg-line text-ink shadow-2xs"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {m === "new" ? "New person" : "Someone already in the tree"}
          </button>
        ))}
      </div>

      {mode === "new" ? (
        <>
          <div className="grid grid-cols-2 gap-2.5">
            <Field label="First Name *">
              <Input
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </Field>
            <Field label="Last Name">
              <Input
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </Field>
            <Field label="Born">
              <DateInput value={birthDate} onChange={setBirthDate} />
            </Field>
            <Field label="Died">
              <DateInput value={deathDate} onChange={setDeathDate} />
            </Field>
          </div>
          <LifespanWarning born={birthDate} died={deathDate} />
          <Field label="Gender">
            <GenderSelect value={gender} onChange={setGender} />
          </Field>
        </>
      ) : (
        <Field label="Person" group>
          <PersonPicker
            value={existing}
            onChange={setExisting}
            excludeIds={[person.id, ...alreadyRelated]}
          />
        </Field>
      )}

      {relation === "partner" ? (
        <PartnershipFields
          type={partnerType}
          onTypeChange={setPartnerType}
          startDate={startDate}
          onStartDateChange={setStartDate}
          endDate={endDate}
          onEndDateChange={setEndDate}
        />
      ) : null}

      {relation === "child" && partners.length > 0 ? (
        <Field label="Other parent">
          <Select
            value={otherParentId}
            onChange={(e) => setOtherParentId(e.target.value)}
          >
            <option value="">Not known / not listed</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {fullName(p)}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}

      {relation === "parent" || relation === "child" ? (
        <Field label="Relationship">
          <Select
            value={parentType}
            onChange={(e) => setParentType(e.target.value as ParentChildType)}
          >
            <ParentTypeOptions />
          </Select>
        </Field>
      ) : (
        relation === "sibling" && (
          <SharedParentsField
            parents={parents}
            shared={sameParents}
            onChange={(shared) => {
              setSameParents(shared);
              setExisting([]);
            }}
          />
        )
      )}

      <FormActions
        onCancel={onClose}
        submitLabel={dialogTitle(relation, initialGender)}
        pending={mutation.isPending}
        disabled={mode === "existing" && existing.length === 0}
      />
    </form>
  );
}

function SharedParentsField({
  parents,
  shared,
  onChange,
}: {
  parents: PersonProfile["parents"];
  shared: boolean;
  onChange: (shared: boolean) => void;
}) {
  return (
    <Field
      label="Parents"
      hint={
        shared
          ? undefined
          : "Appears on both profiles, but not as a link in the tree."
      }
    >
      <Select
        value={shared ? "same" : "unknown"}
        onChange={(e) => onChange(e.target.value === "same")}
      >
        {parents.length ? (
          <option value="same">
            Same parents ({parents.map((p) => fullName(p)).join(", ")})
          </option>
        ) : null}
        <option value="unknown">Not known to be shared</option>
      </Select>
    </Field>
  );
}
