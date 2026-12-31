import { getDb } from "../db/database";
import { dateSortKey } from "../shared/dates";
import type {
  CreatedBy,
  ParentChildEdge,
  ParentChildType,
  Partnership,
  PartnershipDetails,
  PartnershipType,
  RelatedPerson,
  RelationKind,
  RelationshipEvidence,
  RelationshipNoteInput,
} from "../shared/types";
import { requireNote, withNoteDetails } from "./notes";
import { requirePerson } from "./people";
import {
  assertOneOf,
  cleanText,
  fillBlanks,
  parsePartialDate,
  requireText,
  VALID_CREATED_BY,
} from "./validation";

const VALID_PC_TYPES = new Set<ParentChildType>([
  "unspecified",
  "biological",
  "adoptive",
  "step",
]);
const VALID_PARTNERSHIP_TYPES = new Set<PartnershipType>([
  "married",
  "partner",
  "divorced",
]);

export function getParentsOf(personId: number): RelatedPerson[] {
  return getDb()
    .query<RelatedPerson, [number]>(
      `SELECT p.*, pc.type AS relation_type, pc.created_by AS link_created_by
       FROM parent_child pc
       JOIN people p ON p.id = pc.parent_id
       WHERE pc.child_id = ?
       ORDER BY p.first_name, p.id`,
    )
    .all(personId);
}

export function getChildrenOf(personId: number): RelatedPerson[] {
  return getDb()
    .query<RelatedPerson, [number]>(
      `SELECT p.*, pc.type AS relation_type, pc.created_by AS link_created_by
       FROM parent_child pc
       JOIN people p ON p.id = pc.child_id
       WHERE pc.parent_id = ?
       ORDER BY p.first_name, p.id`,
    )
    .all(personId)
    .sort(
      (a, b) =>
        dateSortKey(a.birth_date).localeCompare(dateSortKey(b.birth_date)) ||
        a.first_name.localeCompare(b.first_name) ||
        a.id - b.id,
    );
}

export function getPartnersOf(personId: number): RelatedPerson[] {
  return getDb()
    .query<RelatedPerson, [number, number, number]>(
      `SELECT p.*, pr.type AS relation_type, pr.id AS partnership_id, pr.start_date, pr.end_date,
              pr.created_by AS link_created_by
       FROM partnerships pr
       JOIN people p ON p.id = CASE WHEN pr.person_a_id = ? THEN pr.person_b_id ELSE pr.person_a_id END
       WHERE pr.person_a_id = ? OR pr.person_b_id = ?
       ORDER BY p.first_name`,
    )
    .all(personId, personId, personId)
    .sort(
      (a, b) =>
        dateSortKey(a.start_date).localeCompare(dateSortKey(b.start_date)) ||
        a.first_name.localeCompare(b.first_name),
    );
}

export function getSiblingsOf(personId: number): RelatedPerson[] {
  return getDb()
    .query<RelatedPerson, [number, number, number, number]>(
      `WITH relatives(id, created_by) AS (
         SELECT person_b_id, created_by FROM siblings WHERE person_a_id = ?
         UNION ALL
         SELECT person_a_id, created_by FROM siblings WHERE person_b_id = ?
         UNION ALL
         SELECT pc2.child_id, NULL
         FROM parent_child pc1 JOIN parent_child pc2 ON pc1.parent_id = pc2.parent_id
         WHERE pc1.child_id = ? AND pc2.child_id != ?
       )
       SELECT p.*, 'sibling' AS relation_type, MAX(r.created_by) AS link_created_by
       FROM relatives r JOIN people p ON p.id = r.id
       GROUP BY p.id
       ORDER BY p.first_name, p.id`,
    )
    .all(personId, personId, personId, personId)
    .sort(
      (a, b) =>
        dateSortKey(a.birth_date).localeCompare(dateSortKey(b.birth_date)) ||
        a.first_name.localeCompare(b.first_name) ||
        a.id - b.id,
    );
}

