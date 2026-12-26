import { getDb } from "../db/database";
import { requirePerson } from "./people";
import { assertOneOf, cleanText, requireText } from "./validation";

export type NoteKind = "hearsay" | "lead" | "evidence";
export type NoteStatus = "inbox" | "researching" | "processed" | "disproved";

const VALID_NOTE_KINDS = new Set<NoteKind>(["hearsay", "lead", "evidence"]);
const VALID_NOTE_STATUSES = new Set<NoteStatus>([
  "inbox",
  "researching",
  "processed",
  "disproved",
]);

const TAGGED_PEOPLE_SQL = `(
  SELECT GROUP_CONCAT(TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')), ', ')
  FROM note_people np
  JOIN people p ON p.id = np.person_id
  WHERE np.note_id = n.id
) AS tagged_people,
(
  SELECT GROUP_CONCAT(np.person_id, ',')
  FROM note_people np
  WHERE np.note_id = n.id
) AS tagged_person_ids`;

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
  tagged_person_ids?: string | null;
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

export function getResearchInbox(): InboxNote[] {
  return getDb()
    .query<InboxNote, []>(
      `SELECT n.*, ${TAGGED_PEOPLE_SQL}
       FROM notes n
       WHERE n.status IN ('inbox', 'researching')
       ORDER BY n.created_at DESC, n.id DESC`,
    )
    .all();
}

export function listAllNotes(filters?: {
  status?: NoteStatus;
  kind?: NoteKind;
  q?: string;
}): InboxNote[] {
  const query = filters?.q?.trim();
  let notes = query
    ? searchNotes(query)
    : getDb()
        .query<InboxNote, []>(
          `SELECT n.*, ${TAGGED_PEOPLE_SQL}
           FROM notes n
           ORDER BY n.created_at DESC, n.id DESC`,
        )
        .all();

  if (filters?.status) {
    assertOneOf(filters.status, VALID_NOTE_STATUSES, "note status");
    notes = notes.filter((n) => n.status === filters.status);
  }
  if (filters?.kind) {
    assertOneOf(filters.kind, VALID_NOTE_KINDS, "note kind");
    notes = notes.filter((n) => n.kind === filters.kind);
  }
  return notes;
}

export function listNotesForPerson(personId: number): Note[] {
  return getDb()
    .query<Note, [number]>(
      `SELECT n.*
       FROM note_people np
       JOIN notes n ON n.id = np.note_id
       WHERE np.person_id = ?
       ORDER BY n.created_at DESC, n.id DESC`,
    )
    .all(personId);
}

function getNoteById(id: number): Note | null {
  return (
    getDb().query<Note, [number]>(`SELECT * FROM notes WHERE id = ?`).get(id) ??
    null
  );
}

export function requireNote(id: number): Note {
  const note = getNoteById(id);
  if (!note) throw new Error(`Note #${id} not found.`);
  return note;
}

function getInboxNoteById(id: number): InboxNote | null {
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
