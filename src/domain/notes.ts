import { getDb } from "../db/database";
import {
  type Attachment,
  type InboxNote,
  NOTE_CATEGORIES,
  type Note,
  type NoteCategory,
  type NoteKind,
  type NoteStatus,
  type Page,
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

const NOTE_TEXT_SQL = `
  COALESCE(n.category, '') || ' ' || COALESCE(n.title, '') || ' ' ||
  n.body || ' ' || COALESCE(n.source, '') || ' ' ||
  COALESCE((
    SELECT GROUP_CONCAT(TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')), ', ')
    FROM note_people np JOIN people p ON p.id = np.person_id
    WHERE np.note_id = n.id
  ), '') || ' ' ||
  COALESCE((
    SELECT GROUP_CONCAT(a.original_name, ' ')
    FROM attachments a WHERE a.note_id = n.id
  ), '')`;

export interface CreateNoteInput {
  title?: string | null;
  body: string;
  source?: string | null;
  kind?: NoteKind;
  category?: NoteCategory | null;
  status?: NoteStatus;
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
  return note;
}

function insertAttachments(noteId: number, files: NewAttachment[]): void {
  if (!files.length) return;
  const insert = getDb().query(
    "INSERT INTO attachments (note_id, file_path, original_name) VALUES (?, ?, ?)",
  );
  for (const file of files)
    insert.run(noteId, file.file_path, file.original_name);
}

export function removeAttachment(noteId: number, attachmentId: number): string {
  const file = getDb()
    .query<Attachment, [number, number]>(
      "DELETE FROM attachments WHERE note_id = ? AND id = ? RETURNING *",
    )
    .get(noteId, attachmentId);
  if (!file) throw new Error("Attachment not found on this note.");
  return file.file_path;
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

interface NoteFilters {
  status?: NoteStatus;
  kind?: NoteKind;
  category?: NoteCategory;
  person_id?: number;
  has_attachment?: boolean;
  /** Ranked search: words that begin with these. */
  q?: string;
  /** Every word, anywhere in the note, its people or its file names. */
  contains?: string;
  exclude?: number[];
}

/** SQLite only ignores case in ASCII, so other letters are tried in each case. */
function likePatterns(word: string): string[] {
  const lower = word.toLowerCase();
  const upper = word.toUpperCase();
  const [first = "", ...rest] = lower;
  const capitalized = first.toUpperCase() + rest.join("");
  const isAscii = [...word].every((char) => char.charCodeAt(0) < 128);
  return (isAscii ? [lower] : [lower, upper, capitalized]).map(
    (variant) => `%${variant.replace(/[\\%_]/g, "\\$&")}%`,
  );
}

function noteConditions(filters: NoteFilters) {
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
      "EXISTS (SELECT 1 FROM attachments a WHERE a.note_id = n.id) = ?",
    );
    params.push(Number(filters.has_attachment));
  }
  if (filters.exclude?.length) {
    clauses.push("n.id NOT IN (SELECT value FROM json_each(?))");
    params.push(JSON.stringify(filters.exclude));
  }
  const words = filters.contains?.split(/\s+/).filter(Boolean) ?? [];
  if (words.length) {
    const matches = words.map((word) => {
      const patterns = likePatterns(word);
      params.push(...patterns);
      return `(${patterns.map(() => "text LIKE ? ESCAPE '\\'").join(" OR ")})`;
    });
    clauses.push(
      `EXISTS (SELECT 1 FROM (SELECT ${NOTE_TEXT_SQL} AS text) WHERE ${matches.join(" AND ")})`,
    );
  }
  const from = `FROM notes n
     ${fts ? "JOIN notes_fts ON n.id = notes_fts.rowid" : ""}
     ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}`;
  const order = `${fts ? "bm25(notes_fts)," : ""} n.created_at DESC, n.id DESC`;
  return { from, order, params };
}

export function pageNotes(
  filters: NoteFilters,
  { limit, offset }: { limit: number; offset: number },
): Page<InboxNote> {
  const db = getDb();
  const { from, order, params } = noteConditions(filters);
  const items = db
    .query<InboxNote, (string | number)[]>(
      `SELECT n.*, ${TAGGED_PEOPLE_SQL} ${from} ORDER BY ${order} LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset)
    .map(withAttachments);
  const count = db
    .query<{ total: number }, (string | number)[]>(
      `SELECT COUNT(*) AS total ${from}`,
    )
    .get(...params);
  return { items, total: count?.total ?? 0 };
}

const EXCERPT_CHARS = 300;

/** Enough to choose a note by: its opening, or the part around the search text. */
function excerpt(body: string, query = ""): string {
  const text = body.replace(/\s+/g, " ").trim();
  const lower = text.toLowerCase();
  const hits = query
    .toLowerCase()
    .split(/\s+/)
    .map((word) => (word ? lower.indexOf(word) : -1))
    .filter((at) => at >= 0);
  const start = hits.length ? Math.max(0, Math.min(...hits) - 80) : 0;
  const end = start + EXCERPT_CHARS;
  return `${start ? "…" : ""}${text.slice(start, end)}${end < text.length ? "…" : ""}`;
}

/** Notes without their full text or files, so a long list stays readable. */
export function summarizeNotes(notes: InboxNote[], query?: string) {
  return notes.map(({ body, attachments, ...note }) => ({
    ...note,
    excerpt: excerpt(body, query),
    attachment_count: attachments.length,
  }));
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
    ? pageNotes({ q: query }, { limit: -1, offset: 0 }).items // -1 is no limit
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
        ]
      >(
        `INSERT INTO notes (title, body, source, kind, status, category)
         VALUES (?, ?, ?, ?, ?, ?)
         RETURNING *`,
      )
      .get(
        cleanText(input.title),
        body,
        cleanText(input.source),
        kind,
        status,
        noteCategory(input.category),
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

export function deleteNote(noteId: number): void {
  getDb().query(`DELETE FROM notes WHERE id = ?`).run(noteId);
}
