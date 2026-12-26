import { getDb } from "../db/database";
import type { CreatedBy, Gender, Person, PersonSummary } from "../shared/types";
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
  const firstName = requireText(input.first_name, "first_name");
  const createdBy = assertOneOf(
    input.created_by ?? "user",
    VALID_CREATED_BY,
    "created_by",
  );
  const birthDate = parsePartialDate(input.birth_date, "birth_date");
  const deathDate = parsePartialDate(input.death_date, "death_date");
  const gender = parseGender(input.gender);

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
        Gender | null,
        string | null,
        CreatedBy,
      ]
    >(
      `INSERT INTO people (first_name, last_name, birth_date, death_date, bio, photo_path, gender, external_id, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`,
    )
    .get(
      firstName,
      cleanText(input.last_name),
      birthDate,
      deathDate,
      cleanText(input.bio),
      cleanText(input.photo_path),
      gender,
      cleanText(input.external_id),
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
       SET first_name = ?, last_name = ?, birth_date = ?, death_date = ?, bio = ?, photo_path = ?, gender = ?
       WHERE id = ?
       RETURNING *`,
    )
    .get(firstName, lastName, birthDate, deathDate, bio, photoPath, gender, id);

  if (!updated) throw new Error(`Failed to update person #${id}.`);
  return updated;
}

/** Lets an agent add missing details without replacing existing ones. */
export function fillPersonDetails(
  id: number,
  input: Omit<UpdatePersonInput, "first_name" | "photo_path">,
): Person {
  const changes = fillBlanks<Person>(requirePerson(id), {
    last_name: cleanText(input.last_name),
    birth_date: parsePartialDate(input.birth_date, "birth_date"),
    death_date: parsePartialDate(input.death_date, "death_date"),
    bio: cleanText(input.bio),
    gender: parseGender(input.gender),
  });
  return updatePerson(id, changes);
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
    .query<{ used: number }, [string, string]>(
      `SELECT EXISTS(SELECT 1 FROM people WHERE photo_path = ?)
           OR EXISTS(SELECT 1 FROM notes WHERE file_path = ?) AS used`,
    )
    .get(filename, filename);
  return row?.used === 1;
}
