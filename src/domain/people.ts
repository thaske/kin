import { getDb } from "../db/database";
import { allocateSlug } from "../db/personSlugs";
import { dateSortKey } from "../shared/dates";
import { normalizeText } from "../shared/foldText";
import { ALIAS_TYPES, rankPeople } from "../shared/peopleSearch";
import type {
  CreatedBy,
  Gender,
  Page,
  PeopleFilter,
  PeopleSort,
  Person,
  PersonSummary,
} from "../shared/types";
import {
  assertOneOf,
  cleanText,
  fillBlanks,
  parseGender,
  parsePartialDate,
  requireText,
  VALID_CREATED_BY,
} from "./validation";

export interface CreatePersonInput {
  first_name: string;
  last_name?: string | null;
  birth_date?: string | null;
  death_date?: string | null;
  bio?: string | null;
  photo_path?: string | null;
  gender?: string | null;
  external_id?: string | null;
  created_by?: CreatedBy;
}

export interface UpdatePersonInput {
  first_name?: string;
  last_name?: string | null;
  birth_date?: string | null;
  death_date?: string | null;
  bio?: string | null;
  photo_path?: string | null;
  gender?: string | null;
}

export function listPeople(search?: string): PersonSummary[] {
  const db = getDb();
  const aliases = db
    .query<{ person_id: number; value: string }, string[]>(
      `SELECT DISTINCT person_id, value FROM facts
       WHERE lower(type) IN (?, ?)
       ORDER BY person_id, value`,
    )
    .all(...ALIAS_TYPES);
  const byPerson = Map.groupBy(aliases, (alias) => alias.person_id);
  const people = db
    .query<Omit<PersonSummary, "aliases">, []>(
      `SELECT * FROM v_person_profile ORDER BY COALESCE(last_name, ''), first_name, id`,
    )
    .all()
    .map((person) => ({
      ...person,
      aliases: byPerson.get(person.id)?.map((alias) => alias.value) ?? [],
    }));
  const query = cleanText(search);
  return query ? rankPeople(people, query) : people;
}

const { compare } = new Intl.Collator();
const nameOf = (p: PersonSummary) => `${p.first_name} ${p.last_name ?? ""}`;

/** Ties keep the order of `listPeople`, so pages never overlap. */
const PEOPLE_ORDER: Record<
  PeopleSort,
  (a: PersonSummary, b: PersonSummary) => number
> = {
  name: (a, b) => compare(nameOf(a).trim(), nameOf(b).trim()),
  surname: (a, b) => {
    const aLast = a.last_name?.trim() ?? "";
    const bLast = b.last_name?.trim() ?? "";
    if (!aLast && bLast) return 1;
    if (aLast && !bLast) return -1;
    const byLast = compare(aLast, bLast);
    return byLast || compare(a.first_name, b.first_name);
  },
  birth: (a, b) =>
    compare(dateSortKey(a.birth_date), dateSortKey(b.birth_date)),
  documented: (a, b) =>
    b.fact_count + b.note_count - (a.fact_count + a.note_count) ||
    b.note_count - a.note_count ||
    compare(nameOf(a).trim(), nameOf(b).trim()),
  recent: (a, b) => {
    const aTime = a.created_at ?? "";
    const bTime = b.created_at ?? "";
    if (aTime !== bTime) return bTime.localeCompare(aTime);
    return b.id - a.id;
  },
};

const PEOPLE_FILTER: Record<PeopleFilter, (person: PersonSummary) => boolean> =
  {
    agent: (person) => person.created_by === "agent",
    missing_dates: (person) => !person.birth_date,
    sparse: (person) => person.fact_count === 0 && person.note_count === 0,
  };

/** `everyone` counts the people there are before searching. */
export function pagePeople({
  q,
  sort,
  filter,
  ids,
  exclude = [],
  limit,
  offset,
}: {
  q?: string;
  sort?: PeopleSort;
  filter?: PeopleFilter;
  /** Only these people, and all of them: `limit` and `offset` don't apply. */
  ids?: number[];
  exclude?: number[];
  limit: number;
  offset: number;
}): Page<PersonSummary> & { everyone: number } {
  const all = listPeople();
  const query = cleanText(q);
  const matchesFilter = filter ? PEOPLE_FILTER[filter] : null;
  const found = all.filter(
    (person) =>
      (!ids || ids.includes(person.id)) &&
      !exclude.includes(person.id) &&
      (!matchesFilter || matchesFilter(person)),
  );
  if (sort) found.sort(PEOPLE_ORDER[sort]);
  // The closest matches come first; `sort` then only settles ties.
  const ordered = query ? rankPeople(found, query) : found;
  return {
    items: ids ? ordered : ordered.slice(offset, offset + limit),
    total: ordered.length,
    everyone: all.length,
  };
}

export function personIdForSlug(slug: string): number | undefined {
  return getDb()
    .query<{ id: number }, [string]>("SELECT id FROM people WHERE slug = ?1")
    .get(slug.normalize("NFC"))?.id;
}

export function getPersonById(id: number): Person | null {
  return (
    getDb()
      .query<Person, [number]>(`SELECT * FROM people WHERE id = ?`)
      .get(id) ?? null
  );
}

export function getPersonByExternalId(externalId: string): Person | null {
  const cleaned = cleanText(externalId);
  if (!cleaned) return null;
  return (
    getDb()
      .query<Person, [string]>(`SELECT * FROM people WHERE external_id = ?`)
      .get(cleaned) ?? null
  );
}

export function requirePerson(id: number, label = "Person"): Person {
  const person = getPersonById(id);
  if (!person) throw new Error(`${label} #${id} not found.`);
  return person;
}

