import { getDb } from "../db/database";

interface Citation {
  title: string;
  author?: string | null;
  publication?: string | null;
  locator?: string | null;
  url?: string | null;
  identifier?: string | null;
  accessed?: string | null;
  kind?: string | null;
}

interface Revision {
  id: number;
  title: string | null;
  body: string;
  source: string | null;
  recorded: string | null;
}

export function cite(noteId: number, citation: Citation) {
  const db = getDb();
  const fields = [
    citation.title,
    citation.author ?? "",
    citation.publication ?? "",
  ];
  db.query(
    "INSERT OR IGNORE INTO sources(title,author,publication) VALUES (?,?,?)",
  ).run(...fields);
  db.query(`INSERT INTO citations(note_id,source_id,locator,url,identifier,accessed,kind)
 SELECT ?,id,?,?,?,?,? FROM sources WHERE title=? AND author=? AND publication=?
 ON CONFLICT(note_id) DO UPDATE SET source_id=excluded.source_id,locator=excluded.locator,url=excluded.url,identifier=excluded.identifier,accessed=excluded.accessed,kind=excluded.kind`).run(
    noteId,
    citation.locator ?? null,
    citation.url ?? null,
    citation.identifier ?? null,
    citation.accessed ?? null,
    citation.kind ?? null,
    ...fields,
  );
}

const MAX_REVISIONS = 5;

/** Keeps the text a note or brief had before a change, for its last few changes. */
export function recordHistory(
  kind: "note" | "brief",
  id: number,
  old: {
    title: string | null;
    body: string;
    source?: string | null;
    recorded?: string | null;
  },
) {
  const db = getDb();
  db.query(
    `INSERT INTO record_history(${kind}_id,title,body,source,recorded) VALUES(?,?,?,?,COALESCE(?,datetime('now')))`,
  ).run(id, old.title, old.body, old.source ?? null, old.recorded ?? null);
  db.query(
    `DELETE FROM record_history WHERE ${kind}_id=?1 AND id NOT IN
     (SELECT id FROM record_history WHERE ${kind}_id=?1 ORDER BY id DESC LIMIT ?2)`,
  ).run(id, MAX_REVISIONS);
}

export function evidence(kind: "note" | "brief", id: number) {
  const db = getDb();
  const citation =
    kind === "note"
      ? db
          .query(
            `SELECT title,author,publication,locator,url,accessed,identifier,kind FROM citations JOIN sources ON source_id=sources.id WHERE note_id=?`,
          )
          .get(id)
      : null;
  const history = db
    .query<Revision, [number]>(
      `SELECT id,title,body,source,recorded FROM record_history WHERE ${kind}_id=? ORDER BY recorded DESC,id DESC`,
    )
    .all(id);
  const files =
    kind === "brief"
      ? db
          .query(
            "SELECT id,file_path,original_name FROM attachments WHERE brief_id=? ORDER BY original_name",
          )
          .all(id)
      : [];
  return { citation, history, files };
}