export function addSibling(
  personId: number,
  siblingId: number,
  createdBy: CreatedBy = "user",
): void {
  if (personId === siblingId)
    throw new Error("A person cannot be their own sibling.");
  assertOneOf(createdBy, VALID_CREATED_BY, "created_by");
  requirePerson(personId);
  requirePerson(siblingId);
  getDb()
    .query(`INSERT INTO siblings (person_a_id, person_b_id, created_by, created_at)
    VALUES (?, ?, ?, datetime('now')) ON CONFLICT(person_a_id, person_b_id) DO NOTHING`)
    .run(
      Math.min(personId, siblingId),
      Math.max(personId, siblingId),
      createdBy,
    );
}

export function removeSibling(personId: number, siblingId: number): void {
  getDb()
    .query("DELETE FROM siblings WHERE person_a_id = ? AND person_b_id = ?")
    .run(Math.min(personId, siblingId), Math.max(personId, siblingId));
}

export function listParentChildEdges(): ParentChildEdge[] {
  return getDb().query<ParentChildEdge, []>(`SELECT * FROM parent_child`).all();
}

export function listPartnerships(): Partnership[] {
  return getDb().query<Partnership, []>(`SELECT * FROM partnerships`).all();
}

/** Walks up from `personId`; UNION also stops on cycles already in old data. */
export function isAncestorOf(ancestorId: number, personId: number): boolean {
  const row = getDb()
    .query<{ found: number }, [number, number]>(
      `WITH RECURSIVE ancestors(id) AS (
         SELECT parent_id FROM parent_child WHERE child_id = ?
         UNION
         SELECT pc.parent_id FROM parent_child pc JOIN ancestors a ON pc.child_id = a.id
       )
       SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = ?) AS found`,
    )
    .get(personId, ancestorId);
  return row?.found === 1;
}

/**
 * Biological unless told otherwise. An existing link keeps its type unless a
 * known one is given, and adding a relative never replaces an existing type for an agent.
 */
export function addParentChild(
  parentId: number,
  childId: number,
  type?: ParentChildType,
  createdBy: CreatedBy = "user",
): void {
  if (parentId === childId)
    throw new Error("A person cannot be their own parent.");
  if (type) assertOneOf(type, VALID_PC_TYPES, "parent_child type");
  assertOneOf(createdBy, VALID_CREATED_BY, "created_by");
  requirePerson(parentId, "Parent");
  requirePerson(childId, "Child");
  if (isAncestorOf(childId, parentId)) {
    throw new Error(
      "That would make someone their own ancestor. Check who is the parent.",
    );
  }

  if (createdBy === "agent") {
    const existing = getDb()
      .query<ParentChildEdge, [number, number]>(
        `SELECT * FROM parent_child WHERE parent_id = ? AND child_id = ?`,
      )
      .get(parentId, childId);
    if (existing) {
      fillBlanks(existing, { type });
      return;
    }
  }

  getDb()
    .query(
      `INSERT INTO parent_child (parent_id, child_id, type, created_by, created_at)
       VALUES (?, ?, ?, ?, datetime('now'))
       ON CONFLICT(parent_id, child_id) DO UPDATE SET type = excluded.type, created_by = excluded.created_by
       WHERE ?`,
    )
    .run(
      parentId,
      childId,
      type ?? "biological",
      createdBy,
      type !== undefined && type !== "unspecified",
    );
}

/** Compare and update only the type: preserve link authorship, dates and evidence. */
export function changeParentType(
  parentId: number,
  childId: number,
  expected: ParentChildType,
  type: ParentChildType,
) {
  assertOneOf(type, VALID_PC_TYPES, "parent_child type");
  const edge = getDb()
    .query<ParentChildEdge, [ParentChildType, number, number, ParentChildType]>(
      "UPDATE parent_child SET type = ? WHERE parent_id = ? AND child_id = ? AND type = ? RETURNING *",
    )
    .get(type, parentId, childId, expected);
  if (!edge)
    throw new Error(
      `Missing or stale parent link #${parentId} → #${childId}. Read the profile again.`,
    );
  return edge;
}

