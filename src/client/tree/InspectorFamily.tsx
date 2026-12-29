import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { formatDate, parseDateInput } from "../../shared/dates";
import type {
  ParentChildType,
  PartnershipDetails,
  PartnershipType,
  PersonProfile,
  RelatedPerson,
} from "../../shared/types";
import { api } from "../api";
import { DateInput } from "../components/DateInput";
import { FormActions } from "../components/FormActions";
import {
  PARENT_TYPE_OPTIONS,
  PARTNERSHIP_DATE_LABELS,
  PARTNERSHIP_TYPE_OPTIONS,
} from "../components/RelationshipTypes";
import { Dropdown, type DropdownOption } from "../components/ui/Dropdown";
import { ErrorAlert, Field } from "../components/ui/primitives";
import { INLINE_ERROR } from "../lib/queryClient";
import { changedFields, fullName } from "../lib/utils";
import { Section } from "./InspectorSections";

/** One relative: who they are on the left, what the link is on the right. */
function LinkRow<T extends string>({
  person,
  type,
  pending,
  options,
  onChangeType,
  onOpenPerson,
  children,
}: {
  person: RelatedPerson;
  type: T;
  pending: boolean;
  options: readonly DropdownOption<T>[];
  onChangeType: (type: T) => void;
  onOpenPerson: (id: number) => void;
  children?: ReactNode;
}) {
  return (
    <li>
      <div className="flex items-start justify-between">
        <button
          type="button"
          onClick={() => onOpenPerson(person.id)}
          className="min-w-0 cursor-pointer py-1 text-left text-sm font-medium leading-5 text-ink [overflow-wrap:anywhere] hover:text-leaf hover:underline"
        >
          {fullName(person)}
          {person.link_confidence && person.link_confidence !== "verified" && (
            <span className="block text-xs font-normal text-ink-muted">
              {person.link_confidence}
            </span>
          )}
        </button>
        <Dropdown
          size="sm"
          align="right"
          label={`Relationship type with ${fullName(person)}`}
          className="-mr-2 shrink-0"
          disabled={pending}
          value={type}
          options={options}
          onChange={onChangeType}
        />
      </div>
      {children}
    </li>
  );
}

function ParentLinkRow({
  person,
  parentId,
  childId,
  onOpenPerson,
}: {
  person: RelatedPerson;
  parentId: number;
  childId: number;
  onOpenPerson: (id: number) => void;
}) {
  const current = person.relation_type as ParentChildType;
  const change = useMutation({
    mutationFn: (type: ParentChildType) =>
      api.changeParentType(childId, parentId, current, type),
  });
  return (
    <LinkRow
      person={person}
      type={change.isPending ? change.variables : current}
      pending={change.isPending}
      options={PARENT_TYPE_OPTIONS}
      onChangeType={(type) => change.mutate(type)}
      onOpenPerson={onOpenPerson}
    />
  );
}

function describeDates({
  type,
  start_date,
  end_date,
}: PartnershipDetails): string {
  const divorced = type === "divorced";
  const start = formatDate(start_date, "short");
  const end = formatDate(end_date, "short");
  if (start && end) return `${start} to ${end}`;
  if (start) return `${divorced ? "Married" : "Since"} ${start}`;
  if (end) return `${divorced ? "Divorced" : "Ended"} ${end}`;
  return "Add dates";
}

