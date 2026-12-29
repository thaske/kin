import { getDb } from "../db/database";
import { dateSortKey } from "../shared/dates";
import { normalizeText } from "../shared/foldText";
import type {
  CreatedBy,
  Fact,
  FactConfidence,
  FactWithNotes,
  NoteCategory,
} from "../shared/types";
import { requireNote } from "./notes";
import { requirePerson } from "./people";
import {
  assertOneOf,
  cleanText,
  fillBlanks,
  parsePartialDate,
  requireText,
  VALID_CREATED_BY,
} from "./validation";

const VALID_CONFIDENCES = new Set<FactConfidence>([
  "unverified",
  "likely",
  "verified",
]);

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

export function listFactsForPerson(personId: number): FactWithNotes[] {
  const db = getDb();
  const rawFacts = db
    .query<Fact, [number]>(
      `SELECT * FROM facts WHERE person_id = ? ORDER BY id DESC`,
    )
    .all(personId)
    .sort((a, b) => {
      const byDate = dateSortKey(a.date).localeCompare(dateSortKey(b.date));
      return byDate || b.id - a.id;
    });

  if (rawFacts.length === 0) return [];

  const linkedRows = db
    .query<
      {
        fact_id: number;
        id: number;
        title: string | null;
        category: NoteCategory | null;
      },
      [number]
    >(
      `SELECT fn.fact_id, n.id, n.title, n.category
       FROM facts f
       JOIN fact_notes fn ON fn.fact_id = f.id
       JOIN notes n ON n.id = fn.note_id
       WHERE f.person_id = ?
       ORDER BY n.id DESC`,
    )
    .all(personId);

  const notesByFactId = new Map<
    number,
    Array<{ id: number; title: string | null; category: NoteCategory | null }>
  >();
  for (const { fact_id, id, title, category } of linkedRows) {
    let list = notesByFactId.get(fact_id);
    if (!list) {
      list = [];
      notesByFactId.set(fact_id, list);
    }
    list.push({ id, title, category });
  }

  return rawFacts.map((fact) => ({
    ...fact,
    notes: notesByFactId.get(fact.id) ?? [],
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
    if (createdBy === "agent")
      rejectDuplicate(input.person_id, type, value, cleanDate, cleanPlace);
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
        `INSERT INTO facts (person_id, type, value, date, place, confidence, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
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

function rejectDuplicate(
  person: number,
  type: string,
  value: string,
  date: string | null,
  place: string | null,
) {
  const key = [type, value, date, place].map(normalizeText).join("\0");
  const existing = getDb()
    .query<Pick<Fact, "id" | "type" | "value" | "date" | "place">, [number]>(
      "SELECT id, type, value, date, place FROM facts WHERE person_id = ?",
    )
    .all(person);
  const match = existing.find(
    (row) =>
      [row.type, row.value, row.date, row.place]
        .map(normalizeText)
        .join("\0") === key,
  );
  if (match)
    throw new Error(
      `Fact #${match.id} already records this assertion. Link further evidence to it.`,
    );
}

export type UpdateFactInput = Partial<
  Pick<Fact, "type" | "value" | "date" | "place" | "confidence">
>;

export function updateFact(factId: number, input: UpdateFactInput): Fact {
  const next = { ...requireFact(factId), ...input };
  const updated = getDb()
    .query<
      Fact,
      [string, string, string | null, string | null, FactConfidence, number]
    >(
      `UPDATE facts SET type = ?1, value = ?2, date = ?3, place = ?4, confidence = ?5
       WHERE id = ? RETURNING *`,
    )
    .get(
      requireText(next.type, "Fact type"),
      requireText(next.value, "Fact value"),
      parsePartialDate(next.date, "date"),
      cleanText(next.place),
      assertOneOf(next.confidence, VALID_CONFIDENCES, "confidence"),
      factId,
    );
  if (!updated) throw new Error(`Failed to update fact #${factId}.`);
  return updated;
}

/** Agents may correct their own facts, but only add to those the user entered. */
export function updateAgentFact(factId: number, input: UpdateFactInput): Fact {
  const fact = requireFact(factId);
  if (fact.created_by === "agent") return updateFact(factId, input);
  const { confidence, ...details } = input;
  const ranks = [...VALID_CONFIDENCES];
  if (confidence && ranks.indexOf(confidence) < ranks.indexOf(fact.confidence))
    throw new Error("Only the user can lower the confidence of their facts.");
  return updateFact(factId, {
    ...fillBlanks<Fact>(
      fact,
      {
        type: cleanText(details.type) ?? undefined,
        value: cleanText(details.value) ?? undefined,
        date: parsePartialDate(details.date, "date"),
        place: cleanText(details.place),
      },
      "The user entered this fact. Record different evidence with add_fact.",
    ),
    ...(confidence && { confidence }),
  });
}

function requireFact(factId: number): Fact {
  const fact = getDb()
    .query<Fact, [number]>("SELECT * FROM facts WHERE id = ?")
    .get(factId);
  if (!fact) throw new Error(`Fact #${factId} not found.`);
  return fact;
}

export function linkFactToNote(factId: number, noteId: number): void {
  requireNote(noteId);
  requireFact(factId);
  getDb()
    .query(`INSERT OR IGNORE INTO fact_notes (fact_id, note_id) VALUES (?, ?)`)
    .run(factId, noteId);
}

export function unlinkFactFromNote(factId: number, noteId: number): void {
  getDb()
    .query(`DELETE FROM fact_notes WHERE fact_id = ? AND note_id = ?`)
    .run(factId, noteId);
}

export function deleteFact(factId: number): void {
  getDb().query(`DELETE FROM facts WHERE id = ?`).run(factId);
}

/** Agents may remove only facts they added; user-entered facts stay intact. */
export function removeAgentFact(factId: number): void {
  if (requireFact(factId).created_by !== "agent")
    throw new Error("Only the user can remove facts they added.");
  deleteFact(factId);
}
