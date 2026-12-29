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
    .query(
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
