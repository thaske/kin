import type { PartnershipType } from "../../shared/types";

/** The kinds of parent link, for a Select. */
export function ParentTypeOptions() {
  return (
    <>
      <option value="biological">Biological</option>
      <option value="adoptive">Adoptive</option>
      <option value="step">Step</option>
      <option value="unspecified">Unspecified</option>
    </>
  );
}

/** What a partnership's two dates are called. */
export const PARTNERSHIP_DATE_LABELS: Record<
  PartnershipType,
  { start: string; end: string }
> = {
  married: { start: "Married on", end: "Ended" },
  partner: { start: "Since", end: "Ended" },
  divorced: { start: "Married on", end: "Divorced on" },
};

/** The kinds of partnership, for a Select. */
export function PartnershipTypeOptions() {
  return (
    <>
      <option value="married">Married</option>
      <option value="partner">Partner</option>
      <option value="divorced">Divorced</option>
    </>
  );
}
