import { getDb } from "./db";

export type CreatedBy = "user" | "agent";
export type ParentChildType = "biological" | "adoptive" | "step";
export type PartnershipType = "married" | "partner";
export type NoteKind = "hearsay" | "lead" | "evidence";
export type NoteStatus = "inbox" | "researching" | "processed" | "disproved";
export type FactConfidence = "proposed" | "unverified" | "likely" | "verified";

const VALID_CREATED_BY = new Set<CreatedBy>(["user", "agent"]);
const VALID_PC_TYPES = new Set<ParentChildType>([
  "biological",
  "adoptive",
  "step",
]);
const VALID_PARTNERSHIP_TYPES = new Set<PartnershipType>([
  "married",
  "partner",
]);
const VALID_NOTE_KINDS = new Set<NoteKind>(["hearsay", "lead", "evidence"]);
const VALID_NOTE_STATUSES = new Set<NoteStatus>([
  "inbox",
  "researching",
  "processed",
  "disproved",
]);
const VALID_CONFIDENCES = new Set<FactConfidence>([
  "proposed",
  "unverified",
  "likely",
  "verified",
]);

const PARTIAL_ISO_DATE_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

const TAGGED_PEOPLE_SQL = `(
  SELECT GROUP_CONCAT(TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')), ', ')
  FROM note_people np
  JOIN people p ON p.id = np.person_id
  WHERE np.note_id = n.id
) AS tagged_people`;

export interface Person {
  id: number;
  first_name: string;
  last_name: string | null;
  birth_date: string | null;
  death_date: string | null;
  bio: string | null;
  photo_path: string | null;
  created_by: CreatedBy;
}

export interface PersonSummary extends Person {
  fact_count: number;
  note_count: number;
}

export interface ParentChildEdge {
  parent_id: number;
  child_id: number;
  type: ParentChildType;
  created_by: CreatedBy;
}

export interface Partnership {
  id: number;
  person_a_id: number;
  person_b_id: number;
  type: PartnershipType;
  start_date: string | null;
  end_date: string | null;
}

export interface Note {
  id: number;
  title: string | null;
  body: string;
  source: string | null;
  kind: NoteKind;
  status: NoteStatus;
  file_path: string | null;
  created_at: string;
}

export interface InboxNote extends Note {
  tagged_people: string | null;
}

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

export interface RelatedPerson extends Person {
  relation_type: string;
  partnership_id?: number;
  start_date?: string | null;
  end_date?: string | null;
}

export interface PersonProfile {
  person: Person;
  parents: RelatedPerson[];
  children: RelatedPerson[];
  partners: RelatedPerson[];
  facts: FactWithNotes[];
  notes: Note[];
}

export interface TreeData {
  people: PersonSummary[];
  parent_child: ParentChildEdge[];
  partnerships: Partnership[];
}

export interface CreatePersonInput {
  first_name: string;
  last_name?: string | null;
  birth_date?: string | null;
  death_date?: string | null;
  bio?: string | null;
  photo_path?: string | null;
  created_by?: CreatedBy;
}

export interface UpdatePersonInput {
  first_name?: string;
  last_name?: string | null;
  birth_date?: string | null;
  death_date?: string | null;
  bio?: string | null;
  photo_path?: string | null;
}

