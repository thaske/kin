/** The made-up family in the screenshots, added on top of `kin seed`. */

type Gender = "male" | "female";

/** Everyone so far, by the short name the calls below use for them. */
const ids = new Map<string, number>();
let api = "";

async function send<T>(method: string, path: string, body?: unknown) {
  const response = await fetch(api + path, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `${method} ${path}: ${response.status} ${await response.text()}`,
    );
  }
  return (await response.json()) as T;
}

export function idOf(name: string): number {
  const id = ids.get(name);
  if (id === undefined) throw new Error(`Nobody in the demo is called ${name}`);
  return id;
}

async function addPerson(
  key: string,
  first_name: string,
  last_name: string,
  gender: Gender,
  birth_date: string | null,
  death_date: string | null,
  bio: string | null,
  parents: string[] = [],
) {
  const { id } = await send<{ id: number }>("POST", "/people", {
    first_name,
    last_name,
    gender,
    birth_date,
    death_date,
    bio,
  });
  ids.set(key, id);
  await addParents(key, ...parents);
}

async function addParents(child: string, ...parents: string[]) {
  for (const parent of parents) {
    await send("POST", `/people/${idOf(child)}/parents`, {
      parent_id: idOf(parent),
    });
  }
}

const marry = (a: string, b: string, start_date: string) =>
  send("POST", `/people/${idOf(a)}/partners`, {
    partner_id: idOf(b),
    type: "married",
    start_date,
  });

async function addNote(
  title: string,
  body: string,
  source: string,
  kind: string,
  status: string,
  people: string[],
) {
  const { id } = await send<{ id: number }>("POST", "/notes", {
    title,
    body,
    source,
    kind,
    status,
    person_ids: people.map(idOf),
  });
  return id;
}

const addFact = (
  person: string,
  type: string,
  value: string,
  date: string | null,
  place: string | null,
  note?: number,
  confidence = "verified",
  created_by = "user",
) =>
  send("POST", `/people/${idOf(person)}/facts`, {
    type,
    value,
    date,
    place,
    confidence,
    created_by,
    note_ids: note === undefined ? [] : [note],
  });

const suggest = (
  person: string,
  relation: string,
  relative: string,
  confidence: string,
  support: string,
  conflicts = "",
  notes: number[] = [],
) =>
  send<{ id: number; version: number }>("POST", "/hypotheses", {
    person_id: idOf(person),
    relative_id: idOf(relative),
    relation,
    confidence,
    support,
    conflicts,
    note_ids: notes,
  });

const SEEDED: Record<string, Gender> = {
  Edmund: "male",
  Wanda: "female",
  Conrad: "male",
  Noreen: "female",
  Cora: "female",
  Tessa: "female",
  Dexter: "male",
};