export function changePartnershipType(
  first: number,
  second: number,
  expected: PartnershipType,
  type: PartnershipType,
) {
  assertOneOf(type, VALID_PARTNERSHIP_TYPES, "partnership type");
  const edge = getDb()
    .query<Partnership, [PartnershipType, number, number, PartnershipType]>(
      "UPDATE partnerships SET type = ? WHERE person_a_id = ? AND person_b_id = ? AND type = ? RETURNING *",
    )
    .get(type, Math.min(first, second), Math.max(first, second), expected);
  if (!edge)
    throw new Error(
      `Missing or stale partnership #${first} / #${second}. Read the profile again.`,
    );
  return edge;
}

/** The user's edit of a partnership. Like the others, it keeps authorship and evidence. */
export function updatePartnership(
  id: number,
  expected: PartnershipDetails,
  next: PartnershipDetails,
): Partnership {
  assertOneOf(next.type, VALID_PARTNERSHIP_TYPES, "partnership type");
  const edge = getDb()
    .query<Partnership, (string | number | null)[]>(
      `UPDATE partnerships SET type = ?, start_date = ?, end_date = ?
       WHERE id = ? AND type = ? AND start_date IS ? AND end_date IS ? RETURNING *`,
    )
    .get(
      next.type,
      parsePartialDate(next.start_date, "start_date"),
      parsePartialDate(next.end_date, "end_date"),
      id,
      expected.type,
      expected.start_date,
      expected.end_date,
    );
  if (!edge)
    throw new Error(
      "This partnership was changed or removed in the meantime. Reload and try again.",
    );
  return edge;
}

export function removeParentChild(parentId: number, childId: number): void {
  getDb()
    .query(`DELETE FROM parent_child WHERE parent_id = ? AND child_id = ?`)
    .run(parentId, childId);
}

/** An agent only fills in missing dates when the two are already partners. */
export function addPartnership(
  person1Id: number,
  person2Id: number,
  type: PartnershipType = "married",
  startDate?: string | null,
  endDate?: string | null,
  createdBy: CreatedBy = "user",
): Partnership {
  if (person1Id === person2Id)
    throw new Error("A person cannot partner with themselves.");
  assertOneOf(type, VALID_PARTNERSHIP_TYPES, "partnership type");
  assertOneOf(createdBy, VALID_CREATED_BY, "created_by");
  requirePerson(person1Id);
  requirePerson(person2Id);

  const personAId = Math.min(person1Id, person2Id);
  const personBId = Math.max(person1Id, person2Id);
  const cleanStart = parsePartialDate(startDate, "start_date");
  const cleanEnd = parsePartialDate(endDate, "end_date");

  const db = getDb();
  const existing = db
    .query<Partnership, [number, number]>(
      `SELECT * FROM partnerships WHERE person_a_id = ? AND person_b_id = ?`,
    )
    .get(personAId, personBId);

  if (existing) {
    const input = { type, start_date: cleanStart, end_date: cleanEnd };
    const next =
      createdBy === "agent"
        ? { ...existing, ...fillBlanks<Partnership>(existing, input) }
        : { ...input, created_by: createdBy };
    const updated = db
      .query<
        Partnership,
        [PartnershipType, string | null, string | null, CreatedBy, number]
      >(
        `UPDATE partnerships SET type = ?, start_date = ?, end_date = ?, created_by = ? WHERE id = ? RETURNING *`,
      )
      .get(
        next.type,
        next.start_date,
        next.end_date,
        next.created_by,
        existing.id,
      );
    if (!updated) throw new Error("Failed to update partnership.");
    return updated;
  }

  const created = db
    .query<
      Partnership,
      [number, number, PartnershipType, string | null, string | null, CreatedBy]
    >(
      `INSERT INTO partnerships (person_a_id, person_b_id, type, start_date, end_date, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
       RETURNING *`,
    )
    .get(personAId, personBId, type, cleanStart, cleanEnd, createdBy);

  if (!created) throw new Error("Failed to create partnership.");
  return created;
}

export function removePartnership(id: number): void {
  getDb().query(`DELETE FROM partnerships WHERE id = ?`).run(id);
}

const relativesByKind = {
  parent: getParentsOf,
  child: getChildrenOf,
  partner: getPartnersOf,
  sibling: getSiblingsOf,
};

