import { getDb } from "../db/database";
import type { InboxNote, Note, NoteKind, NoteStatus } from "../shared/types";
import { requirePerson } from "./people";
import { assertOneOf, cleanText, fillBlanks, requireText } from "./validation";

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

export function getNoteById(id: number): Note | null {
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

export type UpdateNoteInput = Partial<
  Pick<Note, "title" | "body" | "source" | "kind" | "status">
>;

export function updateNote(noteId: number, input: UpdateNoteInput): InboxNote {
  const next = { ...requireNote(noteId), ...input };
  getDb()
    .query(
      `UPDATE notes SET title = ?, body = ?, source = ?, kind = ?, status = ? WHERE id = ?`,
    )
    .run(
      cleanText(next.title),
      requireText(next.body, "Note body"),
      cleanText(next.source),
      assertOneOf(next.kind, VALID_NOTE_KINDS, "note kind"),
      assertOneOf(next.status, VALID_NOTE_STATUSES, "note status"),
      noteId,
    );
  const updated = getInboxNoteById(noteId);
  if (!updated) throw new Error(`Note #${noteId} not found.`);
  return updated;
}

/** Lets an agent work on a note without replacing what it already says. */
export function extendNote(
  noteId: number,
  input: {
    title?: string | null;
    source?: string | null;
    status?: NoteStatus;
    append?: string | null;
  },
): InboxNote {
  const note = requireNote(noteId);
  const changes: UpdateNoteInput = fillBlanks<Note>(note, {
    title: cleanText(input.title),
    source: cleanText(input.source),
  });
  if (input.status) changes.status = input.status;
  const addition = cleanText(input.append);
  if (addition) changes.body = `${note.body}\n\n${addition}`;
  return updateNote(noteId, changes);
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
