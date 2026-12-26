import { getDb } from "../db/database";
import type {
  CreatedBy,
  ParentChildEdge,
  ParentChildType,
  Partnership,
  PartnershipType,
  RelatedPerson,
} from "../shared/types";
import { requirePerson } from "./people";
import {
  assertOneOf,
  fillBlanks,
  parsePartialDate,
  VALID_CREATED_BY,
} from "./validation";

const VALID_PC_TYPES = new Set<ParentChildType>([
  "biological",
  "adoptive",
  "step",
]);
const VALID_PARTNERSHIP_TYPES = new Set<PartnershipType>([
  "married",
  "partner",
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
       ORDER BY COALESCE(p.birth_date, '9999'), p.first_name, p.id`,
    )
    .all(personId);
}

export function getPartnersOf(personId: number): RelatedPerson[] {
  return getDb()
    .query<RelatedPerson, [number, number, number]>(
      `SELECT p.*, pr.type AS relation_type, pr.id AS partnership_id, pr.start_date, pr.end_date,
              pr.created_by AS link_created_by
       FROM partnerships pr
       JOIN people p ON p.id = CASE WHEN pr.person_a_id = ? THEN pr.person_b_id ELSE pr.person_a_id END
       WHERE pr.person_a_id = ? OR pr.person_b_id = ?
       ORDER BY COALESCE(pr.start_date, '9999'), p.first_name`,
    )
    .all(personId, personId, personId);
}

export function getSiblingsOf(personId: number): RelatedPerson[] {
  return getDb()
    .query<RelatedPerson, [number, number]>(
      `SELECT DISTINCT p.*, 'sibling' AS relation_type
       FROM parent_child pc1
       JOIN parent_child pc2 ON pc1.parent_id = pc2.parent_id
       JOIN people p ON p.id = pc2.child_id
       WHERE pc1.child_id = ? AND pc2.child_id != ?
       ORDER BY COALESCE(p.birth_date, '9999'), p.first_name, p.id`,
    )
    .all(personId, personId);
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

/** An agent's link never replaces an existing one of another type. */
export function addParentChild(
  parentId: number,
  childId: number,
  type: ParentChildType = "biological",
  createdBy: CreatedBy = "user",
): void {
  if (parentId === childId)
    throw new Error("A person cannot be their own parent.");
  assertOneOf(type, VALID_PC_TYPES, "parent_child type");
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
      `INSERT OR REPLACE INTO parent_child (parent_id, child_id, type, created_by)
       VALUES (?, ?, ?, ?)`,
    )
    .run(parentId, childId, type, createdBy);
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
      `INSERT INTO partnerships (person_a_id, person_b_id, type, start_date, end_date, created_by)
       VALUES (?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(personAId, personBId, type, cleanStart, cleanEnd, createdBy);

  if (!created) throw new Error("Failed to create partnership.");
  return created;
}

export function removePartnership(id: number): void {
  getDb().query(`DELETE FROM partnerships WHERE id = ?`).run(id);
}

/** Lets an agent undo a link, as long as an agent added it. */
export function removeAgentLink(
  personId: number,
  relativeId: number,
  relation: "parent" | "child" | "partner",
): void {
  const relatives = {
    parent: getParentsOf,
    child: getChildrenOf,
    partner: getPartnersOf,
  }[relation](personId);
  const link = relatives.find((relative) => relative.id === relativeId);
  if (!link) {
    throw new Error(
      `Person #${relativeId} is not a ${relation} of person #${personId}.`,
    );
  }
  if (link.link_created_by !== "agent") {
    throw new Error("The user added this link, so only they can remove it.");
  }

  if (relation === "parent") removeParentChild(relativeId, personId);
  else if (relation === "child") removeParentChild(personId, relativeId);
  else if (link.partnership_id) removePartnership(link.partnership_id);
}