function requireRelationship(
  personId: number,
  relativeId: number,
  relation: RelationKind,
): RelatedPerson {
  const link = relativesByKind[relation](personId).find(
    (p) => p.id === relativeId,
  );
  if (!link || (relation === "sibling" && !link.link_created_by)) {
    throw new Error(
      `No direct ${relation} link from person #${personId} to #${relativeId}.`,
    );
  }
  return link;
}

/** Foreign key columns, in parent/child, partnership, sibling order. */
function relationshipKey(
  personId: number,
  relation: RelationKind,
  relative: RelatedPerson,
): (number | null)[] {
  switch (relation) {
    case "parent":
      return [relative.id, personId, null, null, null];
    case "child":
      return [personId, relative.id, null, null, null];
    case "partner":
      return [null, null, relative.partnership_id ?? null, null, null];
    case "sibling":
      return [
        null,
        null,
        null,
        Math.min(personId, relative.id),
        Math.max(personId, relative.id),
      ];
  }
}

export function linkNoteToRelationship(
  input: RelationshipNoteInput & { expected_explanation?: string | null },
): void {
  const { person_id, relative_id, relation, note_id, expected_explanation } =
    input;
  const db = getDb();
  db.transaction(() => {
    requireNote(note_id);
    const link = requireRelationship(person_id, relative_id, relation);
    const key = relationshipKey(person_id, relation, link);
    // A revision must never recreate a citation someone removed.
    if (expected_explanation !== undefined) {
      const result = db
        .query(`UPDATE relationship_notes SET explanation = ?
        WHERE parent_id IS ? AND child_id IS ? AND partnership_id IS ?
          AND sibling_a_id IS ? AND sibling_b_id IS ? AND note_id = ? AND explanation IS ?`)
        .run(
          requireText(input.explanation, "Explanation"),
          ...key,
          note_id,
          expected_explanation,
        );
      if (!result.changes)
        throw new Error(
          "Citation missing or explanation changed. Read get_person_profile again and reassess.",
        );
      return;
    }
    const result = db
      .query(`INSERT INTO relationship_notes
      (parent_id, child_id, partnership_id, sibling_a_id, sibling_b_id, note_id, explanation)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT DO UPDATE SET explanation = COALESCE(relationship_notes.explanation, excluded.explanation)
      WHERE relationship_notes.explanation IS NULL OR excluded.explanation IS NULL
        OR relationship_notes.explanation = excluded.explanation`)
      .run(...key, note_id, cleanText(input.explanation));
    if (!result.changes)
      throw new Error(
        "This note is already linked with a different explanation. For an approved revision, read get_person_profile and pass expected_explanation.",
      );
  })();
}

export function unlinkRelationshipNote(linkId: number): void {
  getDb().query("DELETE FROM relationship_notes WHERE id = ?").run(linkId);
}

export function getRelativesWithEvidence(
  personId: number,
  relation: RelationKind,
): RelatedPerson[] {
  const relatives = relativesByKind[relation](personId);
  const notes = getDb().query<RelationshipEvidence, (number | null)[]>(
    `SELECT rn.id AS link_id, rn.explanation, n.*
     FROM relationship_notes rn JOIN notes n ON n.id = rn.note_id
     WHERE (rn.parent_id = ? AND rn.child_id = ?) OR rn.partnership_id = ?
        OR (rn.sibling_a_id = ? AND rn.sibling_b_id = ?)
     ORDER BY n.id DESC`,
  );
  for (const relative of relatives) {
    relative.evidence = notes
      .all(...relationshipKey(personId, relation, relative))
      .map(withNoteDetails);
  }
  return relatives;
}

/** Lets an agent undo a link, as long as an agent added it. */
export function removeAgentLink(
  personId: number,
  relativeId: number,
  relation: RelationKind,
): void {
  const link = requireRelationship(personId, relativeId, relation);
  if (link.link_created_by !== "agent") {
    throw new Error("The user added this link, so only they can remove it.");
  }

  if (relation === "parent") removeParentChild(relativeId, personId);
  else if (relation === "child") removeParentChild(personId, relativeId);
  else if (relation === "sibling") removeSibling(personId, relativeId);
  else if (link.partnership_id) removePartnership(link.partnership_id);
}
