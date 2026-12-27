import { getDb } from "../db/database";
import {
  type Attachment,
  type InboxNote,
  NOTE_CATEGORIES,
  type Note,
  type NoteCategory,
  type NoteKind,
  type NoteStatus,
} from "../shared/types";
import { requirePerson } from "./people";
import { assertOneOf, cleanText, fillBlanks, requireText } from "./validation";

const VALID_CATEGORIES = new Set(NOTE_CATEGORIES);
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
  category?: NoteCategory | null;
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

type NewAttachment = Pick<Attachment, "file_path" | "original_name">;

export function withAttachments<T extends Note>(note: T): T {
  note.attachments = getDb()
    .query<Attachment, [number]>(
      "SELECT * FROM attachments WHERE note_id = ? ORDER BY id",
    )
    .all(note.id);
  // A legacy upload can be shared by multiple notes, unlike new uploads.
  if (
    note.file_path &&
    !note.attachments.some((a) => a.file_path === note.file_path)
  ) {
    note.attachments.unshift({
      id: 0,
      note_id: note.id,
      file_path: note.file_path,
      original_name: note.file_path,
    });
  }
  return note;
}

function insertAttachments(noteId: number, files: NewAttachment[]): void {
  if (!files.length) return;
  const db = getDb();
  const insert = db.query(
    "INSERT INTO attachments (note_id, file_path, original_name) VALUES (?, ?, ?)",
  );
  for (const file of files)
    insert.run(noteId, file.file_path, file.original_name);
  db.query(
    "UPDATE notes SET file_path = ? WHERE id = ? AND file_path IS NULL",
  ).run(files[0].file_path, noteId);
}

export function removeAttachment(noteId: number, attachmentId: number): string {
  const db = getDb();
  return db.transaction(() => {
    const note = requireNote(noteId);
    const file = note.attachments.find((a) => a.id === attachmentId);
    if (!file) throw new Error("Attachment not found on this note.");
    db.query("DELETE FROM attachments WHERE note_id = ? AND id = ?").run(
      noteId,
      attachmentId,
    );
    if (note.file_path === file.file_path) {
      const next = note.attachments.find((a) => a.id !== attachmentId);
      db.query("UPDATE notes SET file_path = ? WHERE id = ?").run(
        next?.file_path ?? null,
        noteId,
      );
    }
    return file.file_path;
  })();
}

export function getResearchInbox(): InboxNote[] {
  return getDb()
    .query<InboxNote, []>(
      `SELECT n.*, ${TAGGED_PEOPLE_SQL}
       FROM notes n
       WHERE n.status IN ('inbox', 'researching')
       ORDER BY n.created_at DESC, n.id DESC`,
    )
    .all()
    .map(withAttachments);
}

export function listAllNotes(
  filters: {
    status?: NoteStatus;
    kind?: NoteKind;
    category?: NoteCategory;
    person_id?: number;
    has_attachment?: boolean;
    q?: string;
  } = {},
): InboxNote[] {
  const fts = toFtsPrefixQuery(filters.q ?? "");
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (fts) {
    clauses.push("notes_fts MATCH ?");
    params.push(fts);
  }
  if (filters.status) {
    clauses.push("n.status = ?");
    params.push(
      assertOneOf(filters.status, VALID_NOTE_STATUSES, "note status"),
    );
  }
  if (filters.kind) {
    clauses.push("n.kind = ?");
    params.push(assertOneOf(filters.kind, VALID_NOTE_KINDS, "note kind"));
  }
  if (filters.category) {
    clauses.push("n.category = ?");
    params.push(
      assertOneOf(filters.category, VALID_CATEGORIES, "note category"),
    );
  }
  if (filters.person_id !== undefined) {
    clauses.push(
      "EXISTS (SELECT 1 FROM note_people np WHERE np.note_id = n.id AND np.person_id = ?)",
    );
    params.push(filters.person_id);
  }
  if (filters.has_attachment !== undefined) {
    clauses.push(
      "(n.file_path IS NOT NULL OR EXISTS (SELECT 1 FROM attachments a WHERE a.note_id = n.id)) = ?",
    );
    params.push(Number(filters.has_attachment));
  }
  return getDb()
    .query<InboxNote, (string | number)[]>(
      `SELECT n.*, ${TAGGED_PEOPLE_SQL} FROM notes n
     ${fts ? "JOIN notes_fts ON n.id = notes_fts.rowid" : ""}
     ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}
     ORDER BY ${fts ? "bm25(notes_fts)," : ""} n.created_at DESC, n.id DESC`,
    )
    .all(...params)
    .map(withAttachments);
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
    .all(personId)
    .map(withAttachments);
}

