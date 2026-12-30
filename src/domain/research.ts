import { getDb } from "../db/database";
import { normalizeText, searchWords } from "../shared/foldText";
import type {
  CreatedBy,
  Page,
  ResearchBrief,
  ResearchSort,
} from "../shared/types";
import { recordHistory } from "./evidence";
import { excerpt } from "./notes";
import { requirePerson } from "./people";
import { idsContaining, toFtsPrefixQuery } from "./search";
import { requireText } from "./validation";

const TAGGED_PEOPLE_SQL = `(
  SELECT GROUP_CONCAT(TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')), ', ')
  FROM research_brief_people rbp
  JOIN people p ON p.id = rbp.person_id
  WHERE rbp.brief_id = rb.id
) AS tagged_people,
(
  SELECT GROUP_CONCAT(rbp.person_id, ',')
  FROM research_brief_people rbp
  WHERE rbp.brief_id = rb.id
) AS tagged_person_ids`;

const BRIEF_TEXT_SQL = `
  rb.title || ' ' || rb.body || ' ' || COALESCE((SELECT group_concat(COALESCE(h.title,'') || ' ' || h.body,' ') FROM record_history h WHERE h.brief_id=rb.id),'') || ' ' ||
  COALESCE((
    SELECT GROUP_CONCAT(TRIM(p.first_name || ' ' || COALESCE(p.last_name, '')), ', ')
    FROM research_brief_people rbp JOIN people p ON p.id = rbp.person_id
    WHERE rbp.brief_id = rb.id
  ), '')`;

export interface ResearchBriefFilters {
  status?: "active" | "history";
  person_id?: number;
  untagged?: boolean;
  sort?: ResearchSort;
  q?: string;
  contains?: string;
}

export function pageResearchBriefs(
  filters: ResearchBriefFilters,
  { limit, offset }: { limit: number; offset: number },
): Page<ResearchBrief> {
  const db = getDb();
  const fts = toFtsPrefixQuery(filters.q ?? "");
  const joinParams: (string | number)[] = [];
  const clauses: string[] = [];
  const whereParams: (string | number)[] = [];

  if (filters.status) {
    clauses.push("rb.status=?");
    whereParams.push(filters.status);
  }
  if (fts) {
    joinParams.push(fts);
    clauses.push(
      `(fts.id IS NOT NULL OR EXISTS (
        SELECT 1 FROM record_history h
        JOIN record_history_fts ON record_history_fts.rowid = h.id
        WHERE h.brief_id = rb.id AND record_history_fts MATCH ?
      ))`,
    );
    whereParams.push(fts);
  }
  if (filters.person_id !== undefined) {
    clauses.push(
      "EXISTS (SELECT 1 FROM research_brief_people rbp WHERE rbp.brief_id = rb.id AND rbp.person_id = ?)",
    );
    whereParams.push(filters.person_id);
  }
  if (filters.untagged !== undefined) {
    clauses.push(
      "EXISTS (SELECT 1 FROM research_brief_people rbp WHERE rbp.brief_id = rb.id) = ?",
    );
    whereParams.push(Number(!filters.untagged));
  }

  const source = () => `FROM research_briefs rb
     ${fts ? "LEFT JOIN (SELECT rowid AS id, bm25(research_briefs_fts) AS rank FROM research_briefs_fts WHERE research_briefs_fts MATCH ?) fts ON fts.id = rb.id" : ""}
     ${clauses.length ? `WHERE ${clauses.join(" AND ")}` : ""}`;

  const words = searchWords(filters.contains ?? "");
  if (words.length) {
    const ids = idsContaining(
      words,
      `SELECT rb.id, ${BRIEF_TEXT_SQL} AS text ${source()}`,
      [...joinParams, ...whereParams],
    );
    clauses.push("rb.id IN (SELECT value FROM json_each(?))");
    whereParams.push(JSON.stringify(ids));
  }

  const from = source();
  const params = [...joinParams, ...whereParams];
  const sortOrder: Record<ResearchSort, string> = {
    newest: "rb.updated_at DESC, rb.id DESC",
    oldest: "rb.updated_at ASC, rb.id ASC",
    title: "LOWER(rb.title) ASC, rb.id DESC",
  };
  const order = `${fts ? "fts.rank IS NULL, fts.rank," : ""} ${sortOrder[filters.sort ?? "newest"]}`;

  const items = db
    .query<ResearchBrief, (string | number)[]>(
      `SELECT rb.*, ${TAGGED_PEOPLE_SQL} ${from} ORDER BY ${order} LIMIT ? OFFSET ?`,
    )
    .all(...params, limit, offset);
  const count = db
    .query<{ total: number }, (string | number)[]>(
      `SELECT COUNT(*) AS total ${from}`,
    )
    .get(...params);
  return { items, total: count?.total ?? 0 };
}

export function summarizeResearchBriefs(
  briefs: ResearchBrief[],
  query?: string,
) {
  return briefs.map(({ body, ...brief }) => ({
    ...brief,
    excerpt: excerpt(body, query),
  }));
}

export function listResearchBriefsForPerson(personId: number): ResearchBrief[] {
  return getDb()
    .query<ResearchBrief, [number]>(
      `SELECT rb.*, ${TAGGED_PEOPLE_SQL}
       FROM research_brief_people rbp
       JOIN research_briefs rb ON rb.id = rbp.brief_id
       WHERE rbp.person_id = ? AND rb.status='active'
       ORDER BY rb.updated_at DESC, rb.id DESC`,
    )
    .all(personId);
}