export interface CreateNoteInput {
  title?: string | null;
  body: string;
  source?: string | null;
  kind?: NoteKind;
  status?: NoteStatus;
  file_path?: string | null;
  person_ids?: number[];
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

// ---------- Validation Helpers ----------

function cleanText(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function requireText(value: string | null | undefined, field: string): string {
  const cleaned = cleanText(value);
  if (!cleaned) throw new Error(`${field} is required.`);
  return cleaned;
}

function assertOneOf<T extends string>(
  value: T,
  allowed: Set<T>,
  field: string,
): T {
  if (!allowed.has(value)) throw new Error(`Invalid ${field}: ${value}`);
  return value;
}

function parsePartialDate(
  value: string | null | undefined,
  field: string,
): string | null {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  if (!PARTIAL_ISO_DATE_RE.test(cleaned)) {
    throw new Error(
      `Invalid ${field} "${cleaned}". Use ISO partial format: YYYY, YYYY-MM, or YYYY-MM-DD.`,
    );
  }
  return cleaned;
}

function requirePerson(id: number, label = "Person"): Person {
  const person = getPersonById(id);
  if (!person) throw new Error(`${label} #${id} not found.`);
  return person;
}

function requireNote(id: number): Note {
  const note = getNoteById(id);
  if (!note) throw new Error(`Note #${id} not found.`);
  return note;
}

function toFtsPrefixQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/["'*():^]/g, "").trim())
    .filter((token) => token.length > 0);
  return tokens.length > 0
    ? tokens.map((token) => `"${token}"*`).join(" ")
    : null;
}

export function fullName(person: {
  first_name: string;
  last_name: string | null;
}): string {
  return [person.first_name, person.last_name].filter(Boolean).join(" ").trim();
}

// ---------- People ----------

export function listPeople(search?: string): PersonSummary[] {
  const db = getDb();
  const query = cleanText(search);
  if (!query) {
    return db
      .query<PersonSummary, []>(
        `SELECT * FROM v_person_profile ORDER BY COALESCE(last_name, ''), first_name, id`,
      )
      .all();
  }
  const like = `%${query}%`;
  return db
    .query<PersonSummary, [string, string, string, string]>(
      `SELECT * FROM v_person_profile
       WHERE first_name LIKE ?
          OR COALESCE(last_name, '') LIKE ?
          OR (first_name || ' ' || COALESCE(last_name, '')) LIKE ?
          OR COALESCE(bio, '') LIKE ?
       ORDER BY COALESCE(last_name, ''), first_name, id`,
    )
    .all(like, like, like, like);
}

export function getPersonById(id: number): Person | null {
  return (
    getDb()
      .query<Person, [number]>(`SELECT * FROM people WHERE id = ?`)
      .get(id) ?? null
  );
}

export function createPerson(input: CreatePersonInput): Person {
  const firstName = requireText(input.first_name, "first_name");
  const createdBy = assertOneOf(
    input.created_by ?? "user",
    VALID_CREATED_BY,
    "created_by",
  );
  const birthDate = parsePartialDate(input.birth_date, "birth_date");
  const deathDate = parsePartialDate(input.death_date, "death_date");

  const created = getDb()
    .query<
      Person,
      [
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        CreatedBy,
      ]
    >(
      `INSERT INTO people (first_name, last_name, birth_date, death_date, bio, photo_path, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      firstName,
      cleanText(input.last_name),
      birthDate,
      deathDate,
      cleanText(input.bio),
      cleanText(input.photo_path),
      createdBy,
    );

  if (!created) throw new Error("Failed to create person.");
  return created;
}

export function updatePerson(id: number, input: UpdatePersonInput): Person {
  const existing = requirePerson(id);

  const firstName =
    input.first_name !== undefined
      ? requireText(input.first_name, "first_name")
      : existing.first_name;
  const lastName =
    input.last_name !== undefined
      ? cleanText(input.last_name)
      : existing.last_name;
  const birthDate =
    input.birth_date !== undefined
      ? parsePartialDate(input.birth_date, "birth_date")
      : existing.birth_date;
  const deathDate =
    input.death_date !== undefined
      ? parsePartialDate(input.death_date, "death_date")
      : existing.death_date;
  const bio = input.bio !== undefined ? cleanText(input.bio) : existing.bio;
  const photoPath =
    input.photo_path !== undefined
      ? cleanText(input.photo_path)
      : existing.photo_path;

  const updated = getDb()
    .query<
      Person,
      [
        string,
        string | null,
        string | null,
        string | null,
        string | null,
        string | null,
        number,
      ]
    >(
      `UPDATE people
       SET first_name = ?, last_name = ?, birth_date = ?, death_date = ?, bio = ?, photo_path = ?
       WHERE id = ?
       RETURNING *`,
    )
    .get(firstName, lastName, birthDate, deathDate, bio, photoPath, id);

  if (!updated) throw new Error(`Failed to update person #${id}.`);
  return updated;
}

export function deletePerson(id: number): void {
  getDb().query(`DELETE FROM people WHERE id = ?`).run(id);
}

export function getPersonProfile(personId: number): PersonProfile | null {
  const person = getPersonById(personId);
  if (!person) return null;

  const db = getDb();

  const parents = db
    .query<RelatedPerson, [number]>(
      `SELECT p.*, pc.type AS relation_type
       FROM parent_child pc
       JOIN people p ON p.id = pc.parent_id
       WHERE pc.child_id = ?
       ORDER BY p.first_name, p.id`,
    )
    .all(personId);

  const children = db
    .query<RelatedPerson, [number]>(
      `SELECT p.*, pc.type AS relation_type
       FROM parent_child pc
       JOIN people p ON p.id = pc.child_id
       WHERE pc.parent_id = ?
       ORDER BY COALESCE(p.birth_date, '9999'), p.first_name, p.id`,
    )
    .all(personId);

  const partners = db
    .query<RelatedPerson, [number, number, number]>(
      `SELECT p.*, pr.type AS relation_type, pr.id AS partnership_id, pr.start_date, pr.end_date
       FROM partnerships pr
       JOIN people p ON p.id = CASE WHEN pr.person_a_id = ? THEN pr.person_b_id ELSE pr.person_a_id END
       WHERE pr.person_a_id = ? OR pr.person_b_id = ?
       ORDER BY COALESCE(pr.start_date, '9999'), p.first_name`,
    )
    .all(personId, personId, personId);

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

  const facts: FactWithNotes[] = rawFacts.map((fact) => ({
    ...fact,
    notes: linkedNotesStmt.all(fact.id),
  }));

  const notes = db
    .query<Note, [number]>(
      `SELECT n.*
       FROM note_people np
       JOIN notes n ON n.id = np.note_id
       WHERE np.person_id = ?
       ORDER BY n.created_at DESC, n.id DESC`,
    )
    .all(personId);

  return { person, parents, children, partners, facts, notes };
}

// ---------- Relationships ----------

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

export function addPartnership(
  person1Id: number,
  person2Id: number,
  type: PartnershipType = "married",
  startDate?: string | null,
  endDate?: string | null,
): Partnership {
  if (person1Id === person2Id)
    throw new Error("A person cannot partner with themselves.");
  assertOneOf(type, VALID_PARTNERSHIP_TYPES, "partnership type");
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
    const updated = db
      .query<
        Partnership,
        [PartnershipType, string | null, string | null, number]
      >(
        `UPDATE partnerships SET type = ?, start_date = ?, end_date = ? WHERE id = ? RETURNING *`,
      )
      .get(type, cleanStart, cleanEnd, existing.id);
    if (!updated) throw new Error("Failed to update partnership.");
    return updated;
  }

  const created = db
    .query<
      Partnership,
      [number, number, PartnershipType, string | null, string | null]
    >(
      `INSERT INTO partnerships (person_a_id, person_b_id, type, start_date, end_date)
       VALUES (?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(personAId, personBId, type, cleanStart, cleanEnd);

  if (!created) throw new Error("Failed to create partnership.");
  return created;
}

export function removePartnership(id: number): void {
  getDb().query(`DELETE FROM partnerships WHERE id = ?`).run(id);
}

// ---------- Notes ----------

export function getResearchInbox(): InboxNote[] {
  return getDb().query<InboxNote, []>(`SELECT * FROM v_research_inbox`).all();
}

export function listAllNotes(status?: NoteStatus): InboxNote[] {
  const db = getDb();
  if (status) {
    assertOneOf(status, VALID_NOTE_STATUSES, "note status");
    return db
      .query<InboxNote, [NoteStatus]>(
        `SELECT n.*, ${TAGGED_PEOPLE_SQL}
         FROM notes n
         WHERE n.status = ?
         ORDER BY n.created_at DESC, n.id DESC`,
      )
      .all(status);
  }
  return db
    .query<InboxNote, []>(
      `SELECT n.*, ${TAGGED_PEOPLE_SQL}
       FROM notes n
       ORDER BY n.created_at DESC, n.id DESC`,
    )
    .all();
}

export function getNoteById(id: number): Note | null {
  return (
    getDb().query<Note, [number]>(`SELECT * FROM notes WHERE id = ?`).get(id) ??
    null
  );
}

export function getInboxNoteById(id: number): InboxNote | null {
  return (
    getDb()
      .query<InboxNote, [number]>(
        `SELECT n.*, ${TAGGED_PEOPLE_SQL} FROM notes n WHERE n.id = ?`,
      )
      .get(id) ?? null
  );
}

export function searchNotes(query: string): InboxNote[] {
  const ftsQuery = toFtsPrefixQuery(query);
  if (!ftsQuery) return getResearchInbox();

  return getDb()
    .query<InboxNote, [string]>(
      `SELECT n.*, ${TAGGED_PEOPLE_SQL}
       FROM notes_fts
       JOIN notes n ON n.id = notes_fts.rowid
       WHERE notes_fts MATCH ?
       ORDER BY bm25(notes_fts), n.created_at DESC`,
    )
    .all(ftsQuery);
}

export function addNote(input: CreateNoteInput): Note {
  const body = requireText(input.body, "Note body");
  const kind = assertOneOf(
    input.kind ?? "hearsay",
    VALID_NOTE_KINDS,
    "note kind",
  );
  const status = assertOneOf(
    input.status ?? "inbox",
    VALID_NOTE_STATUSES,
    "note status",
  );

  const db = getDb();
  return db.transaction(() => {
    const note = db
      .query<
        Note,
        [
          string | null,
          string,
          string | null,
          NoteKind,
          NoteStatus,
          string | null,
        ]
      >(
        `INSERT INTO notes (title, body, source, kind, status, file_path)
         VALUES (?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        cleanText(input.title),
        body,
        cleanText(input.source),
        kind,
        status,
        cleanText(input.file_path),
      );

    if (!note) throw new Error("Failed to create note.");

    if (input.person_ids?.length) {
      const linkStmt = db.query(
        `INSERT OR IGNORE INTO note_people (note_id, person_id) VALUES (?, ?)`,
      );
      for (const personId of input.person_ids) {
        if (Number.isInteger(personId) && personId > 0) {
          requirePerson(personId);
          linkStmt.run(note.id, personId);
        }
      }
    }

    return note;
  })();
}

export function updateNoteStatus(
  noteId: number,
  status: NoteStatus,
): InboxNote | null {
  assertOneOf(status, VALID_NOTE_STATUSES, "note status");
  const result = getDb()
    .query(`UPDATE notes SET status = ? WHERE id = ?`)
    .run(status, noteId);
  return result.changes > 0 ? getInboxNoteById(noteId) : null;
}

export function linkNoteToPerson(noteId: number, personId: number): void {
  requireNote(noteId);
  requirePerson(personId);
  getDb()
    .query(
      `INSERT OR IGNORE INTO note_people (note_id, person_id) VALUES (?, ?)`,
    )
    .run(noteId, personId);
}

export function unlinkNoteFromPerson(noteId: number, personId: number): void {
  getDb()
    .query(`DELETE FROM note_people WHERE note_id = ? AND person_id = ?`)
    .run(noteId, personId);
}

export function deleteNote(noteId: number): void {
  getDb().query(`DELETE FROM notes WHERE id = ?`).run(noteId);
}

// ---------- Facts & Agent Review ----------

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

export function deleteFact(factId: number): void {
  getDb().query(`DELETE FROM facts WHERE id = ?`).run(factId);
}

// ---------- Tree ----------

export function getTreeData(): TreeData {
  const db = getDb();
  return {
    people: listPeople(),
    parent_child: db
      .query<ParentChildEdge, []>(`SELECT * FROM parent_child`)
      .all(),
    partnerships: db.query<Partnership, []>(`SELECT * FROM partnerships`).all(),
  };
}
