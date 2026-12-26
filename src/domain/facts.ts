import { getDb } from "../db/database";
import { requireNote, type NoteKind } from "./notes";
import { requirePerson } from "./people";
import {
  assertOneOf,
  cleanText,
  parsePartialDate,
  requireText,
  VALID_CREATED_BY,
  type CreatedBy,
} from "./validation";

export type FactConfidence = "proposed" | "unverified" | "likely" | "verified";

const VALID_CONFIDENCES = new Set<FactConfidence>([
  "proposed",
  "unverified",
  "likely",
  "verified",
]);

export interface Fact {
  id: number;
  person_id: number;
  type: string;
  value: string;
  date: string | null;
  place: string | null;
  confidence: FactConfidence;
  created_by: CreatedBy;
}

export interface FactWithNotes extends Fact {
  notes: Array<{ id: number; title: string | null; kind: NoteKind }>;
}

export interface CreateFactInput {
  person_id: number;
  type: string;
  value: string;
  date?: string | null;
  place?: string | null;
  confidence?: FactConfidence;
  created_by?: CreatedBy;
  note_ids?: number[];
}

export interface ProposeFactInput {
  person_id: number;
  type: string;
  value: string;
  date?: string | null;
  place?: string | null;
  note_id?: number | null;
}

export function listFactsForPerson(personId: number): FactWithNotes[] {
  const db = getDb();
  const rawFacts = db
    .query<Fact, [number]>(
      `SELECT * FROM facts WHERE person_id = ? ORDER BY COALESCE(date, '9999'), id DESC`,
    )
    .all(personId);

  const linkedNotesStmt = db.query<
    { id: number; title: string | null; kind: NoteKind },
    [number]
  >(
    `SELECT n.id, n.title, n.kind
     FROM fact_notes fn
     JOIN notes n ON n.id = fn.note_id
     WHERE fn.fact_id = ?
     ORDER BY n.id DESC`,
  );

  return rawFacts.map((fact) => ({
    ...fact,
    notes: linkedNotesStmt.all(fact.id),
  }));
}

export function addFact(input: CreateFactInput): Fact {
  requirePerson(input.person_id);
  const type = requireText(input.type, "Fact type");
  const value = requireText(input.value, "Fact value");
  const confidence = assertOneOf(
    input.confidence ?? "unverified",
    VALID_CONFIDENCES,
    "confidence",
  );
  const createdBy = assertOneOf(
    input.created_by ?? "user",
    VALID_CREATED_BY,
    "created_by",
  );
  const cleanDate = parsePartialDate(input.date, "date");
  const cleanPlace = cleanText(input.place);

  const db = getDb();
  return db.transaction(() => {
    const fact = db
      .query<
        Fact,
        [
          number,
          string,
          string,
          string | null,
          string | null,
          FactConfidence,
          CreatedBy,
        ]
      >(
        `INSERT INTO facts (person_id, type, value, date, place, confidence, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        input.person_id,
        type,
        value,
        cleanDate,
        cleanPlace,
        confidence,
        createdBy,
      );

    if (!fact) throw new Error("Failed to create fact.");

    if (input.note_ids?.length) {
      const linkStmt = db.query(
        `INSERT OR IGNORE INTO fact_notes (fact_id, note_id) VALUES (?, ?)`,
      );
      for (const noteId of input.note_ids) {
        if (Number.isInteger(noteId) && noteId > 0) {
          requireNote(noteId);
          linkStmt.run(fact.id, noteId);
        }
      }
    }

    return fact;
  })();
}

export function proposeFact(input: ProposeFactInput): Fact {
  return addFact({
    person_id: input.person_id,
    type: input.type,
    value: input.value,
    date: input.date,
    place: input.place,
    confidence: "proposed",
    created_by: "agent",
    note_ids: input.note_id ? [input.note_id] : [],
  });
}

export function linkFactToNote(factId: number, noteId: number): void {
  requireNote(noteId);
  getDb()
    .query(`INSERT OR IGNORE INTO fact_notes (fact_id, note_id) VALUES (?, ?)`)
    .run(factId, noteId);
}

export function deleteFact(factId: number): void {
  getDb().query(`DELETE FROM facts WHERE id = ?`).run(factId);
}
