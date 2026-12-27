import { getDb } from "../db/database";
import {
  HYPOTHESIS_CONFIDENCES,
  HYPOTHESIS_RELATIONS,
  type Hypothesis,
  type HypothesisInput,
} from "../shared/hypotheses";
import { requireNote } from "./notes";
import { requirePerson } from "./people";
import {
  addParentChild,
  addPartnership,
  addSibling,
  getPartnersOf,
  isAncestorOf,
  linkNoteToRelationship,
} from "./relationships";
import { assertOneOf, requireText } from "./validation";

const relations = new Set(HYPOTHESIS_RELATIONS);
const confidences = new Set(HYPOTHESIS_CONFIDENCES);

type HypothesisRow = Omit<Hypothesis, "note_ids"> & { note_ids: string };
const selectHypotheses = `SELECT h.*,
  (SELECT json_group_array(note_id ORDER BY rowid) FROM hypothesis_notes
   WHERE hypothesis_id = h.id) AS note_ids
  FROM hypotheses h`;

function withNoteIds(row: HypothesisRow): Hypothesis {
  return { ...row, note_ids: JSON.parse(row.note_ids) };
}

export function listHypotheses(): Hypothesis[] {
  return getDb()
    .query<HypothesisRow, []>(`${selectHypotheses} ORDER BY h.id DESC`)
    .all()
    .map(withNoteIds);
}

function requireHypothesis(id: number): Hypothesis {
  const row = getDb()
    .query<HypothesisRow, [number]>(`${selectHypotheses} WHERE h.id = ?`)
    .get(id);
  if (!row) throw new Error(`Hypothesis #${id} not found.`);
  return withNoteIds(row);
}

function requireVersion(id: number, version: number): Hypothesis {
  const current = requireHypothesis(id);
  if (current.version !== version)
    throw new Error("This hypothesis has changed. Reload and try again.");
  return current;
}

function checkAncestry({ relation, person_id, relative_id }: HypothesisInput) {
  if (
    (relation === "parent" || relation === "ancestor") &&
    isAncestorOf(person_id, relative_id)
  )
    throw new Error("That would make someone their own ancestor.");
}

function hypothesisValues(input: HypothesisInput) {
  const { person_id, relative_id, relation, confidence, support, conflicts } =
    input;
  if (person_id === relative_id)
    throw new Error("Choose two different people for a hypothesis.");
  requirePerson(person_id);
  requirePerson(relative_id);
  checkAncestry(input);
  return [
    person_id,
    relative_id,
    assertOneOf(relation, relations, "relation"),
    assertOneOf(confidence, confidences, "confidence"),
    requireText(support, "support"),
    conflicts.trim(),
  ];
}

function saveEvidence(id: number, noteIds: number[]): Hypothesis {
  const db = getDb();
  db.query("DELETE FROM hypothesis_notes WHERE hypothesis_id = ?").run(id);
  const insert = db.query(
    "INSERT INTO hypothesis_notes (hypothesis_id, note_id) VALUES (?, ?)",
  );
  for (const noteId of new Set(noteIds)) {
    requireNote(noteId);
    insert.run(id, noteId);
  }
  return requireHypothesis(id);
}

const duplicate =
  "This hypothesis already exists. Check the existing proposal.";

export function createHypothesis(input: HypothesisInput): Hypothesis {
  const db = getDb();
  return db
    .transaction(() => {
      const result = db
        .query(`INSERT INTO hypotheses
      (person_id, relative_id, relation, confidence, support, conflicts)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
        .run(...hypothesisValues(input));
      if (!result.changes) throw new Error(duplicate);
      return saveEvidence(Number(result.lastInsertRowid), input.note_ids);
    })
    .immediate();
}

export function updateHypothesis(
  id: number,
  input: HypothesisInput & { version: number },
): Hypothesis {
  const db = getDb();
  return db
    .transaction(() => {
      const current = requireVersion(id, input.version);
      if (current.status !== "open")
        throw new Error("Only open hypotheses can be edited.");
      const result = db
        .query(`UPDATE OR IGNORE hypotheses SET
      person_id = ?, relative_id = ?, relation = ?, confidence = ?, support = ?,
      conflicts = ?, version = version + 1 WHERE id = ?`)
        .run(...hypothesisValues(input), id);
      if (!result.changes) throw new Error(duplicate);
      return saveEvidence(id, input.note_ids);
    })
    .immediate();
}

function confirmRelationship({
  person_id,
  relative_id,
  relation,
  note_ids,
}: Hypothesis) {
  switch (relation) {
    case "parent":
      addParentChild(relative_id, person_id, "unspecified");
      break;
    case "sibling":
      addSibling(person_id, relative_id);
      break;
    case "partner":
      // addPartnership would overwrite the type and dates of an existing union.
      if (!getPartnersOf(person_id).some((person) => person.id === relative_id))
        addPartnership(person_id, relative_id, "partner");
      break;
    default:
      return;
  }
  for (const note_id of note_ids)
    linkNoteToRelationship({ person_id, relative_id, relation, note_id });
}

export function resolveHypothesis(
  id: number,
  { version, status }: Pick<Hypothesis, "version" | "status">,
): Hypothesis {
  const db = getDb();
  return db
    .transaction(() => {
      const current = requireVersion(id, version);
      const allowed =
        status === "open"
          ? current.status === "rejected"
          : current.status === "open" &&
            (status === "confirmed" || status === "rejected");
      if (!allowed)
        throw new Error(
          `Cannot change a ${current.status} hypothesis to ${status}.`,
        );
      if (status !== "rejected") checkAncestry(current);
      if (status === "confirmed") confirmRelationship(current);
      db.query(
        "UPDATE hypotheses SET status = ?, version = version + 1 WHERE id = ?",
      ).run(status, id);
      return { ...current, status, version: version + 1 };
    })
    .immediate();
}