export function createPerson(input: CreatePersonInput): Person {
  const firstName = requireText(input.first_name, "First name");
  const createdBy = assertOneOf(
    input.created_by ?? "user",
    VALID_CREATED_BY,
    "created_by",
  );
  const birthDate = parsePartialDate(input.birth_date, "birth_date");
  const deathDate = parsePartialDate(input.death_date, "death_date");
  const gender = parseGender(input.gender);

  const db = getDb();
  const lastName = cleanText(input.last_name);
  return db
    .transaction(() => {
      if (createdBy === "agent")
        rejectDuplicatePerson(firstName, lastName, birthDate);
      const slug = allocateSlug(db, {
        first_name: firstName,
        last_name: lastName,
        birth_date: birthDate,
      });
      const created = db
        .query<
          Person,
          [
            string,
            string | null,
            string | null,
            string | null,
            string | null,
            string | null,
            Gender | null,
            string | null,
            CreatedBy,
            string,
          ]
        >(
          `INSERT INTO people (first_name, last_name, birth_date, death_date, bio, photo_path, gender, external_id, created_by, slug, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
       RETURNING *`,
        )
        .get(
          firstName,
          lastName,
          birthDate,
          deathDate,
          cleanText(input.bio),
          cleanText(input.photo_path),
          gender,
          cleanText(input.external_id),
          createdBy,
          slug,
        );

      if (!created) throw new Error("Failed to create person.");
      return created;
    })
    .immediate();
}

/** Same name and birth year. Without a year, only a full name is enough to tell. */
function rejectDuplicatePerson(
  firstName: string,
  lastName: string | null,
  birthDate: string | null,
) {
  if (!birthDate && !lastName) return;
  const key = (first: string, last: string | null, birth: string | null) =>
    [
      normalizeText(first),
      normalizeText(last),
      dateSortKey(birth).slice(0, 4),
    ].join("\0");
  const wanted = key(firstName, lastName, birthDate);
  const match = getDb()
    .query<Person, []>("SELECT * FROM people")
    .all()
    .find((p) => key(p.first_name, p.last_name, p.birth_date) === wanted);
  if (match)
    throw new Error(
      `Person #${match.id} already has this name and birth year. Use that person, or ask the user to add a namesake.`,
    );
}

export function updatePerson(id: number, input: UpdatePersonInput): Person {
  const existing = requirePerson(id);

  const firstName =
    input.first_name !== undefined
      ? requireText(input.first_name, "First name")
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
  const gender =
    input.gender !== undefined ? parseGender(input.gender) : existing.gender;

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
        Gender | null,
        number,
      ]
    >(
      `UPDATE people
       SET first_name = ?, last_name = ?, birth_date = ?, death_date = ?, bio = ?, photo_path = ?, gender = ?, updated_at = datetime('now')
       WHERE id = ?
       RETURNING *`,
    )
    .get(firstName, lastName, birthDate, deathDate, bio, photoPath, gender, id);

  if (!updated) throw new Error(`Failed to update person #${id}.`);
  return updated;
}

type AgentDetails = Omit<UpdatePersonInput, "photo_path">;
type ExpectedDetails = Omit<AgentDetails, "birth_date" | "death_date">;

/** Called inside the MCP write transaction. Dates still go through review. */
export function editPersonDetails(
  id: number,
  input: AgentDetails,
  expected: ExpectedDetails = {},
): Person {
  const existing = requirePerson(id);
  const proposed = {
    first_name:
      input.first_name === undefined
        ? undefined
        : requireText(input.first_name, "First name"),
    last_name: cleanText(input.last_name),
    birth_date: parsePartialDate(input.birth_date, "birth_date"),
    death_date: parsePartialDate(input.death_date, "death_date"),
    bio: cleanText(input.bio),
    gender: parseGender(input.gender),
  };
  const corrections: AgentDetails = {};
  for (const key of Object.keys(expected) as (keyof ExpectedDetails)[]) {
    const value = proposed[key];
    if (value == null)
      throw new Error(`Supply a nonempty replacement for ${key}.`);
    if (existing[key] !== expected[key]) {
      throw new Error(
        `Stale ${key} for person #${id}. Read the profile again.`,
      );
    }
    corrections[key] = value;
    delete proposed[key];
  }
  return updatePerson(id, {
    ...fillBlanks<Person>(existing, proposed),
    ...corrections,
  });
}

export function deletePerson(id: number): void {
  getDb().query(`DELETE FROM people WHERE id = ?`).run(id);
}

/** The person using Kin, or null until they pick themselves. */
export function getSelfId(): number | null {
  const row = getDb()
    .query<{ person_id: number }, []>(`SELECT person_id FROM self`)
    .get();
  return row?.person_id ?? null;
}

export function setSelf(personId: number | null): void {
  if (personId === null) {
    getDb().query(`DELETE FROM self`).run();
    return;
  }
  if (!getPersonById(personId)) {
    throw new Error(`Person #${personId} does not exist.`);
  }
  getDb()
    .query(`INSERT OR REPLACE INTO self (id, person_id) VALUES (1, ?)`)
    .run(personId);
}

/** Whether any person photo or note attachment still points at this upload. */
export function isUploadInUse(filename: string): boolean {
  const row = getDb()
    .query<{ used: number }, [string]>(
      `SELECT EXISTS(SELECT 1 FROM people WHERE photo_path = ?1)
           OR EXISTS(SELECT 1 FROM attachments WHERE file_path = ?1) AS used`,
    )
    .get(filename);
  return row?.used === 1;
}
