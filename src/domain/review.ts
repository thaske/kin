import { getDb } from "../db/database";
import type { Fact, PendingReviewItem } from "../shared/types";
import { requirePerson, updatePerson } from "./people";

type PendingFact = Omit<PendingReviewItem, "notes">;
type LinkedNote = PendingReviewItem["notes"][number] & { fact_id: number };

export function getPendingReview(): PendingReviewItem[] {
  const db = getDb();
  const facts = db
    .query<PendingFact, []>(
      `SELECT f.id AS fact_id, f.person_id,
              TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')) AS person_name,
              p.birth_date, p.death_date,
              f.type, f.value, f.date, f.place, f.confidence, f.created_by
       FROM facts f
       JOIN people p ON p.id = f.person_id
       WHERE f.created_by = 'agent' AND f.confidence = 'proposed'
       ORDER BY f.id DESC`,
    )
    .all();
  const notes = db
    .query<LinkedNote, []>(
      `SELECT fn.fact_id, n.id, n.title, n.body, n.source
       FROM fact_notes fn
       JOIN facts f ON f.id = fn.fact_id
       JOIN notes n ON n.id = fn.note_id
       WHERE f.created_by = 'agent' AND f.confidence = 'proposed'
       ORDER BY n.id DESC`,
    )
    .all();

  const notesByFact = Map.groupBy(notes, (note) => note.fact_id);
  return facts.map((fact) => ({
    ...fact,
    notes: (notesByFact.get(fact.fact_id) ?? []).map(
      ({ id, title, body, source }) => ({ id, title, body, source }),
    ),
  }));
}

export function getPendingReviewCount(): number {
  const row = getDb()
    .query<{ count: number }, []>(
      `SELECT COUNT(*) AS count FROM facts WHERE created_by = 'agent' AND confidence = 'proposed'`,
    )
    .get();
  return row?.count ?? 0;
}

/**
 * Accepts a hint. A birth or death date also goes on the person: "likely"
 * replaces the date they have, "unverified" only fills in a missing one.
 */
export function approveProposedFact(
  factId: number,
  confidence: "unverified" | "likely" = "unverified",
): Fact | null {
  if (confidence !== "unverified" && confidence !== "likely") {
    throw new Error(
      `Approval confidence must be 'unverified' or 'likely', got: ${confidence}`,
    );
  }
  return getDb().transaction(() => {
    const fact = getDb()
      .query<Fact, [string, number]>(
        `UPDATE facts
         SET confidence = ?
         WHERE id = ? AND created_by = 'agent' AND confidence = 'proposed'
         RETURNING *`,
      )
      .get(confidence, factId);
    if (!fact) return null;

    if (fact.date && (fact.type === "birth" || fact.type === "death")) {
      const field = fact.type === "birth" ? "birth_date" : "death_date";
      const current = requirePerson(fact.person_id)[field];
      if (!current || confidence === "likely") {
        updatePerson(fact.person_id, { [field]: fact.date });
      }
    }
    return fact;
  })();
}

export function rejectProposedFact(factId: number): boolean {
  const result = getDb()
    .query(
      `DELETE FROM facts WHERE id = ? AND created_by = 'agent' AND confidence = 'proposed'`,
    )
    .run(factId);
  return result.changes > 0;
}
