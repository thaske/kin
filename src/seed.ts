import { getDb } from "./db/database";
import { addFact } from "./domain/facts";
import { addNote } from "./domain/notes";
import { createPerson } from "./domain/people";
import { addParentChild, addPartnership } from "./domain/relationships";
import { saveResearchBrief } from "./domain/research";

export function runSeed(): void {
  const db = getDb();
  const existing = db
    .query<{ count: number }, []>(`SELECT COUNT(*) AS count FROM people`)
    .get();
  if (existing && existing.count > 0) {
    console.log(
      `Database already has ${existing.count} people. Skipping seed.`,
    );
    return;
  }

  console.log("Seeding sample 3-generation family...");

  // Generation 1 (Grandparents)
  const edmund = createPerson({
    first_name: "Edmund",
    last_name: "Marlowski",
    birth_date: "1921-03-14",
    death_date: "1998-11-02",
    bio: "Worked as a tool-and-die maker in Pittsburgh after serving in the Navy.",
  });

  const wanda = createPerson({
    first_name: "Wanda",
    last_name: "Tarnicki",
    birth_date: "1924-08-22",
    death_date: "2011-04-19",
    bio: "Born in Buffalo, NY; moved to Pittsburgh in 1946 after marrying Edmund.",
  });

  // Generation 2 (Parents + Aunt)
  const conrad = createPerson({
    first_name: "Conrad",
    last_name: "Marlowski",
    birth_date: "1949-06-10",
    bio: "High school history teacher and amateur photographer.",
  });

  const noreen = createPerson({
    first_name: "Noreen",
    last_name: "Holloway",
    birth_date: "1951-01-29",
    bio: "Pediatric nurse raised in Ohio.",
  });

  const cora = createPerson({
    first_name: "Cora",
    last_name: "Marlowski",
    birth_date: "1954-10-05",
    bio: "Family archivist who kept boxes of old letters and postcards.",
  });

  // Generation 3 (Grandchildren)
  const tessa = createPerson({
    first_name: "Tessa",
    last_name: "Marlowski",
    birth_date: "1981-04-17",
    bio: "Architect living in Chicago.",
  });

  const dexter = createPerson({
    first_name: "Dexter",
    last_name: "Marlowski",
    birth_date: "1984-09-03",
    bio: "Software engineer researching the Marlowski-Tarnicki family history.",
  });

  // Relationships
  addPartnership(edmund.id, wanda.id, "married", "1946-05-18");
  addPartnership(conrad.id, noreen.id, "married", "1976-08-14");

  addParentChild(edmund.id, conrad.id, "biological");
  addParentChild(wanda.id, conrad.id, "biological");
  addParentChild(edmund.id, cora.id, "biological");
  addParentChild(wanda.id, cora.id, "biological");

  addParentChild(conrad.id, tessa.id, "biological");
  addParentChild(noreen.id, tessa.id, "biological");
  addParentChild(conrad.id, dexter.id, "biological");
  addParentChild(noreen.id, dexter.id, "biological");

  // 3 archive notes + 1 living research brief
  const note1 = addNote({
    title: "Aunt Cora's memory about Edmund's shipyard job",
    body: "Cora thinks Grandpa Edmund worked at the Westinghouse plant in East Pittsburgh right after the war, maybe around 1947, before moving to a smaller machine shop in Braddock. She also mentioned he might have had an older brother who stayed in Erie.",
    source: "Phone call with Aunt Cora (2025-11)",
    category: "memory",
    person_ids: [edmund.id, cora.id],
  });

  const note2 = addNote({
    title: "1940 US Census — Buffalo Ward 15",
    body: "Found Wanda Tarnicki, age 15, living at 418 Fillmore Ave, Buffalo, NY with parents Casimir and Zofia Tarnicki. Occupation listed as student, completed 2 years of high school.",
    source: "1940 US Federal Census, ED 64-312",
    category: "source",
    person_ids: [wanda.id],
  });

  const note3 = addNote({
    title: "Wedding announcement clipping in attic box",
    body: "Pittsburgh Press clipping dated May 20, 1946: 'Miss Wanda Tarnicki of Buffalo wed Mr. Edmund Marlowski at St. Stanislaus Church on Saturday morning. The couple will reside in Lawrenceville.'",
    source: "Pittsburgh Press clipping (Cora's attic box)",
    category: "source",
    person_ids: [edmund.id, wanda.id],
  });

  saveResearchBrief({
    title: "Edmund Marlowski — open questions",
    body: "- Check Erie 1930/1940 census for an older brother mentioned by Aunt Cora.\n- Confirm exact years at Westinghouse Electric in East Pittsburgh.",
    person_ids: [edmund.id],
  });

  // Facts
  addFact({
    person_id: wanda.id,
    type: "residence",
    value: "418 Fillmore Ave",
    date: "1940",
    place: "Buffalo, NY",
    confidence: "verified",
    created_by: "user",
    note_ids: [note2.id],
  });

  addFact({
    person_id: edmund.id,
    type: "marriage_church",
    value: "St. Stanislaus Church",
    date: "1946-05-18",
    place: "Pittsburgh, PA",
    confidence: "verified",
    created_by: "user",
    note_ids: [note3.id],
  });

  addFact({
    person_id: conrad.id,
    type: "occupation",
    value: "High school history teacher",
    date: "1974",
    place: "Pittsburgh, PA",
    confidence: "unverified",
    created_by: "user",
  });

  addFact({
    person_id: edmund.id,
    type: "employer",
    value: "Westinghouse Electric (East Pittsburgh plant)",
    date: "1947",
    place: "East Pittsburgh, PA",
    confidence: "unverified",
    created_by: "agent",
    note_ids: [note1.id],
  });

  addFact({
    person_id: wanda.id,
    type: "residence",
    value: "Lawrenceville neighborhood",
    date: "1946",
    place: "Pittsburgh, PA",
    confidence: "likely",
    created_by: "agent",
    note_ids: [note3.id],
  });

  console.log("Seed complete: 7 people, 3 notes, 1 research brief, 5 facts.");
}
