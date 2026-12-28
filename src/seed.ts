import { getDb } from "./db/database";
import { addFact } from "./domain/facts";
import { addNote } from "./domain/notes";
import { createPerson, setSelf } from "./domain/people";
import { addParentChild, addPartnership } from "./domain/relationships";
import { saveResearchBrief } from "./domain/research";

function addParents(childId: number, parentIds: number[]): void {
  for (const parentId of parentIds) {
    addParentChild(parentId, childId, "biological");
  }
}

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

  console.log("Seeding sample family...");

  // Generation 0 (Great-grandparents)
  const ignatz = createPerson({
    first_name: "Ignatz",
    last_name: "Marlowski",
    gender: "male",
    birth_date: "1889-02-11",
    death_date: "1957-09-30",
    bio: "Coal miner who came through Ellis Island in 1909.",
  });
  const rozalia = createPerson({
    first_name: "Rozalia",
    last_name: "Dombrek",
    gender: "female",
    birth_date: "1893-07-04",
    death_date: "1971-01-18",
    bio: "Kept a boarding house on the South Side of Pittsburgh.",
  });
  const casimir = createPerson({
    first_name: "Casimir",
    last_name: "Tarnicki",
    gender: "male",
    birth_date: "1896-03-04",
    death_date: "1963-12-08",
    bio: "Grain elevator operator in Buffalo.",
  });
  const zofia = createPerson({
    first_name: "Zofia",
    last_name: "Wilczak",
    gender: "female",
    birth_date: "1899-05-15",
    death_date: "1980-06-21",
    bio: "Seamstress, and the source of the family pierogi recipe.",
  });

  // Generation 1 (Grandparents & siblings)
  const walter = createPerson({
    first_name: "Walter",
    last_name: "Marlowski",
    gender: "male",
    birth_date: "1916-08-09",
    death_date: "1989-03-27",
    bio: "Stayed in Erie and worked on the lake freighters.",
  });
  const edmund = createPerson({
    first_name: "Edmund",
    last_name: "Marlowski",
    gender: "male",
    birth_date: "1921-03-14",
    death_date: "1998-11-02",
    bio: "Worked as a tool-and-die maker in Pittsburgh after serving in the Navy.",
  });
  const wanda = createPerson({
    first_name: "Wanda",
    last_name: "Tarnicki",
    gender: "female",
    birth_date: "1924-08-22",
    death_date: "2011-04-19",
    bio: "Born in Buffalo, NY; moved to Pittsburgh in 1946 after marrying Edmund.",
  });
  const irene = createPerson({
    first_name: "Irene",
    last_name: "Tarnicki",
    gender: "female",
    birth_date: "1927-11-30",
    death_date: "2015-02-14",
    bio: "Taught piano in Buffalo for forty years.",
  });
  const russell = createPerson({
    first_name: "Russell",
    last_name: "Holloway",
    gender: "male",
    birth_date: "1922-04-19",
    death_date: "1994-08-05",
    bio: "Ran a hardware store in Dayton.",
  });
  const mabel = createPerson({
    first_name: "Mabel",
    last_name: "Pruett",
    gender: "female",
    birth_date: "1925-09-12",
    death_date: "2009-10-28",
    bio: "Librarian and champion quilter.",
  });

  // Generation 2 (Parents, aunts, uncles)
  const conrad = createPerson({
    first_name: "Conrad",
    last_name: "Marlowski",
    gender: "male",
    birth_date: "1949-06-10",
    bio: "High school history teacher and amateur photographer.",
  });
  const noreen = createPerson({
    first_name: "Noreen",
    last_name: "Holloway",
    gender: "female",
    birth_date: "1951-01-29",
    bio: "Pediatric nurse raised in Ohio.",
  });
  const glenn = createPerson({
    first_name: "Glenn",
    last_name: "Holloway",
    gender: "male",
    birth_date: "1954-12-02",
    bio: "Took over the family hardware store.",
  });
  const cora = createPerson({
    first_name: "Cora",
    last_name: "Marlowski",
    gender: "female",
    birth_date: "1954-10-05",
    bio: "Family archivist who kept boxes of old letters and postcards.",
  });
  const owen = createPerson({
    first_name: "Owen",
    last_name: "Fairley",
    gender: "male",
    birth_date: "1952-02-20",
    bio: "Printmaker.",
  });

  // Generation 3 (Grandchildren & partners)
  const tessa = createPerson({
    first_name: "Tessa",
    last_name: "Marlowski",
    gender: "female",
    birth_date: "1981-04-17",
    bio: "Architect living in Chicago.",
  });
  const idris = createPerson({
    first_name: "Idris",
    last_name: "Calloway",
    gender: "male",
    birth_date: "1979-11-23",
    bio: "Chef.",
  });
  const dexter = createPerson({
    first_name: "Dexter",
    last_name: "Marlowski",
    gender: "male",
    birth_date: "1984-09-03",
    bio: "Software engineer researching the Marlowski-Tarnicki family history.",
  });
  const priya = createPerson({
    first_name: "Priya",
    last_name: "Sandoval",
    gender: "female",
    birth_date: "1986-06-14",
    bio: "Landscape architect.",
  });
  const nell = createPerson({
    first_name: "Nell",
    last_name: "Fairley",
    gender: "female",
    birth_date: "1983-07-08",
    bio: "Marine biologist in Seattle.",
  });

  // Generation 4 (Great-grandchildren)
  const juno = createPerson({
    first_name: "Juno",
    last_name: "Calloway",
    gender: "female",
    birth_date: "2012-03-06",
  });
  const theo = createPerson({
    first_name: "Theo",
    last_name: "Calloway",
    gender: "male",
    birth_date: "2015-10-17",
  });
  const milo = createPerson({
    first_name: "Milo",
    last_name: "Marlowski",
    gender: "male",
    birth_date: "2017-08-25",
  });

  // Partnerships
  addPartnership(ignatz.id, rozalia.id, "married", "1914-10-24");
  addPartnership(casimir.id, zofia.id, "married", "1920-06-12");
  addPartnership(edmund.id, wanda.id, "married", "1946-05-18");
  addPartnership(russell.id, mabel.id, "married", "1947-09-06");
  addPartnership(conrad.id, noreen.id, "married", "1976-08-14");
  addPartnership(cora.id, owen.id, "married", "1979-05-26");
  addPartnership(tessa.id, idris.id, "married", "2009-09-19");
  addPartnership(dexter.id, priya.id, "married", "2014-06-07");

  // Parent-child links
  addParents(walter.id, [ignatz.id, rozalia.id]);
  addParents(edmund.id, [ignatz.id, rozalia.id]);
  addParents(wanda.id, [casimir.id, zofia.id]);
  addParents(irene.id, [casimir.id, zofia.id]);
  addParents(conrad.id, [edmund.id, wanda.id]);
  addParents(cora.id, [edmund.id, wanda.id]);
  addParents(noreen.id, [russell.id, mabel.id]);
  addParents(glenn.id, [russell.id, mabel.id]);
  addParents(tessa.id, [conrad.id, noreen.id]);
  addParents(dexter.id, [conrad.id, noreen.id]);
  addParents(nell.id, [cora.id, owen.id]);
  addParents(juno.id, [tessa.id, idris.id]);
  addParents(theo.id, [tessa.id, idris.id]);
  addParents(milo.id, [dexter.id, priya.id]);

  setSelf(dexter.id);

  // Archive notes
  const coraMemory = addNote({
    title: "Aunt Cora's memory about Edmund's shipyard job",
    body: "Cora thinks Grandpa Edmund worked at the Westinghouse plant in East Pittsburgh right after the war, maybe around 1947, before moving to a smaller machine shop in Braddock. She also mentioned he might have had an older brother who stayed in Erie.",
    source: "Phone call with Aunt Cora (2025-11)",
    category: "memory",
    person_ids: [edmund.id, cora.id],
  });
  const census1940 = addNote({
    title: "1940 US Census — Buffalo Ward 15",
    body: "Found Wanda Tarnicki, age 15, living at 418 Fillmore Ave, Buffalo, NY with parents Casimir and Zofia Tarnicki. Occupation listed as student, completed 2 years of high school.",
    source: "1940 US Federal Census, ED 64-312",
    category: "source",
    person_ids: [wanda.id],
  });
  const weddingClipping = addNote({
    title: "Wedding announcement clipping in attic box",
    body: "Pittsburgh Press clipping dated May 20, 1946: 'Miss Wanda Tarnicki of Buffalo wed Mr. Edmund Marlowski at St. Stanislaus Church on Saturday morning. The couple will reside in Lawrenceville.'",
    source: "Pittsburgh Press clipping (Cora's attic box)",
    category: "source",
    person_ids: [edmund.id, wanda.id],
  });
  const shipManifest = addNote({
    title: "Passenger manifest, SS Ravenna",
    body: "Line 14: Ignatz Marlowski, 20, laborer. Last residence Tarnow. Destination Pittsburgh, joining a cousin on Carson Street. Carrying 12 dollars.",
    source: "Ellis Island arrival records, 1909",
    category: "source",
    person_ids: [ignatz.id],
  });
  const navyPapers = addNote({
    title: "Navy discharge papers",
    body: "Machinist's Mate Second Class Edmund Marlowski, honorably discharged at Bainbridge, Maryland. Served aboard a destroyer tender in the Pacific from 1942 to 1945.",
    source: "Family papers, blue folder",
    category: "source",
    person_ids: [edmund.id],
  });
  const cityDirectory = addNote({
    title: "1950 city directory listing",
    body: "Marlowski, Edmund (Wanda), toolmaker, home 212 Fisk Street. Two doors from the church where they married.",
    source: "Pittsburgh City Directory, 1950",
    category: "source",
    person_ids: [edmund.id, wanda.id],
  });
  const obituary = addNote({
    title: "Obituary for Edmund Marlowski",
    body: "Retired tool-and-die maker, beloved husband of Wanda, father of Conrad and Cora. He never missed a Sunday at the bocce court.",
    source: "Pittsburgh Post-Gazette, November 1998",
    category: "source",
    person_ids: [edmund.id],
  });

  // Living research briefs
  saveResearchBrief({
    title: "Edmund Marlowski — open questions",
    body: "- Check Erie 1930/1940 census for an older brother mentioned by Aunt Cora.\n- Confirm exact years at Westinghouse Electric in East Pittsburgh.",
    person_ids: [edmund.id],
  });
  saveResearchBrief({
    title: "Was there a brother in Erie?",
    body: "Walter may be the older brother Cora remembers. Look for him in Erie in the 1940 census, and check lake freighter crew lists.",
    person_ids: [walter.id, edmund.id],
  });
  saveResearchBrief({
    title: "The recipe box has a second handwriting",
    body: "Half of the cards are in Zofia's hand. The rest might be her sister's. Ask Irene's students whether they remember a visitor from Chicago.",
    person_ids: [zofia.id, irene.id],
  });

  // Facts
  addFact({
    person_id: ignatz.id,
    type: "immigration",
    value: "Arrived aboard the SS Ravenna",
    date: "1909-05-03",
    place: "Ellis Island, NY",
    confidence: "verified",
    created_by: "user",
    note_ids: [shipManifest.id],
  });
  addFact({
    person_id: wanda.id,
    type: "residence",
    value: "418 Fillmore Ave",
    date: "1940",
    place: "Buffalo, NY",
    confidence: "verified",
    created_by: "user",
    note_ids: [census1940.id],
  });
  addFact({
    person_id: edmund.id,
    type: "military_service",
    value: "Machinist's Mate, US Navy",
    date: "1942",
    place: "Bainbridge, MD",
    confidence: "verified",
    created_by: "user",
    note_ids: [navyPapers.id],
  });
  addFact({
    person_id: edmund.id,
    type: "marriage_church",
    value: "St. Stanislaus Church",
    date: "1946-05-18",
    place: "Pittsburgh, PA",
    confidence: "verified",
    created_by: "user",
    note_ids: [weddingClipping.id],
  });
  addFact({
    person_id: wanda.id,
    type: "residence",
    value: "Lawrenceville neighborhood",
    date: "1946",
    place: "Pittsburgh, PA",
    confidence: "likely",
    created_by: "agent",
    note_ids: [weddingClipping.id],
  });
  addFact({
    person_id: edmund.id,
    type: "employer",
    value: "Westinghouse Electric (East Pittsburgh plant)",
    date: "1947",
    place: "East Pittsburgh, PA",
    confidence: "unverified",
    created_by: "agent",
    note_ids: [coraMemory.id],
  });
  addFact({
    person_id: edmund.id,
    type: "residence",
    value: "212 Fisk Street",
    date: "1950",
    place: "Pittsburgh, PA",
    confidence: "verified",
    created_by: "user",
    note_ids: [cityDirectory.id],
  });
  addFact({
    person_id: edmund.id,
    type: "occupation",
    value: "Tool-and-die maker",
    date: "1952",
    place: "Braddock, PA",
    confidence: "verified",
    created_by: "user",
    note_ids: [obituary.id],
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
    type: "retirement",
    value: "Retired after 34 years in the shop",
    date: "1986",
    place: "Pittsburgh, PA",
    confidence: "likely",
    created_by: "user",
    note_ids: [obituary.id],
  });
  addFact({
    person_id: zofia.id,
    type: "occupation",
    value: "Seamstress",
    date: "1925",
    place: "Buffalo, NY",
    confidence: "likely",
    created_by: "user",
  });
  addFact({
    person_id: walter.id,
    type: "residence",
    value: "Boarding house on State Street",
    date: "1940",
    place: "Erie, PA",
    confidence: "unverified",
    created_by: "agent",
  });

  console.log(
    "Seed complete: 23 people, 7 notes, 3 research briefs, 12 facts.",
  );
}