export function getResearchBriefById(id: number): ResearchBrief | null {
  return (
    getDb()
      .query<ResearchBrief, [number]>(
        `SELECT rb.*, ${TAGGED_PEOPLE_SQL} FROM research_briefs rb WHERE rb.id = ?`,
      )
      .get(id) ?? null
  );
}

export function requireResearchBrief(id: number): ResearchBrief {
  const brief = getResearchBriefById(id);
  if (!brief) throw new Error(`Research brief #${id} not found.`);
  return brief;
}

export interface SaveResearchBriefInput {
  brief_id?: number;
  status?: "active" | "history";
  title: string;
  body: string;
  person_ids?: number[];
}

function updateExistingBrief(
  briefId: number,
  title: string,
  body: string,
  savedBy: CreatedBy,
): ResearchBrief {
  const previous = requireResearchBrief(briefId);
  const textChanged = previous.title !== title || previous.body !== body;
  if (textChanged) {
    recordHistory("brief", previous.id, {
      title: previous.title,
      body: previous.body,
      recorded: previous.updated_at,
      updated_by: previous.updated_by,
    });
  }
  const updatedBy = textChanged ? savedBy : (previous.updated_by ?? null);
  getDb()
    .query(
      `UPDATE research_briefs SET title = ?, body = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`,
    )
    .run(title, body, updatedBy, briefId);
  return previous;
}

/** Creates a new research brief or replaces an existing one in place. */
export function saveResearchBrief(
  input: SaveResearchBriefInput,
  savedBy: CreatedBy = "user",
): ResearchBrief {
  const title = requireText(input.title, "Research brief title");
  const body = requireText(input.body, "Research brief body");
  const db = getDb();

  return db.transaction(() => {
    let briefId: number;
    let before: ResearchBrief | null = null;
    if (input.brief_id !== undefined) {
      before = updateExistingBrief(input.brief_id, title, body, savedBy);
      briefId = input.brief_id;
    } else {
      const found = matchingBrief(title, body, input.person_ids);
      if (found) return found;
      const inserted = db
        .query<{ id: number }, [string, string, CreatedBy]>(
          `INSERT INTO research_briefs (title, body, updated_by) VALUES (?, ?, ?) RETURNING id`,
        )
        .get(title, body, savedBy);
      if (!inserted) throw new Error("Failed to create research brief.");
      briefId = inserted.id;
    }

    if (input.status)
      db.query("UPDATE research_briefs SET status=? WHERE id=?").run(
        input.status,
        briefId,
      );
    tagPeople(briefId, input.person_ids);
    const saved = requireResearchBrief(briefId);
    if (savedBy === "agent") limitActiveBriefs(saved, before);
    return saved;
  })();
}

const MAX_ACTIVE_BRIEFS = 8;

const taggedIds = (brief: ResearchBrief | null) =>
  brief?.tagged_person_ids?.split(",").map(Number) ?? [];

/**
 * Keeps agents to a few distinct open briefs per person. Only what this save
 * opened or renamed is checked, so a crowded person can still be tidied up.
 */
function limitActiveBriefs(saved: ResearchBrief, before: ResearchBrief | null) {
  if (saved.status !== "active") return;
  const wasActive = before?.status === "active";
  const title = normalizeText(saved.title);
  const newTitle = !wasActive || normalizeText(before?.title) !== title;
  const rejectSameTitle = (others: ResearchBrief[]) => {
    const match = others.find(
      (brief) => brief.id !== saved.id && normalizeText(brief.title) === title,
    );
    if (match)
      throw new Error(
        `Research brief #${match.id} already covers "${match.title}". Update it with brief_id ${match.id}.`,
      );
  };

  const people = taggedIds(saved);
  if (!people.length && newTitle)
    rejectSameTitle(
      pageResearchBriefs(
        { status: "active", untagged: true },
        { limit: -1, offset: 0 },
      ).items,
    );
  const known = wasActive ? taggedIds(before) : [];
  for (const personId of people) {
    const added = !known.includes(personId);
    const briefs = listResearchBriefsForPerson(personId);
    if (added || newTitle) rejectSameTitle(briefs);
    if (added && briefs.length > MAX_ACTIVE_BRIEFS)
      throw new Error(
        `Person #${personId} already has ${briefs.length - 1} active research briefs (limit ${MAX_ACTIVE_BRIEFS}). Condense them, or mark resolved ones as history.`,
      );
  }
}

export function deleteResearchBrief(id: number): void {
  getDb().query(`DELETE FROM research_briefs WHERE id = ?`).run(id);
}

function matchingBrief(title: string, body: string, personIds?: number[]) {
  const db = getDb();
  const duplicate = db
    .query<{ id: number }, [string, string]>(
      "SELECT id FROM research_briefs WHERE title=? AND body=?",
    )
    .get(title, body);
  if (duplicate && personIds === undefined)
    return requireResearchBrief(duplicate.id);
  if (
    duplicate &&
    personIds?.toSorted((a, b) => a - b).join(",") ===
      (requireResearchBrief(duplicate.id).tagged_person_ids ?? "")
  )
    return requireResearchBrief(duplicate.id);
  return null;
}

function tagPeople(briefId: number, people?: number[]) {
  const db = getDb();
  if (people !== undefined) {
    db.query(`DELETE FROM research_brief_people WHERE brief_id = ?`).run(
      briefId,
    );
    const linkStmt = db.query(
      `INSERT OR IGNORE INTO research_brief_people (brief_id, person_id) VALUES (?, ?)`,
    );
    for (const personId of people) {
      if (Number.isInteger(personId) && personId > 0) {
        requirePerson(personId);
        linkStmt.run(briefId, personId);
      }
    }
  }
}
