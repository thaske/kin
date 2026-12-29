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
  PARENT_TYPE_OPTIONS,
  PARTNERSHIP_DATE_LABELS,
  PARTNERSHIP_TYPE_OPTIONS,
} from "./RelationshipTypes";
import { Dropdown } from "./ui/Dropdown";
import { Dialog, ErrorAlert, Field, Input } from "./ui/primitives";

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
          <Dropdown
            variant="field"
            label="Relationship"
            value={type}
            options={PARTNERSHIP_TYPE_OPTIONS}
            onChange={onTypeChange}
          />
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
    onSuccess: (added) => toastInfo(`Added ${fullName(added)}`),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate(undefined, { onSuccess: onClose });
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
          <Dropdown
            variant="field"
            label="Other parent"
            value={otherParentId}
            options={[
              { value: "", label: "Not known / not listed" },
              ...partners.map((p) => ({
                value: String(p.id),
                label: fullName(p),
              })),
            ]}
            onChange={setOtherParentId}
          />
        </Field>
      ) : null}

      {relation === "parent" || relation === "child" ? (
        <Field label="Relationship">
          <Dropdown
            variant="field"
            label="Relationship"
            value={parentType}
            options={PARENT_TYPE_OPTIONS}
            onChange={setParentType}
          />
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
      <Dropdown
        variant="field"
        label="Parents"
        value={shared ? "same" : "unknown"}
        options={[
          ...(parents.length
            ? [
                {
                  value: "same" as const,
                  label: `Same parents (${parents.map((p) => fullName(p)).join(", ")})`,
                },
              ]
            : []),
          { value: "unknown" as const, label: "Not known to be shared" },
        ]}
        onChange={(next) => onChange(next === "same")}
      />
    </Field>
  );
}
