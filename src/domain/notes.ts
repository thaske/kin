import { getDb } from "../db/database";
import { foldText, searchWords } from "../shared/foldText";
import {
  type Attachment,
  type CreatedBy,
  type InboxNote,
  NOTE_CATEGORIES,
  type Note,
  type NoteCategory,
  type NoteSort,
  type Page,
} from "../shared/types";
import { cite, evidence } from "./evidence";
import { requirePerson } from "./people";
import {
  assertOneOf,
  cleanText,
  fillBlanks,
  requireText,
  VALID_CREATED_BY,
} from "./validation";

const VALID_CATEGORIES = new Set(NOTE_CATEGORIES);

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
  n.body || ' ' || COALESCE((SELECT group_concat(COALESCE(h.title,'') || ' ' || h.body,' ') FROM record_history h WHERE h.note_id=n.id),'') || ' ' || COALESCE(n.source, '') || ' ' ||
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
  citation?: Parameters<typeof cite>[1];
  title?: string | null;
  body: string;
  source?: string | null;
  category?: NoteCategory | null;
  created_by?: CreatedBy;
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

interface NoteFilters {
  category?: NoteCategory;
  person_id?: number;
  has_attachment?: boolean;
  untagged?: boolean;
  cited?: boolean;
  created_by?: CreatedBy;
  sort?: NoteSort;
  /** Ranked search: words that begin with these. */
  q?: string;
  /** Every word, accents aside, anywhere in the note, its people or its file names. */
  contains?: string;
  exclude?: number[];
}

/**
 * Of the notes in `from`, those with every word somewhere in them. SQLite can't
 * ignore accents, so the comparing happens here.
 */
function idsContaining(
  words: string[],
  from: string,
  params: (string | number)[],
): number[] {
  return getDb()
    .query<{ id: number; text: string }, (string | number)[]>(
      `SELECT n.id, ${NOTE_TEXT_SQL} AS text ${from}`,
    )
    .all(...params)
    .filter(({ text }) => {
      const folded = foldText(text);
      return words.every((word) => folded.includes(word));
    })
    .map(({ id }) => id);
}