function PartnershipDatesForm({
  details,
  onSave,
  onClose,
}: {
  details: PartnershipDetails;
  onSave: (next: PartnershipDetails) => Promise<unknown>;
  onClose: () => void;
}) {
  const labels = PARTNERSHIP_DATE_LABELS[details.type];
  // `details` keeps up with live updates, while the fields do not.
  const [opened] = useState({
    start_date: formatDate(details.start_date, "short"),
    end_date: formatDate(details.end_date, "short"),
  });
  const [startDate, setStartDate] = useState(opened.start_date);
  const [endDate, setEndDate] = useState(opened.end_date);
  // The field already says how to fix a date it can't read.
  const unreadable = [startDate, endDate].some(
    (date) => date.trim() !== "" && !formatDate(parseDateInput(date)),
  );
  const save = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () =>
      onSave({
        ...details,
        ...changedFields(opened, { start_date: startDate, end_date: endDate }),
      }),
  });
  return (
    <form
      className="space-y-2 pb-2 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(undefined, { onSuccess: onClose });
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        // Escape leaves the dates, not the whole panel.
        e.stopPropagation();
        onClose();
      }}
    >
      <ErrorAlert message={save.error?.message} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={labels.start}>
          <DateInput
            autoFocus
            value={startDate}
            onChange={setStartDate}
            placeholder="e.g. June 1950"
          />
        </Field>
        <Field label={labels.end}>
          <DateInput
            value={endDate}
            onChange={setEndDate}
            placeholder="e.g. 1972"
          />
        </Field>
      </div>
      <FormActions
        onCancel={onClose}
        submitLabel="Save dates"
        pending={save.isPending}
        disabled={unreadable}
      />
    </form>
  );
}

function PartnerLinkRow({
  person,
  personId,
  partnershipId,
  onOpenPerson,
}: {
  person: RelatedPerson;
  personId: number;
  partnershipId: number;
  onOpenPerson: (id: number) => void;
}) {
  const [editingDates, setEditingDates] = useState(false);
  const current: PartnershipDetails = {
    type: person.relation_type as PartnershipType,
    start_date: person.start_date ?? null,
    end_date: person.end_date ?? null,
  };
  const update = (next: PartnershipDetails) =>
    api.updatePartner(personId, partnershipId, current, next);
  const change = useMutation({
    mutationFn: (type: PartnershipType) => update({ ...current, type }),
  });
  return (
    <LinkRow
      person={person}
      type={change.isPending ? change.variables : current.type}
      pending={change.isPending}
      options={PARTNERSHIP_TYPE_OPTIONS}
      onChangeType={(type) => change.mutate(type)}
      onOpenPerson={onOpenPerson}
    >
      {editingDates ? (
        <PartnershipDatesForm
          details={current}
          onSave={update}
          onClose={() => setEditingDates(false)}
        />
      ) : (
        <button
          type="button"
          title="Edit dates"
          onClick={() => setEditingDates(true)}
          className="mb-1 block cursor-pointer text-left text-xs text-ink-subtle hover:text-leaf hover:underline"
        >
          {describeDates(current)}
        </button>
      )}
    </LinkRow>
  );
}

function FamilyGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode[];
}) {
  if (children.length === 0) return null;
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] gap-x-3">
      <h4 className="py-1 text-xs leading-5 text-ink-subtle">{title}</h4>
      <ul>{children}</ul>
    </div>
  );
}

/**
 * The links drawn as lines to this person. Siblings are left out: the tree
 * draws them through their parents, so there is no line to change.
 */
export function InspectorFamily({
  profile,
  onOpenPerson,
}: {
  profile: PersonProfile;
  onOpenPerson: (id: number) => void;
}) {
  const { person, parents, partners, children } = profile;
  if (parents.length + partners.length + children.length === 0) return null;
  return (
    <Section title="Family">
      <div className="space-y-1.5">
        <FamilyGroup title="Parents">
          {parents.map((p) => (
            <ParentLinkRow
              key={p.id}
              person={p}
              parentId={p.id}
              childId={person.id}
              onOpenPerson={onOpenPerson}
            />
          ))}
        </FamilyGroup>
        <FamilyGroup title={partners.length === 1 ? "Partner" : "Partners"}>
          {partners.map((p) => (
            <PartnerLinkRow
              key={p.id}
              person={p}
              personId={person.id}
              partnershipId={p.partnership_id as number}
              onOpenPerson={onOpenPerson}
            />
          ))}
        </FamilyGroup>
        <FamilyGroup title="Children">
          {children.map((c) => (
            <ParentLinkRow
              key={c.id}
              person={c}
              parentId={person.id}
              childId={c.id}
              onOpenPerson={onOpenPerson}
            />
          ))}
        </FamilyGroup>
      </div>
    </Section>
  );
}
