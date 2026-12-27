export const HYPOTHESIS_RELATIONS = [
  "parent",
  "sibling",
  "partner",
  "same_person",
  "relative",
  "ancestor",
] as const;
export const HYPOTHESIS_CONFIDENCES = ["low", "medium", "high"] as const;
export const HYPOTHESIS_STATUSES = ["open", "confirmed", "rejected"] as const;

export type HypothesisInput = {
  person_id: number;
  relative_id: number;
  /** The proposed role of relative_id in person_id's family. */
  relation: (typeof HYPOTHESIS_RELATIONS)[number];
  confidence: (typeof HYPOTHESIS_CONFIDENCES)[number];
  support: string;
  conflicts: string;
  note_ids: number[];
};

export type Hypothesis = HypothesisInput & {
  id: number;
  status: (typeof HYPOTHESIS_STATUSES)[number];
  version: number;
};