export function getNoteById(id: number): InboxNote | null {
  const note = getDb()
    .query<InboxNote, [number]>(
      `SELECT n.*, ${TAGGED_PEOPLE_SQL} FROM notes n WHERE n.id = ?`,
    )
    .get(id);
  return note ? withAttachments(note) : null;
}

export function requireNote(id: number): InboxNote {
  const note = getNoteById(id);
  if (!note) throw new Error(`Note #${id} not found.`);
  return note;
}

export function searchNotes(query: string): InboxNote[] {
  return toFtsPrefixQuery(query)
    ? listAllNotes({ q: query })
    : getResearchInbox();
}

function noteCategory(category?: NoteCategory | null): NoteCategory | null {
  return category == null
    ? null
    : assertOneOf(category, VALID_CATEGORIES, "note category");
}

export function addNote(
  input: CreateNoteInput,
  files: NewAttachment[] = [],
): Note {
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
          NoteCategory | null,
          string | null,
        ]
      >(
        `INSERT INTO notes (title, body, source, kind, status, category, file_path)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        cleanText(input.title),
        body,
        cleanText(input.source),
        kind,
        status,
        noteCategory(input.category),
        cleanText(input.file_path) ?? files[0]?.file_path ?? null,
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

    insertAttachments(note.id, files);
    return withAttachments(note);
  })();
}

export type UpdateNoteInput = Partial<
  Pick<Note, "title" | "body" | "source" | "kind" | "status" | "category">
>;

export function updateNote(
  noteId: number,
  input: UpdateNoteInput,
  files: NewAttachment[] = [],
): InboxNote {
  return getDb().transaction(() => {
    const next = { ...requireNote(noteId), ...input };
    getDb()
      .query(
        `UPDATE notes SET title = ?, body = ?, source = ?, kind = ?, status = ?, category = ? WHERE id = ?`,
      )
      .run(
        cleanText(next.title),
        requireText(next.body, "Note body"),
        cleanText(next.source),
        assertOneOf(next.kind, VALID_NOTE_KINDS, "note kind"),
        assertOneOf(next.status, VALID_NOTE_STATUSES, "note status"),
        noteCategory(next.category),
        noteId,
      );
    insertAttachments(noteId, files);
    return requireNote(noteId);
  })();
}

/** Lets an agent work on a note without replacing what it already says. */
export function extendNote(
  noteId: number,
  input: {
    title?: string | null;
    source?: string | null;
    status?: NoteStatus;
    category?: NoteCategory;
    append?: string | null;
  },
): InboxNote {
  const note = requireNote(noteId);
  const changes: UpdateNoteInput = fillBlanks<Note>(note, {
    title: cleanText(input.title),
    source: cleanText(input.source),
    category: input.category,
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

export function noteDestination(id: number): string | null {
  const row = getDb()
    .query<{ person_id: number | null; note_id: number | null }, [number]>(
      "SELECT person_id, note_id FROM note_redirects WHERE old_id = ?",
    )
    .get(id);
  if (!row) return null;
  return row.person_id
    ? `/people/${requirePerson(row.person_id).slug}`
    : `/inbox?note=${row.note_id}`;
}

export function deleteNote(noteId: number): void {
  getDb().query(`DELETE FROM notes WHERE id = ?`).run(noteId);
}
