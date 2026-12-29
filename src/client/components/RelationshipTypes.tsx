import type { ParentChildType, PartnershipType } from "../../shared/types";
import type { DropdownOption } from "./ui/Dropdown";

/** The kinds of parent link, for a Dropdown. */
export const PARENT_TYPE_OPTIONS: readonly DropdownOption<ParentChildType>[] = [
  { value: "biological", label: "Biological" },
  { value: "adoptive", label: "Adoptive" },
  { value: "step", label: "Step" },
  { value: "unspecified", label: "Unspecified" },
];

/** What a partnership's two dates are called. */
export const PARTNERSHIP_DATE_LABELS: Record<
  PartnershipType,
  { start: string; end: string }
> = {
  married: { start: "Married on", end: "Ended" },
  partner: { start: "Since", end: "Ended" },
  divorced: { start: "Married on", end: "Divorced on" },
};

/** The kinds of partnership, for a Dropdown. */
export const PARTNERSHIP_TYPE_OPTIONS: readonly DropdownOption<PartnershipType>[] =
  [
    { value: "married", label: "Married" },
    { value: "partner", label: "Partner" },
    { value: "divorced", label: "Divorced" },
  ];