export async function addFamily(url: string) {
  api = `${url}/api`;
  const seeded = await send<{ items: { id: number; first_name: string }[] }>(
    "GET",
    "/people",
  );
  for (const { id, first_name } of seeded.items) ids.set(first_name, id);
  for (const [name, gender] of Object.entries(SEEDED)) {
    await send("PATCH", `/people/${idOf(name)}`, { gender });
  }
  await addPerson(
    "Ignatz",
    "Ignatz",
    "Marlowski",
    "male",
    "1889-02-11",
    "1957-09-30",
    "Coal miner who came through Ellis Island in 1909.",
  );
  await addPerson(
    "Rozalia",
    "Rozalia",
    "Dombrek",
    "female",
    "1893-07-04",
    "1971-01-18",
    "Kept a boarding house on the South Side of Pittsburgh.",
  );
  await addPerson(
    "Casimir",
    "Casimir",
    "Tarnicki",
    "male",
    "1896-03-04",
    "1963-12-08",
    "Grain elevator operator in Buffalo.",
  );
  await addPerson(
    "Zofia",
    "Zofia",
    "Wilczak",
    "female",
    "1899-05-15",
    "1980-06-21",
    "Seamstress, and the source of the family pierogi recipe.",
  );
  await marry("Ignatz", "Rozalia", "1914-10-24");
  await marry("Casimir", "Zofia", "1920-06-12");
  await addParents("Edmund", "Ignatz", "Rozalia");
  await addParents("Wanda", "Casimir", "Zofia");
  await addPerson(
    "Walt",
    "Walter",
    "Marlowski",
    "male",
    "1916-08-09",
    "1989-03-27",
    "Stayed in Erie and worked on the lake freighters.",
    ["Ignatz", "Rozalia"],
  );
  await addPerson(
    "Irene",
    "Irene",
    "Tarnicki",
    "female",
    "1927-11-30",
    "2015-02-14",
    "Taught piano in Buffalo for forty years.",
    ["Casimir", "Zofia"],
  );
  await addPerson(
    "Russell",
    "Russell",
    "Holloway",
    "male",
    "1922-04-19",
    "1994-08-05",
    "Ran a hardware store in Dayton.",
  );
  await addPerson(
    "Mabel",
    "Mabel",
    "Pruett",
    "female",
    "1925-09-12",
    "2009-10-28",
    "Librarian and champion quilter.",
  );
  await marry("Russell", "Mabel", "1947-09-06");
  await addParents("Noreen", "Russell", "Mabel");
  await addPerson(
    "Glenn",
    "Glenn",
    "Holloway",
    "male",
    "1954-12-02",
    null,
    "Took over the family hardware store.",
    ["Russell", "Mabel"],
  );
  await addPerson(
    "Owen",
    "Owen",
    "Fairley",
    "male",
    "1952-02-20",
    null,
    "Printmaker.",
  );
  await marry("Cora", "Owen", "1979-05-26");
  await addPerson(
    "Nell",
    "Nell",
    "Fairley",
    "female",
    "1983-07-08",
    null,
    "Marine biologist in Seattle.",
    ["Cora", "Owen"],
  );
  await addPerson(
    "Idris",
    "Idris",
    "Calloway",
    "male",
    "1979-11-23",
    null,
    "Chef.",
  );
  await marry("Tessa", "Idris", "2009-09-19");
  await addPerson(
    "Juno",
    "Juno",
    "Calloway",
    "female",
    "2012-03-06",
    null,
    null,
    ["Tessa", "Idris"],
  );
  await addPerson(
    "Theo",
    "Theo",
    "Calloway",
    "male",
    "2015-10-17",
    null,
    null,
    ["Tessa", "Idris"],
  );
  await addPerson(
    "Priya",
    "Priya",
    "Sandoval",
    "female",
    "1986-06-14",
    null,
    "Landscape architect.",
  );
  await marry("Dexter", "Priya", "2014-06-07");
  await addPerson(
    "Milo",
    "Milo",
    "Marlowski",
    "male",
    "2017-08-25",
    null,
    null,
    ["Dexter", "Priya"],
  );
  await send("PUT", "/self", { person_id: idOf("Dexter") });
  const ship = await addNote(
    "Passenger manifest, SS Ravenna",
    "Line 14: Ignatz Marlowski, 20, laborer. Last residence Tarnow. Destination Pittsburgh, joining a cousin on Carson Street. Carrying 12 dollars.",
    "Ellis Island arrival records, 1909",
    "evidence",
    "processed",
    ["Ignatz"],
  );
  const navy = await addNote(
    "Navy discharge papers",
    "Machinist's Mate Second Class Edmund Marlowski, honorably discharged at Bainbridge, Maryland. Served aboard a destroyer tender in the Pacific from 1942 to 1945.",
    "Family papers, blue folder",
    "evidence",
    "processed",
    ["Edmund"],
  );
  const city = await addNote(
    "1950 city directory listing",
    "Marlowski, Edmund (Wanda), toolmaker, home 212 Fisk Street. Two doors from the church where they married.",
    "Pittsburgh City Directory, 1950",
    "evidence",
    "processed",
    ["Edmund", "Wanda"],
  );
  const obit = await addNote(
    "Obituary for Edmund Marlowski",
    "Retired tool-and-die maker, beloved husband of Wanda, father of Conrad and Cora. He never missed a Sunday at the bocce court.",
    "Pittsburgh Post-Gazette, November 1998",
    "evidence",
    "processed",
    ["Edmund"],
  );
  await addNote(
    "Was there a brother in Erie?",
    "Walter may be the older brother Cora remembers. Look for him in Erie in the 1940 census, and check lake freighter crew lists.",
    "Research list",
    "lead",
    "researching",
    ["Walt", "Edmund"],
  );
  await addNote(
    "The recipe box has a second handwriting",
    "Half of the cards are in Zofia's hand. The rest might be her sister's. Ask Irene's students whether they remember a visitor from Chicago.",
    "Visit to Cora's house",
    "lead",
    "inbox",
    ["Zofia", "Irene"],
  );
  await addFact(
    "Ignatz",
    "immigration",
    "Arrived aboard the SS Ravenna",
    "1909-05-03",
    "Ellis Island, NY",
    ship,
  );
  await addFact(
    "Edmund",
    "military_service",
    "Machinist's Mate, US Navy",
    "1942",
    "Bainbridge, MD",
    navy,
  );
  await addFact(
    "Edmund",
    "residence",
    "212 Fisk Street",
    "1950",
    "Pittsburgh, PA",
    city,
  );
  await addFact(
    "Edmund",
    "occupation",
    "Tool-and-die maker",
    "1952",
    "Braddock, PA",
    obit,
  );
  await addFact(
    "Edmund",
    "retirement",
    "Retired after 34 years in the shop",
    "1986",
    "Pittsburgh, PA",
    obit,
    "likely",
  );
  await addFact(
    "Zofia",
    "occupation",
    "Seamstress",
    "1925",
    "Buffalo, NY",
    undefined,
    "likely",
  );
  await addFact(
    "Walt",
    "residence",
    "Boarding house on State Street",
    "1940",
    "Erie, PA",
    undefined,
    "proposed",
    "agent",
  );
}