function noteConditions(filters: NoteFilters) {
  const fts = toFtsPrefixQuery(filters.q ?? "");
  const joinParams: (string | number)[] = [];
  const clauses: string[] = [];
  const whereParams: (string | number)[] = [];
  if (fts) {
    joinParams.push(fts);
    clauses.push(
      `(fts.id IS NOT NULL OR EXISTS (
        SELECT 1 FROM record_history h
        JOIN record_history_fts ON record_history_fts.rowid = h.id
        WHERE h.note_id = n.id AND record_history_fts MATCH ?
      ))`,
    );
    whereParams.push(fts);
  }
  if (filters.category) {
    // Notes without a type count as sources, as they do on a profile.
    clauses.push("COALESCE(n.category, 'source') = ?");
    whereParams.push(
      assertOneOf(filters.category, VALID_CATEGORIES, "note category"),
    );
  }
  if (filters.person_id !== undefined) {
    clauses.push(
      "EXISTS (SELECT 1 FROM note_people np WHERE np.note_id = n.id AND np.person_id = ?)",
    );
    whereParams.push(filters.person_id);
  }
  if (filters.has_attachment !== undefined) {
    clauses.push(
      "EXISTS (SELECT 1 FROM attachments a WHERE a.note_id = n.id) = ?",
    );
    whereParams.push(Number(filters.has_attachment));
  }
  if (filters.untagged !== undefined) {
    clauses.push(
      "EXISTS (SELECT 1 FROM note_people np WHERE np.note_id = n.id) = ?",
    );
    whereParams.push(Number(!filters.untagged));
  }
  if (filters.cited !== undefined) {
    clauses.push(
      "(EXISTS (SELECT 1 FROM fact_notes fn WHERE fn.note_id = n.id) OR EXISTS (SELECT 1 FROM relationship_notes rn WHERE rn.note_id = n.id)) = ?",
    );
    whereParams.push(Number(filters.cited));
  }
  if (filters.created_by) {
    clauses.push("n.created_by = ?");
    whereParams.push(
      assertOneOf(filters.created_by, VALID_CREATED_BY, "created_by"),
    );
  }
  if (filters.exclude?.length) {
    clauses.push("n.id NOT IN (SELECT value FROM json_each(?))");
    whereParams.push(JSON.stringify(filters.exclude));
  }
  const source = () => `FROM notes n
     ${fts ? "LEFT JOIN (SELECT rowid AS id, bm25(notes_fts) AS rank FROM notes_fts WHERE notes_fts MATCH ?) fts ON fts.id = n.id" : ""}
     ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}`;
  const words = searchWords(filters.contains ?? "");
  if (words.length) {
    const ids = idsContaining(words, source(), [...joinParams, ...whereParams]);
    clauses.push("n.id IN (SELECT value FROM json_each(?))");
    whereParams.push(JSON.stringify(ids));
  }
  const from = source();
  const params = [...joinParams, ...whereParams];
  const sortOrder: Record<NoteSort, string> = {
    newest: "n.created_at DESC, n.id DESC",
    oldest: "n.created_at ASC, n.id ASC",
    title:
      "CASE WHEN TRIM(COALESCE(n.title, '')) = '' THEN 1 ELSE 0 END, LOWER(COALESCE(n.title, '')) ASC, n.id DESC",
  };
  const order = `${fts ? "fts.rank IS NULL, fts.rank," : ""} ${sortOrder[filters.sort ?? "newest"]}`;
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

const EXCERPT_CHARS = 200;

/** Enough to choose a note by: its opening, or the part around the search text. */
export function excerpt(body: string, query = ""): string {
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
export function summarizeNotes<T extends Note>(notes: T[], query?: string) {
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
  const createdBy = assertOneOf(
    input.created_by ?? "user",
    VALID_CREATED_BY,
    "created_by",
  );

  const db = getDb();
  return db.transaction(() => {
    if (createdBy === "agent") checkDuplicate(input, body);
    const note = db
      .query<
        Note,
        [string | null, string, string | null, NoteCategory | null, CreatedBy]
      >(
        `INSERT INTO notes (title, body, source, category, created_by, updated_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))
         RETURNING *`,
      )
      .get(
        cleanText(input.title),
        body,
        cleanText(input.source),
        noteCategory(input.category),
        createdBy,
      );

    if (!note) throw new Error("Failed to create note.");

    tagPeople(note.id, input.person_ids);
    if (input.citation && note.category !== "memory")
      cite(note.id, input.citation);
    insertAttachments(note.id, files);
    return withAttachments(note);
  })();
}

export type UpdateNoteInput = Partial<
  Pick<Note, "title" | "body" | "source" | "category">
> & { citation?: CreateNoteInput["citation"] | null };

export function updateNote(
  noteId: number,
  input: UpdateNoteInput,
  files: NewAttachment[] = [],
): InboxNote {
  return getDb().transaction(() => {
    const old = requireNote(noteId);
    const next = {
      title: input.title !== undefined ? cleanText(input.title) : old.title,
      body:
        input.body !== undefined
          ? requireText(input.body, "Note body")
          : old.body,
      source: input.source !== undefined ? cleanText(input.source) : old.source,
      category:
        input.category !== undefined
          ? noteCategory(input.category)
          : old.category,
    };

    syncNoteCitation(noteId, old.category, next.category, input.citation);
    recordNoteHistory(noteId, old, next);
    getDb()
      .query(
        `UPDATE notes SET title = ?, body = ?, source = ?, category = ?, updated_at = datetime('now') WHERE id = ?`,
      )
      .run(next.title, next.body, next.source, next.category, noteId);
    insertAttachments(noteId, files);
    return requireNote(noteId);
  })();
}

/** Lets an agent fill in missing metadata on a note without overwriting user text. */
export function extendNote(
  noteId: number,
  input: {
    title?: string | null;
    source?: string | null;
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
  const addition = cleanText(input.append);
  if (
    addition &&
    !normalizeNoteText(note.body).includes(normalizeNoteText(addition))
  )
    changes.body = `${note.body}\n\n${addition}`;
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

function normalizeNoteText(text: string | null | undefined): string {
  return foldText(text ?? "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function checkDuplicate(input: CreateNoteInput, body: string) {
  const normBody = normalizeNoteText(body);
  const normTitle = normalizeNoteText(cleanText(input.title));
  const normSource = normalizeNoteText(cleanText(input.source));
  const category = input.category ?? "source";
  const existing = getDb()
    .query<
      {
        id: number;
        title: string | null;
        body: string;
        source: string | null;
        category: NoteCategory | null;
      },
      []
    >("SELECT id, title, body, source, category FROM notes")
    .all();
  const match = existing.find((row) => {
    if (normalizeNoteText(row.body) === normBody) return true;
    return (
      normTitle.length > 0 &&
      normSource.length > 0 &&
      (row.category ?? "source") === category &&
      normalizeNoteText(row.title) === normTitle &&
      normalizeNoteText(row.source) === normSource
    );
  });
  if (match)
    throw new Error(
      `Note #${match.id} already records this. Search notes and link the existing record.`,
    );
}

function tagPeople(id: number, people?: number[]) {
  const db = getDb();
  if (people?.length) {
    const linkStmt = db.query(
      `INSERT OR IGNORE INTO note_people (note_id, person_id) VALUES (?, ?)`,
    );
    for (const personId of people) {
      if (Number.isInteger(personId) && personId > 0) {
        requirePerson(personId);
        linkStmt.run(id, personId);
      }
    }
  }
}

function syncNoteCitation(
  noteId: number,
  oldCategory: NoteCategory | null,
  nextCategory: NoteCategory | null,
  citation: UpdateNoteInput["citation"],
) {
  if (
    citation === null ||
    (nextCategory === "memory" && oldCategory !== "memory")
  ) {
    preserveCitation(noteId);
    getDb().query("DELETE FROM citations WHERE note_id=?").run(noteId);
    return;
  }
  if (citation && nextCategory !== "memory") {
    preserveCitation(noteId, citation);
    cite(noteId, citation);
  }
}

function recordNoteHistory(
  noteId: number,
  old: Note,
  next: Pick<Note, "title" | "body" | "source">,
) {
  if (
    old.title === next.title &&
    old.body === next.body &&
    old.source === next.source
  )
    return;
  getDb()
    .query(
      "INSERT INTO record_history(note_id,title,body,source,recorded) VALUES(?,?,?,?,?)",
    )
    .run(
      noteId,
      old.title,
      old.body,
      old.source,
      old.updated_at ?? old.created_at,
    );
}

const CITATION_FIELDS = [
  "title",
  "author",
  "publication",
  "locator",
  "url",
  "accessed",
  "identifier",
  "kind",
] as const;

function preserveCitation(
  noteId: number,
  incoming?: CreateNoteInput["citation"],
) {
  const { citation } = evidence("note", noteId);
  if (!citation) return;
  const existing = citation as Record<string, string | null>;
  if (
    incoming &&
    CITATION_FIELDS.every(
      (k) => (existing[k] || null) === (incoming[k] || null),
    )
  )
    return;
  getDb()
    .query(
      "INSERT INTO record_history(note_id,title,body,recorded)VALUES(?,'Previous citation',?,datetime('now'))",
    )
    .run(noteId, Object.values(existing).filter(Boolean).join("\n"));
}
