import { getDb } from "../db/database";
import type { Fact, FactConfidence } from "./facts";
import type { CreatedBy } from "./validation";

export interface PendingReviewItem {
  fact_id: number;
  person_id: number;
  person_name: string;
  type: string;
  value: string;
  date: string | null;
  place: string | null;
  confidence: FactConfidence;
  created_by: CreatedBy;
  note_id: number | null;
  note_title: string | null;
  note_body: string | null;
  note_source: string | null;
}

export function getPendingReview(): PendingReviewItem[] {
  return getDb()
    .query<PendingReviewItem, []>(`SELECT * FROM v_pending_review`)
    .all();
}

export function getPendingReviewCount(): number {
  const row = getDb()
    .query<{ count: number }, []>(
      `SELECT COUNT(*) AS count FROM facts WHERE created_by = 'agent' AND confidence = 'proposed'`,
    )
    .get();
  return row?.count ?? 0;
}

export function approveProposedFact(
  factId: number,
  confidence: "unverified" | "likely" = "unverified",
): Fact | null {
  if (confidence !== "unverified" && confidence !== "likely") {
    throw new Error(
      `Approval confidence must be 'unverified' or 'likely', got: ${confidence}`,
    );
  }
  return (
    getDb()
      .query<Fact, [string, number]>(
        `UPDATE facts
         SET confidence = ?
         WHERE id = ? AND created_by = 'agent' AND confidence = 'proposed'
         RETURNING *`,
      )
      .get(confidence, factId) ?? null
  );
}

export function rejectProposedFact(factId: number): boolean {
  const result = getDb()
    .query(
      `DELETE FROM facts WHERE id = ? AND created_by = 'agent' AND confidence = 'proposed'`,
    )
    .run(factId);
  return result.changes > 0;
}