/** Kept out of the other screenshots, so it runs after they are taken. */
export async function addHypotheses() {
  await addPerson(
    "Stanislaw",
    "Stanislaw",
    "Marlowski",
    "male",
    "1862",
    "1921",
    null,
  );
  await addPerson("Frank", "Frank", "Marlow", "male", "1916", "1990", null);
  await addPerson(
    "Hedwig",
    "Hedwig",
    "Marlowski",
    "female",
    "1921",
    null,
    null,
  );
  await addPerson(
    "Agnieszka",
    "Agnieszka",
    "Wilczak",
    "female",
    "1902",
    null,
    null,
  );
  const register = await addNote(
    "Tarnow parish register, 1889",
    "Baptism of Ignacy, son of Stanislaw Marlewski, coal hauler, and his wife Anna.",
    "Tarnow parish register, February 1889",
    "evidence",
    "processed",
    ["Ignatz"],
  );
  const census = await addNote(
    "1940 census, State Street",
    "Boarding house on State Street. Lists a Frank Marlow, 24, deckhand.",
    "1940 US Census, Erie, PA",
    "evidence",
    "processed",
    ["Walt"],
  );
  await suggest(
    "Edmund",
    "sibling",
    "Hedwig",
    "low",
    "Cora remembers an aunt Hedwig at the bocce court.",
  );
  await suggest(
    "Zofia",
    "sibling",
    "Agnieszka",
    "medium",
    "The second handwriting in the recipe box is signed A. Wilczak.",
  );
  await suggest(
    "Walt",
    "same_person",
    "Frank",
    "medium",
    "Same birth year, and both lived in the boarding house on State Street in 1940.",
    "Frank's death is recorded in Ohio, a year after Walter's.",
    [census],
  );
  await suggest(
    "Ignatz",
    "parent",
    "Stanislaw",
    "high",
    "The parish register records a son Ignacy, baptised the week Ignatz was born. The 1909 manifest gives his last residence as Tarnow.",
    "The register spells the surname Marlewski.",
    [register],
  );
  const mistaken = await suggest(
    "Cora",
    "sibling",
    "Nell",
    "low",
    "Captioned as sisters in a photo from 1990.",
  );
  await send("POST", `/hypotheses/${mistaken.id}/resolve`, {
    version: mistaken.version,
    status: "rejected",
  });
}
