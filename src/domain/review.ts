import { getDb } from "../db/database";
import type { Fact, Note, PendingReviewItem } from "../shared/types";
import { proposeFact } from "./facts";
import { addNote, deleteNote, extendNote, requireNote } from "./notes";
import { requirePerson, updatePerson } from "./people";

type PendingFact = Omit<PendingReviewItem, "notes">;
type LinkedNote = PendingReviewItem["notes"][number] & { fact_id: number };

export function getPendingReview(): PendingReviewItem[] {
  const db = getDb();
  const facts = db
    .query<PendingFact, []>(
      `SELECT f.id AS fact_id, f.person_id, p.slug AS person_slug,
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

function removeProposal(factId: number): Fact | null {
  return getDb()
    .query<Fact, [number]>(
      `DELETE FROM facts WHERE id = ? AND created_by = 'agent' AND confidence = 'proposed'
       RETURNING *`,
    )
    .get(factId);
}

/** An agent taking back its own suggestion isn't a human rejection. */
export function withdrawProposedFact(factId: number): boolean {
  return removeProposal(factId) !== null;
}

type Reference = Pick<Note, "id" | "title" | "source">;
type ProposalSnapshot = Pick<Fact, "type" | "value" | "date" | "place"> & {
  notes: Reference[];
};

function rejectionNote(factId: number, proposal: ProposalSnapshot) {
  const { type, value, date, place, notes } = proposal;
  const lines = [`Rejected proposed fact #${factId}: ${type}: ${value}`];
  if (date) lines.push(`Date: ${date}`);
  if (place) lines.push(`Place: ${place}`);
  if (notes.length) lines.push("", "Supporting notes:");
  for (const note of notes) {
    const label = [note.title, note.source].filter(Boolean).join(" — ");
    lines.push(`- Note #${note.id}${label ? `: ${label}` : ""}`);
  }
  return {
    title: `Rejected proposal: ${type}`,
    body: lines.join("\n"),
    kind: "lead",
    category: "research",
    status: "processed",
  } as const;
}

export function rejectProposedFact(factId: number): boolean {
  const db = getDb();
  return db.transaction(() => {
    // Capture references before the proposal's fact_notes cascade away.
    const notes = db
      .query<Reference, [number]>(
        `SELECT n.id, n.title, n.source FROM fact_notes fn
         JOIN notes n ON n.id = fn.note_id WHERE fn.fact_id = ? ORDER BY n.id`,
      )
      .all(factId);
    const fact = removeProposal(factId);
    if (!fact) return false;
    const { type, value, date, place } = fact;
    const snapshot = { type, value, date, place, notes };
    const archive = addNote({
      ...rejectionNote(factId, snapshot),
      person_ids: [fact.person_id],
    });
    db.query(
      `INSERT INTO rejected_proposals (fact_id, person_id, archive_note_id, snapshot)
       VALUES (?, ?, ?, ?)`,
    ).run(factId, fact.person_id, archive.id, JSON.stringify(snapshot));
    return true;
  })();
}

/** Undo only this rejection. Never erase edits or new links to the archive. */
export function restoreRejectedFact(factId: number): Fact | null {
  const db = getDb();
  return db.transaction(() => {
    const row = db
      .query<
        { person_id: number; archive_note_id: number; snapshot: string },
        [number]
      >(`SELECT * FROM rejected_proposals WHERE fact_id = ?`)
      .get(factId);
    if (!row) return null;
    const snapshot: ProposalSnapshot = JSON.parse(row.snapshot);
    const archive = requireNote(row.archive_note_id);
    const original = rejectionNote(factId, snapshot);
    const restored = proposeFact({
      ...snapshot,
      person_id: row.person_id,
      note_ids: snapshot.notes
        .filter((note) =>
          db.query("SELECT 1 FROM notes WHERE id = ?").get(note.id),
        )
        .map((note) => note.id),
    });
    db.query("DELETE FROM rejected_proposals WHERE fact_id = ?").run(factId);
    if (
      archive.title === original.title &&
      archive.body === original.body &&
      archive.kind === original.kind &&
      archive.category === original.category &&
      archive.status === original.status &&
      archive.source === null &&
      archive.tagged_person_ids === String(row.person_id) &&
      !archive.attachments.length &&
      !db.query("SELECT 1 FROM fact_notes WHERE note_id = ?").get(archive.id) &&
      !db
        .query("SELECT 1 FROM relationship_notes WHERE note_id = ?")
        .get(archive.id)
    ) {
      deleteNote(archive.id);
    } else {
      extendNote(archive.id, {
        append: `Correction: Rejection of proposal #${factId} was undone. Restored for review as proposed fact #${restored.id}.`,
      });
    }
    return restored;
  })();
}
