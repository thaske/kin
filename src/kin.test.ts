import { Database } from "bun:sqlite";
import { afterAll, describe, expect, test } from "bun:test";
import {
  mkdtempSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TreeData } from "./shared/types";
import { version } from "./version";

const tempDir = mkdtempSync(join(tmpdir(), "kin-test-"));
process.env.KIN_DATA_DIR = tempDir;

const domain = {
  ...(await import("./domain/evidence")),
  ...(await import("./domain/facts")),
  ...(await import("./domain/gedcom")),
  ...(await import("./domain/gedcom-export")),
  ...(await import("./domain/notes")),
  ...(await import("./domain/people")),
  ...(await import("./domain/profile")),
  ...(await import("./domain/relationships")),
  ...(await import("./domain/relatives")),
  ...(await import("./domain/research")),
  ...(await import("./domain/tree")),
};
const { app } = await import("./server");
const { formatDate, parseDateInput, parseGedcomDate } = await import(
  "./shared/dates"
);
const { buildTreeGraph } = await import("./client/lib/treeGraph");
const {
  createInitialTreeViewState,
  pickDefaultFocusId,
  toggleNodeChildren,
  toggleNodeParents,
  toggleNodeSiblings,
  toggleExtraSpouses,
} = await import("./client/pages/tree/state");
const { computeTreeLayout, NODE_HEIGHT, NODE_WIDTH } = await import(
  "./client/pages/tree/layout"
);
const { buildBusPaths } = await import("./client/pages/tree/TreeCanvasNodes");
const {
  applyPinchZoom,
  applyWheelZoom,
  getConnectorStrokeWidths,
  getVisibleNodes,
  panCardIntoView,
} = await import("./client/pages/tree/viewport");
const { buildLifeStory, findGaps, getAliases } = await import(
  "./client/lib/lifeEvents"
);
const { describeRelationship } = await import("./client/lib/relationship");
const { changedFields, formatFactType, initials } = await import(
  "./client/lib/utils"
);

afterAll(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

describe("domain invariants", () => {
  test("creates people, enforces partial ISO dates, and normalizes partnerships", () => {
    const alice = domain.createPerson({
      first_name: "Alice",
      last_name: "Rivera",
      birth_date: "1942-05",
    });
    const bob = domain.createPerson({
      first_name: "Bob",
      last_name: "Rivera",
      birth_date: "1940",
    });

    expect(() =>
      domain.createPerson({ first_name: "Bad", birth_date: "sometime" }),
    ).toThrow(/Can't read birth date/);

    expect(() => domain.addParentChild(alice.id, alice.id)).toThrow(
      /own parent/,
    );

    // Pass higher ID first to verify normalization (person_a_id < person_b_id)
    const partnership = domain.addPartnership(
      bob.id,
      alice.id,
      "married",
      "1965",
    );
    expect(partnership.person_a_id).toBe(Math.min(alice.id, bob.id));
    expect(partnership.person_b_id).toBe(Math.max(alice.id, bob.id));

    const child = domain.createPerson({
      first_name: "Cora",
      last_name: "Rivera",
      birth_date: "1968",
    });
    domain.addParentChild(alice.id, child.id, "biological");
    domain.addParentChild(bob.id, child.id, "biological");

    const profile = domain.getPersonProfile(child.id);
    expect(profile?.parents.length).toBe(2);
    expect(domain.getTreeData().people.length).toBe(3);
  });

  test("indexes notes and research briefs in FTS5 and saves agent facts live", () => {
    const [alice] = domain.listPeople("Alice");
    const note = domain.addNote({
      title: "1950 Census lead",
      body: "Alice Rivera lived on Maple Street in Toledo.",
      source: "1950 Census",
      category: "source",
      person_ids: [alice.id],
    });

    const hits = domain.pageNotes(
      { q: "Toledo" },
      { limit: 20, offset: 0 },
    ).items;
    expect(hits.length).toBe(1);
    expect(hits[0].id).toBe(note.id);
    expect(hits[0].tagged_people).toContain("Alice Rivera");

    const brief = domain.saveResearchBrief({
      title: "Rivera open questions",
      body: "Check 1940 census in Toledo.",
      person_ids: [alice.id],
    });
    const briefHits = domain.pageResearchBriefs(
      { q: "Toledo" },
      { limit: 20, offset: 0 },
    ).items;
    expect(briefHits.length).toBe(1);
    expect(briefHits[0].id).toBe(brief.id);

    const updatedBrief = domain.saveResearchBrief({
      brief_id: brief.id,
      title: "Rivera open questions",
      body: "Confirmed 1950 Toledo address.",
      person_ids: [alice.id],
    });
    expect(updatedBrief.body).toBe("Confirmed 1950 Toledo address.");

    const fact = domain.addFact({
      person_id: alice.id,
      type: "residence",
      value: "Maple Street",
      date: "1950",
      place: "Toledo, OH",
      confidence: "unverified",
      created_by: "agent",
      note_ids: [note.id],
    });
    expect(fact.created_by).toBe("agent");
    expect(fact.confidence).toBe("unverified");

    const upgraded = domain.updateFact(fact.id, { confidence: "likely" });
    expect(upgraded.confidence).toBe("likely");
  });

  test("links and deletes facts, notes, and people cleanly", () => {
    const temp = domain.createPerson({ first_name: "Temp", last_name: "User" });
    const note = domain.addNote({
      body: "Temporary research note",
      person_ids: [temp.id],
    });
    const fact = domain.addFact({
      person_id: temp.id,
      type: "residence",
      value: "Detroit",
    });

    domain.linkFactToNote(fact.id, note.id);
    expect(domain.getPersonProfile(temp.id)?.facts[0].notes.length).toBe(1);

    domain.unlinkNoteFromPerson(note.id, temp.id);
    expect(domain.getPersonProfile(temp.id)?.notes.length).toBe(0);

    domain.deleteFact(fact.id);
    expect(domain.getPersonProfile(temp.id)?.facts.length).toBe(0);

    domain.deleteNote(note.id);
    domain.deletePerson(temp.id);
    expect(domain.getPersonById(temp.id)).toBeNull();
  });
});

describe("web API & SPA routes", () => {
  test("unlinking a source from a fact keeps the note and other links", async () => {
    const person = domain.createPerson({
      first_name: "Una",
      last_name: "Link",
    });
    const [kept, dropped] = ["Kept", "Dropped"].map((body) =>
      domain.addNote({ body, person_ids: [person.id] }),
    );
    const fact = domain.addFact({
      person_id: person.id,
      type: "residence",
      value: "Toledo",
      note_ids: [kept.id, dropped.id],
    });

    const res = await app.request(`/api/facts/${fact.id}/notes/${dropped.id}`, {
      method: "DELETE",
    });
    expect(res.status).toBe(200);
    const profile = domain.getPersonProfile(person.id);
    expect(profile?.facts[0].notes.map((n) => n.id)).toEqual([kept.id]);
    expect(profile?.notes.length).toBe(2);

    domain.deleteNote(kept.id);
    domain.deleteNote(dropped.id);
    domain.deletePerson(person.id);
  });

  test("primary JSON API endpoints and SPA shell return 200", async () => {
    const [alice] = domain.listPeople("Alice");
    for (const path of [
      "/",
      "/api/tree",
      "/api/people",
      `/api/people/${alice.id}`,
      "/api/notes",
      "/api/notes?contains=Toledo",
      "/api/research-briefs",
    ]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
    }
  });

  test("JSON note and research brief updates work", async () => {
    const [alice] = domain.listPeople("Alice");
    const [note] = domain.pageNotes({}, { limit: 20, offset: 0 }).items;

    const noteRes = await app.request(`/api/notes/${note.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category: "memory" }),
    });
    expect(noteRes.status).toBe(200);
    const updatedNote = (await noteRes.json()) as { category: string };
    expect(updatedNote.category).toBe("memory");

    const briefRes = await app.request("/api/research-briefs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Toledo leads",
        body: "Check city directory",
        person_ids: [alice.id],
      }),
    });
    expect(briefRes.status).toBe(201);
    const createdBrief = (await briefRes.json()) as { id: number };

    const patchBriefRes = await app.request(
      `/api/research-briefs/${createdBrief.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Toledo leads",
          body: "Checked 1950 directory",
          person_ids: [alice.id],
        }),
      },
    );
    expect(patchBriefRes.status).toBe(200);
    expect(await patchBriefRes.json()).toMatchObject({
      body: "Checked 1950 directory",
    });
  });
});

function buildStoreZip(
  fileName: string,
  content: string,
): Uint8Array<ArrayBuffer> {
  const nameBytes = new TextEncoder().encode(fileName);
  const dataBytes = new TextEncoder().encode(content);
  const localSize = 30 + nameBytes.length + dataBytes.length;
  const cdSize = 46 + nameBytes.length;
  const out = new Uint8Array(new ArrayBuffer(localSize + cdSize + 22));
  const view = new DataView(out.buffer);

  // Local file header
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(8, 0, true); // store
  view.setUint32(18, dataBytes.length, true);
  view.setUint32(22, dataBytes.length, true);
  view.setUint16(26, nameBytes.length, true);
  out.set(nameBytes, 30);
  out.set(dataBytes, 30 + nameBytes.length);

  // Central directory header
  const cd = localSize;
  view.setUint32(cd, 0x02014b50, true);
  view.setUint16(cd + 4, 20, true);
  view.setUint16(cd + 6, 20, true);
  view.setUint16(cd + 10, 0, true);
  view.setUint32(cd + 20, dataBytes.length, true);
  view.setUint32(cd + 24, dataBytes.length, true);
  view.setUint16(cd + 28, nameBytes.length, true);
  view.setUint32(cd + 42, 0, true);
  out.set(nameBytes, cd + 46);

  // End of central directory
  const eocd = localSize + cdSize;
  view.setUint32(eocd, 0x06054b50, true);
  view.setUint16(eocd + 8, 1, true);
  view.setUint16(eocd + 10, 1, true);
  view.setUint32(eocd + 12, cdSize, true);
  view.setUint32(eocd + 16, cd, true);

  return out;
}

const SAMPLE_GEDCOM = `0 HEAD
1 GEDC
2 VERS 5.5.1
0 @S1@ SOUR
1 TITL 1940 US Census
1 AUTH Ancestry.com
0 @O1@ OBJE
1 FILE
0 @I1@ INDI
1 NAME Ettore /Valdi/
2 GIVN Ettore
2 SURN Valdi
1 SEX M
1 NAME Hugh /Valdi/
2 GIVN Hugh
2 SURN Valdi
1 BIRT
2 DATE 8 maggio 1871
2 PLAC Lucca, Tuscany, Italy
2 SOUR @S1@
3 PAGE ED 12-4
1 DEAT
2 DATE Bef. 21 Oct 1931
1 _MILT
2 DATE 3 Feb 1941-9 Nov 1944
2 NOTE Army service
1 EVEN
2 TYPE Research lead: Possible brother
2 NOTE Check 1920
3 CONC  census record
3 CONT Second line
1 _WLNK
2 TITL Cemetery Record
2 NOTE https://example.com/grave/1
1 SOUR @S1@
2 PAGE ED 12-4
0 @I2@ INDI
1 NAME Ilaria /Cordelli/
1 SEX F
1 BIRT
2 DATE 23/04/1875
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE Jun 1897
2 PLAC New York, NY
0 TRLR`;

describe("live updates", () => {
  test("announces writes from the API and from other processes", async () => {
    const res = await app.request("/api/events");
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const reader = (res.body as ReadableStream<Uint8Array>).getReader();
    const nextChunk = async () =>
      new TextDecoder().decode((await reader.read()).value);
    expect(await nextChunk()).toBe(": ping\n\n");

    const failed = await app.request("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(failed.status).toBe(400);
    const created = await app.request("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ first_name: "Livia" }),
    });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: number };
    expect(await nextChunk()).toContain("event: change");

    // A second connection stands in for the MCP server's process.
    const other = new Database(join(tempDir, "family.db"));
    other.run("DELETE FROM people WHERE id = ?", [id]);
    other.close();
    expect(await nextChunk()).toContain("event: change");

    await reader.cancel();
  });
});

describe("GEDCOM import", () => {
  test("normalizes English, Italian, slash, range, and qualified dates", () => {
    expect(parseGedcomDate("4 Feb 2004").iso).toBe("2004-02-04");
    expect(parseGedcomDate("8 maggio 1871").iso).toBe("1871-05-08");
    expect(parseGedcomDate("25/08/1908").iso).toBe("1908-08-25");
    expect(parseGedcomDate("Bef. 21 Oct 1931")).toEqual({
      iso: "1931-10-21",
      raw: "Bef. 21 Oct 1931",
      isRangeOrApprox: true,
    });
    expect(parseGedcomDate("3 Feb 1941-9 Nov 1944").iso).toBe("1941-02-03");
    expect(parseGedcomDate("unknown").iso).toBeNull();
  });

  test("supports dry-run, merge idempotency, replace, and zip upload API", async () => {
    const beforeCount = domain.listPeople().length;

    const preview = domain.importGedcom(SAMPLE_GEDCOM, {
      mode: "merge",
      dryRun: true,
    });
    expect(preview.dry_run).toBe(true);
    expect(preview.summary.people_created).toBe(2);
    expect(preview.summary.unbundled_media).toBe(1);
    expect(preview.warnings.length).toBeGreaterThan(0);
    expect(domain.listPeople().length).toBe(beforeCount);

    // First merge import
    const first = domain.importGedcom(SAMPLE_GEDCOM, { mode: "merge" });
    expect(first.summary.people_created).toBe(2);
    expect(first.summary.partnerships).toBe(1);

    const ettore = domain.getPersonByExternalId("@I1@");
    if (!ettore) throw new Error("Expected Ettore to be imported");
    expect(ettore.gender).toBe("male");
    expect(domain.getPersonByExternalId("@I2@")?.gender).toBe("female");
    expect(ettore.birth_date).toBe("1871-05-08");
    expect(ettore.death_date).toBe("BEF 21 Oct 1931");

    // Preserve local bio across idempotent merge re-import
    domain.updatePerson(ettore.id, { bio: "Local bio note" });
    const profile1 = domain.getPersonProfile(ettore.id);
    if (!profile1) throw new Error("Expected profile1");
    const factCount1 = profile1.facts.length;
    const noteCount1 = profile1.notes.length;

    // Verify CONT/CONC research lead landed as a research brief & aka was created
    expect(
      profile1.facts.some((f) => f.type === "aka" && f.value === "Hugh Valdi"),
    ).toBe(true);
    expect(
      profile1.research_briefs.some((b) =>
        b.body.includes("Check 1920 census record\nSecond line"),
      ),
    ).toBe(true);

    const second = domain.importGedcom(SAMPLE_GEDCOM, { mode: "merge" });
    expect(second.summary.people_created).toBe(0);
    expect(second.summary.people_updated).toBe(2);
    expect(second.summary.facts_created).toBe(0);
    expect(second.summary.notes_created).toBe(0);

    const profile2 = domain.getPersonProfile(ettore.id);
    if (!profile2) throw new Error("Expected profile2");
    expect(profile2.person.bio).toBe("Local bio note");
    expect(profile2.facts.length).toBe(factCount1);
    expect(profile2.notes.length).toBe(noteCount1);

    // Test POST /api/import/gedcom with a .zip upload in replace mode
    const zipBytes = buildStoreZip("tree.ged", SAMPLE_GEDCOM);
    const form = new FormData();
    form.set(
      "file",
      new File([zipBytes], "tree.zip", { type: "application/zip" }),
    );
    form.set("mode", "replace");
    form.set("dry_run", "false");

    const res = await app.request("/api/import/gedcom", {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(200);
    const payload = (await res.json()) as {
      mode: string;
      summary: { people_created: number };
    };
    expect(payload.mode).toBe("replace");
    expect(payload.summary.people_created).toBe(2);
    expect(domain.listPeople().length).toBe(2);
  });
});

describe("tree visibility, expand/collapse, and layout", () => {
  function makePerson(id: number, first_name: string, birth_date?: string) {
    return {
      id,
      first_name,
      last_name: "Test",
      birth_date: birth_date ?? null,
      death_date: null,
      photo_path: null,
      gender: null,
      fact_count: 0,
      note_count: 0,
    };
  }

  function buildFiveGenTree() {
    // Gen 0: Focus (1), Spouse (2), Sibling (3)
    // Gen -1: Child (4) of 1+2, Niece (5) of 3
    // Gen -2: Grandchild (6) of 4
    // Gen +1: Father (10), Mother (11), Uncle (12, sibling of 10), AuntSpouse (13)
    // Gen +2: Paternal GF (20), Paternal GM (21), GreatUncle (22, sibling of 20)
    // Gen +3: Great-GF (30), Great-GM (31), Great-Great-Aunt (32, sibling of 30)
    // Gen +4: 2x-Great-GF (40), 2x-Great-GM (41)
    // Cousin (14): child of Uncle (12) + AuntSpouse (13)
    // Extra spouse (15) of Father (10)
    const people = [
      makePerson(1, "Focus", "2000"),
      makePerson(2, "Spouse", "2001"),
      makePerson(3, "Sibling", "1998"),
      makePerson(4, "Child", "2022"),
      makePerson(5, "Niece", "2021"),
      makePerson(6, "Grandchild", "2045"),
      makePerson(10, "Father", "1972"),
      makePerson(11, "Mother", "1974"),
      makePerson(12, "Uncle", "1970"),
      makePerson(13, "AuntSpouse", "1971"),
      makePerson(14, "Cousin", "1999"),
      makePerson(15, "ExSpouse", "1973"),
      makePerson(20, "Grandfather", "1945"),
      makePerson(21, "Grandmother", "1947"),
      makePerson(22, "GreatUncle", "1942"),
      makePerson(30, "GreatGF", "1918"),
      makePerson(31, "GreatGM", "1920"),
      makePerson(32, "GGParentSib", "1915"),
      makePerson(40, "GGGF", "1890"),
      makePerson(41, "GGGM", "1892"),
    ];
    const parent_child = [
      {
        parent_id: 1,
        child_id: 4,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 2,
        child_id: 4,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 4,
        child_id: 6,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 3,
        child_id: 5,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 10,
        child_id: 1,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 11,
        child_id: 1,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 10,
        child_id: 3,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 11,
        child_id: 3,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 20,
        child_id: 10,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 21,
        child_id: 10,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 20,
        child_id: 12,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 21,
        child_id: 12,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 12,
        child_id: 14,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 13,
        child_id: 14,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 30,
        child_id: 20,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 31,
        child_id: 20,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 30,
        child_id: 22,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 31,
        child_id: 22,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 40,
        child_id: 30,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 41,
        child_id: 30,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 40,
        child_id: 32,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 41,
        child_id: 32,
        type: "biological" as const,
        created_by: "user" as const,
      },
    ];
    const partnerships = [
      {
        id: 1,
        person_a_id: 1,
        person_b_id: 2,
        type: "married" as const,
        created_by: "user" as const,
        start_date: "2020",
        end_date: null,
      },
      {
        id: 2,
        person_a_id: 10,
        person_b_id: 11,
        type: "married" as const,
        created_by: "user" as const,
        start_date: "1995",
        end_date: null,
      },
      {
        id: 3,
        person_a_id: 10,
        person_b_id: 15,
        type: "married" as const,
        created_by: "user" as const,
        start_date: "1990",
        end_date: "1993",
      },
      {
        id: 4,
        person_a_id: 12,
        person_b_id: 13,
        type: "married" as const,
        created_by: "user" as const,
        start_date: "1996",
        end_date: null,
      },
      {
        id: 5,
        person_a_id: 20,
        person_b_id: 21,
        type: "married" as const,
        created_by: "user" as const,
        start_date: "1968",
        end_date: null,
      },
      {
        id: 6,
        person_a_id: 30,
        person_b_id: 31,
        type: "married" as const,
        created_by: "user" as const,
        start_date: "1940",
        end_date: null,
      },
      {
        id: 7,
        person_a_id: 40,
        person_b_id: 41,
        type: "married" as const,
        created_by: "user" as const,
        start_date: "1912",
        end_date: null,
      },
    ];
    return { people, parent_child, partnerships, self_id: null };
  }

  function assertNoOverlaps(layout: ReturnType<typeof computeTreeLayout>) {
    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        const a = layout.nodes[i];
        const b = layout.nodes[j];
        const overlapsX = Math.abs(a.x - b.x) < NODE_WIDTH;
        const overlapsY = Math.abs(a.y - b.y) < NODE_HEIGHT;
        expect(overlapsX && overlapsY).toBe(false);
      }
    }
  }

  test("shows Ancestry-style default window around focus person", () => {
    const data = buildFiveGenTree();
    expect(pickDefaultFocusId(data)).toBe(6); // youngest leaf descendant

    const state = createInitialTreeViewState(data, 1);
    const layout = computeTreeLayout(data, state);
    const visibleIds = new Set(layout.nodes.map((n) => n.personId));

    // Gen 0: Focus (1), Spouse (2), Sibling (3)
    expect(visibleIds.has(1)).toBe(true);
    expect(visibleIds.has(2)).toBe(true);
    expect(visibleIds.has(3)).toBe(true);
    // Gen -1: Focus's Child (4) is visible; Grandchild (6) & Niece (5) are collapsed
    expect(visibleIds.has(4)).toBe(true);
    expect(visibleIds.has(6)).toBe(false);
    expect(visibleIds.has(5)).toBe(false);
    // Gen +1: Parents (10, 11) and Uncle (12) + AuntSpouse (13) are visible; Cousin (14) & ExSpouse (15) collapsed
    expect(visibleIds.has(10)).toBe(true);
    expect(visibleIds.has(11)).toBe(true);
    expect(visibleIds.has(12)).toBe(true);
    expect(visibleIds.has(13)).toBe(true);
    expect(visibleIds.has(14)).toBe(false);
    expect(visibleIds.has(15)).toBe(false);
    // Gen +2: Grandparents (20, 21) visible; GreatUncle (22) collapsed
    expect(visibleIds.has(20)).toBe(true);
    expect(visibleIds.has(21)).toBe(true);
    expect(visibleIds.has(22)).toBe(false);
    // Gen +3: Great-grandparents (30, 31) visible; Gen +4 (40, 41) & GreatGF sibling (32) collapsed
    expect(visibleIds.has(30)).toBe(true);
    expect(visibleIds.has(31)).toBe(true);
    expect(visibleIds.has(32)).toBe(false);
    expect(visibleIds.has(40)).toBe(false);
    expect(visibleIds.has(41)).toBe(false);

    assertNoOverlaps(layout);
  });

  test("couples parents & siblings expand/collapse and expands children/spouses without overlap", () => {
    const data = buildFiveGenTree();
    let state = createInitialTreeViewState(data, 1);

    // Expanding GreatGF (30, gen 3) parents shows GGGF (40), GGGM (41) AND GreatGF's sibling (32)
    state = toggleNodeParents(state, 30, 3);
    let layout = computeTreeLayout(data, state);
    let ids = new Set(layout.nodes.map((n) => n.personId));
    expect(ids.has(40)).toBe(true);
    expect(ids.has(41)).toBe(true);
    expect(ids.has(32)).toBe(true);
    assertNoOverlaps(layout);

    // Collapsing GreatGF (30, gen 3) siblings hides 32 while keeping parents 40 & 41 visible
    state = toggleNodeSiblings(state, 30, 3);
    layout = computeTreeLayout(data, state);
    ids = new Set(layout.nodes.map((n) => n.personId));
    expect(ids.has(32)).toBe(false);
    expect(ids.has(40)).toBe(true);
    expect(ids.has(41)).toBe(true);

    // Collapsing Father (10, gen 1) parents hides grandparents, great-grandparents, AND Uncle (12)
    state = toggleNodeParents(state, 10, 1);
    layout = computeTreeLayout(data, state);
    ids = new Set(layout.nodes.map((n) => n.personId));
    expect(ids.has(20)).toBe(false);
    expect(ids.has(30)).toBe(false);
    expect(ids.has(12)).toBe(false);
    assertNoOverlaps(layout);

    // Expanding Father (10, gen 1) siblings re-opens parents AND siblings together
    state = toggleNodeSiblings(state, 10, 1);
    layout = computeTreeLayout(data, state);
    ids = new Set(layout.nodes.map((n) => n.personId));
    expect(ids.has(20)).toBe(true);
    expect(ids.has(12)).toBe(true);

    // Expanding Uncle (12, gen 1) children reveals Cousin (14), and Child (4, gen -1) reveals Grandchild (6)
    state = toggleNodeChildren(state, 12, 1);
    state = toggleNodeChildren(state, 4, -1);
    // Toggling Father's extra spouse reveals ExSpouse (15) alongside co-parent Mother (11)
    state = toggleExtraSpouses(
      state,
      10,
      layout.nodes.find((n) => n.personId === 10)?.expanders.extraSpouses ?? [],
    );
    layout = computeTreeLayout(data, state);
    ids = new Set(layout.nodes.map((n) => n.personId));
    expect(ids.has(14)).toBe(true);
    expect(ids.has(6)).toBe(true);
    expect(ids.has(15)).toBe(true);
    assertNoOverlaps(layout);
  });

  test("separates overlapping horizontal family bus rails onto distinct vertical lanes", () => {
    const data = buildFiveGenTree();
    // Add parents + sibling for Mother (11) so both Father (10) and Mother (11)
    // have parent buses in the same generation gap with overlapping horizontal spans
    data.people.push(
      makePerson(25, "MaternalGF", "1944"),
      makePerson(26, "MaternalGM", "1946"),
      makePerson(16, "MaternalAunt", "1976"),
    );
    data.parent_child.push(
      { parent_id: 25, child_id: 11, type: "biological", created_by: "user" },
      { parent_id: 26, child_id: 11, type: "biological", created_by: "user" },
      { parent_id: 25, child_id: 16, type: "biological", created_by: "user" },
      { parent_id: 26, child_id: 16, type: "biological", created_by: "user" },
    );
    data.partnerships.push({
      id: 8,
      person_a_id: 25,
      person_b_id: 26,
      type: "married",
      created_by: "user",
      start_date: "1970",
      end_date: null,
    });

    const state = createInitialTreeViewState(data, 1);
    const layout = computeTreeLayout(data, state);

    // Check that no two overlapping horizontal rails in the same band share railY
    for (let i = 0; i < layout.familyBuses.length; i++) {
      for (let j = i + 1; j < layout.familyBuses.length; j++) {
        const a = layout.familyBuses[i];
        const b = layout.familyBuses[j];
        const overlapsX = a.railMinX <= b.railMaxX && b.railMinX <= a.railMaxX;
        if (overlapsX && a.railMaxX > a.railMinX && b.railMaxX > b.railMinX) {
          expect(Math.abs(a.railY - b.railY)).toBeGreaterThanOrEqual(8);
        }
      }
    }
  });

  test("always places fathers/husbands on the left and mothers/wives on the right", () => {
    const people = [
      { ...makePerson(1, "Daughter", "1995"), gender: "female" as const },
      { ...makePerson(2, "Husband", "1994"), gender: "male" as const },
      // Intentionally give Mother an earlier birth_date and lower id than Father
      { ...makePerson(3, "Mother", "1968"), gender: "female" as const },
      { ...makePerson(4, "Father", "1970"), gender: "male" as const },
    ];
    const data = {
      people,
      parent_child: [
        {
          parent_id: 3,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 4,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
      ],
      self_id: null,
      partnerships: [
        {
          id: 1,
          person_a_id: 1,
          person_b_id: 2,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 2,
          person_a_id: 3,
          person_b_id: 4,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
      ],
    };

    const layout = computeTreeLayout(data, createInitialTreeViewState(data, 1));
    const pos = (id: number) => {
      const p = layout.positions.get(id);
      if (!p) throw new Error(`Missing position for #${id}`);
      return p;
    };

    // Ancestor couple: Father (4) left of Mother (3)
    expect(pos(4).x).toBeLessThan(pos(3).x);
    // Focus couple (female focus): Husband (2) left of Daughter (1)
    expect(pos(2).x).toBeLessThan(pos(1).x);
  });

  test("expands a right-branch father's siblings to his left and shifts his couple right", () => {
    // Focus (1) -> Mother (2, right) -> MaternalGF (3, dad on right branch) + MaternalGM (4)
    // MaternalGF (3) has sibling (5) and parents (6, 7)
    const people = [
      { ...makePerson(1, "Focus", "2000"), gender: "male" as const },
      { ...makePerson(2, "Mother", "1972"), gender: "female" as const },
      { ...makePerson(10, "Father", "1970"), gender: "male" as const },
      { ...makePerson(3, "MaternalGF", "1945"), gender: "male" as const },
      { ...makePerson(4, "MaternalGM", "1947"), gender: "female" as const },
      { ...makePerson(5, "GFBrother", "1942"), gender: "male" as const },
      { ...makePerson(6, "GreatGF", "1918"), gender: "male" as const },
      { ...makePerson(7, "GreatGM", "1920"), gender: "female" as const },
    ];
    const data = {
      people,
      parent_child: [
        {
          parent_id: 10,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 2,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 3,
          child_id: 2,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 4,
          child_id: 2,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 6,
          child_id: 3,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 7,
          child_id: 3,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 6,
          child_id: 5,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 7,
          child_id: 5,
          type: "biological" as const,
          created_by: "user" as const,
        },
      ],
      self_id: null,
      partnerships: [
        {
          id: 1,
          person_a_id: 10,
          person_b_id: 2,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 2,
          person_a_id: 3,
          person_b_id: 4,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 3,
          person_a_id: 6,
          person_b_id: 7,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
      ],
    };

    let state = createInitialTreeViewState(data, 1);
    state = toggleNodeSiblings(state, 3, 2);
    const layout = computeTreeLayout(data, state);
    const pos = (id: number) => {
      const p = layout.positions.get(id);
      if (!p) throw new Error(`Missing position for #${id}`);
      return p;
    };

    // GFBrother (5) must sit to the LEFT of MaternalGF (3), who stays LEFT of MaternalGM (4)
    expect(pos(5).x).toBeLessThan(pos(3).x);
    expect(pos(3).x).toBeLessThan(pos(4).x);
    assertNoOverlaps(layout);
  });

  describe("slots for missing parents", () => {
    // Focus (1) has a father (2) and mother (3); the father's mother (4) is
    // known, his father is not, and nobody is recorded above the mother.
    const link = (parent_id: number, child_id: number) => ({
      parent_id,
      child_id,
      type: "biological" as const,
      created_by: "user" as const,
    });
    const data = {
      people: [
        { ...makePerson(1, "Focus", "2000"), gender: "male" as const },
        { ...makePerson(2, "Father", "1970"), gender: "male" as const },
        { ...makePerson(3, "Mother", "1972"), gender: "female" as const },
        { ...makePerson(4, "PatGM", "1945"), gender: "female" as const },
        { ...makePerson(5, "Aunt", "1975"), gender: "female" as const },
      ],
      parent_child: [link(2, 1), link(3, 1), link(4, 2), link(4, 5)],
      partnerships: [],
      self_id: null,
    };
    const initial = createInitialTreeViewState(data, 1);

    function assertSlotsClear(layout: ReturnType<typeof computeTreeLayout>) {
      const boxes = [...layout.nodes, ...layout.parentSlots];
      for (const slot of layout.parentSlots) {
        for (const box of boxes) {
          if (box === slot) continue;
          const overlaps =
            Math.abs(slot.x - box.x) < NODE_WIDTH &&
            Math.abs(slot.y - box.y) < NODE_HEIGHT;
          expect(overlaps).toBe(false);
        }
        expect(slot.x - NODE_WIDTH / 2).toBeGreaterThanOrEqual(
          layout.bounds.minX,
        );
        expect(slot.y - NODE_HEIGHT / 2).toBeGreaterThanOrEqual(
          layout.bounds.minY,
        );
      }
    }

    test("offers each parent who is missing from the direct line", () => {
      const layout = computeTreeLayout(data, initial);
      const slots = new Map(layout.parentSlots.map((s) => [s.childId, s]));

      expect([...slots.keys()].sort()).toEqual([2, 3, 4]);
      expect(slots.get(2)?.missing).toEqual(["father"]);
      expect(slots.get(3)?.missing).toEqual(["father", "mother"]);
      // Slots are not people.
      expect(layout.positions.size).toBe(5);

      // The missing father goes to the left of the known mother.
      const grandmother = layout.positions.get(4);
      expect(slots.get(2)?.x).toBeLessThan(grandmother?.x ?? 0);
      expect(slots.get(2)?.y).toBe(grandmother?.y);
      assertNoOverlaps(layout);
      assertSlotsClear(layout);
    });

    test("stays out of the way until a line's parents are opened", () => {
      const top = (state: typeof initial) => {
        const layout = computeTreeLayout(data, state);
        assertSlotsClear(layout);
        return {
          slot: layout.parentSlots.find((s) => s.childId === 4),
          expander: layout.nodes.find((n) => n.personId === 4)?.expanders
            .parents,
        };
      };
      const closed = toggleNodeParents(initial, 4, 2);
      expect(top(closed).slot).toBeUndefined();
      expect(top(closed).expander).toEqual({ expanded: false, count: 0 });
      expect(top(initial).slot?.missing).toEqual(["father", "mother"]);
    });

    test("covers a focus person with no recorded parents, and one unknown", () => {
      const alone = { ...data, parent_child: [] };
      const layout = computeTreeLayout(alone, initial);
      expect(layout.parentSlots.map((s) => s.childId)).toEqual([1]);
      expect(layout.familyBuses.map((b) => b.missing)).toEqual([true]);

      const unset = {
        ...data,
        people: data.people.map((p) => ({ ...p, gender: null })),
        parent_child: [link(2, 1)],
      };
      const [slot] = computeTreeLayout(
        unset,
        createInitialTreeViewState(unset, 1),
      ).parentSlots;
      expect(slot.missing).toEqual(["parent"]);
    });
  });

  test("shows shared ancestors on both branches without duplicating upper generations", () => {
    const mk = (
      id: number,
      first: string,
      last: string,
      gender: "male" | "female",
    ) => ({
      id,
      first_name: first,
      last_name: last,
      gender,
      birth_date: null,
      death_date: null,
      photo_path: null,
      fact_count: 0,
      note_count: 0,
    });

    // Focus (1) -> Dad (2) + Mom (3) [first cousins]
    // Dad (2) -> Father1 (4) + SisterA (5)
    // Mom (3) -> Father2 (6) + SisterB (7)
    // SisterA (5) and SisterB (7) share parents SharedGF (8) + SharedGM (9)
    const data = {
      people: [
        mk(1, "Focus", "Child", "male"),
        mk(2, "Dad", "Cousin", "male"),
        mk(3, "Mom", "Cousin", "female"),
        mk(4, "Otto", "Husband", "male"),
        mk(5, "Zofia", "Sister", "female"),
        mk(6, "Bruno", "Husband", "male"),
        mk(7, "Greta", "Sister", "female"),
        mk(8, "Anselm", "SharedGF", "male"),
        mk(9, "Hedda", "SharedGM", "female"),
      ],
      parent_child: [
        {
          parent_id: 2,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 3,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 4,
          child_id: 2,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 5,
          child_id: 2,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 6,
          child_id: 3,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 7,
          child_id: 3,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 8,
          child_id: 5,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 9,
          child_id: 5,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 8,
          child_id: 7,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 9,
          child_id: 7,
          type: "biological" as const,
          created_by: "user" as const,
        },
      ],
      self_id: null,
      partnerships: [
        {
          id: 1,
          person_a_id: 2,
          person_b_id: 3,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 2,
          person_a_id: 4,
          person_b_id: 5,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 3,
          person_a_id: 6,
          person_b_id: 7,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 4,
          person_a_id: 8,
          person_b_id: 9,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
      ],
    };

    // Add parents (10 & 11) and a sibling (12) of shared ancestor 8.
    data.people.push(
      { ...makePerson(10, "GGGF"), birth_date: null, gender: "male" as const },
      {
        ...makePerson(11, "GGGM"),
        birth_date: null,
        gender: "female" as const,
      },
      {
        ...makePerson(12, "GGUncle"),
        birth_date: null,
        gender: "male" as const,
      },
    );
    data.parent_child.push(
      {
        parent_id: 10,
        child_id: 8,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 11,
        child_id: 8,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 10,
        child_id: 12,
        type: "biological" as const,
        created_by: "user" as const,
      },
      {
        parent_id: 11,
        child_id: 12,
        type: "biological" as const,
        created_by: "user" as const,
      },
    );
    data.partnerships.push({
      id: 5,
      person_a_id: 10,
      person_b_id: 11,
      type: "married" as const,
      created_by: "user" as const,
      start_date: null,
      end_date: null,
    });

    // While 8's parents are collapsed, only the canonical copy offers parents/siblings expanders.
    let state = createInitialTreeViewState(data, 1);
    const collapsed = computeTreeLayout(data, state);
    const collapsedCopiesOf8 = collapsed.nodesByPersonId.get(8) ?? [];
    expect(collapsedCopiesOf8.length).toBe(2);
    expect(collapsedCopiesOf8[0].expanders.parents?.expanded).toBe(false);
    expect(collapsedCopiesOf8[0].expanders.siblings?.expanded).toBe(false);
    expect(collapsedCopiesOf8[1].expanders.parents).toBeUndefined();
    expect(collapsedCopiesOf8[1].expanders.siblings).toBeUndefined();

    // Expanding 8's parents (which also opens siblings) draws upper ancestors (10 & 11)
    // and sibling (12) once under the canonical copy, never floating disconnected beside the second copy.
    state = toggleNodeSiblings(state, 5, 2);
    state = toggleNodeSiblings(state, 7, 2);
    state = toggleNodeParents(state, 8, 3);
    const layout = computeTreeLayout(data, state);

    const copiesOf8 = layout.nodesByPersonId.get(8) ?? [];
    expect(copiesOf8.length).toBe(2);
    expect(copiesOf8.every((n) => n.duplicateCount === 2)).toBe(true);
    expect(layout.nodesByPersonId.get(9)?.length).toBe(2);
    expect(layout.nodesByPersonId.get(10)?.length).toBe(1);
    expect(layout.nodesByPersonId.get(11)?.length).toBe(1);
    expect(layout.nodesByPersonId.get(12)?.length).toBe(1);
    expect(copiesOf8[0].expanders.parents?.expanded).toBe(true);
    expect(copiesOf8[0].expanders.siblings?.expanded).toBe(true);
    expect(copiesOf8[1].expanders.parents).toBeUndefined();
    expect(copiesOf8[1].expanders.siblings).toBeUndefined();

    const upperBus = layout.familyBuses.find(
      (b) => b.parentIds.includes(10) && b.parentIds.includes(11),
    );
    expect(upperBus?.drops.map((d) => d.childId).sort((a, b) => a - b)).toEqual(
      [8, 12],
    );
    assertNoOverlaps(layout);
  });

  test("shows a person in both places when two branches marry into each other", () => {
    const mk = (id: number, first: string, gender: "male" | "female") => ({
      ...makePerson(id, first),
      gender,
    });
    const pc = (parent_id: number, child_id: number) => ({
      parent_id,
      child_id,
      type: "biological" as const,
      created_by: "user" as const,
    });
    const mar = (id: number, person_a_id: number, person_b_id: number) => ({
      id,
      person_a_id,
      person_b_id,
      type: "married" as const,
      created_by: "user" as const,
      start_date: null,
      end_date: null,
    });

    // Focus (1) -> Tom Baker (2) + Ann Carter (3)
    // Ed Baker (10) + Rose Kline (11) -> Tom (2), Nora (12), Pete (13), Sam (14)
    // Mae Carter (20) + Joe Hill (21) -> Ann (3), Lucy Hill (22), Carl Hill (23)
    // Sam Baker (14) married Lucy Hill (22)
    const data = {
      people: [
        mk(1, "Focus", "male"),
        mk(2, "Tom Baker", "male"),
        mk(3, "Ann Carter", "female"),
        mk(10, "Ed Baker", "male"),
        mk(11, "Rose Kline", "female"),
        mk(12, "Nora Baker", "female"),
        mk(13, "Pete Baker", "male"),
        mk(14, "Sam Baker", "male"),
        mk(20, "Mae Carter", "female"),
        mk(21, "Joe Hill", "male"),
        mk(22, "Lucy Hill", "female"),
        mk(23, "Carl Hill", "male"),
      ],
      parent_child: [
        pc(2, 1),
        pc(3, 1),
        pc(10, 2),
        pc(11, 2),
        pc(10, 12),
        pc(11, 12),
        pc(10, 13),
        pc(11, 13),
        pc(10, 14),
        pc(11, 14),
        pc(20, 3),
        pc(21, 3),
        pc(20, 22),
        pc(21, 22),
        pc(20, 23),
        pc(21, 23),
      ],
      partnerships: [
        mar(1, 2, 3),
        mar(2, 10, 11),
        mar(3, 20, 21),
        mar(4, 14, 22),
      ],
      self_id: null,
    };

    const state = createInitialTreeViewState(data, 1);
    const layout = computeTreeLayout(data, state);

    // Sam Baker (14) appears both in the Baker sibling row and beside Lucy Hill
    const samCopies = layout.nodesByPersonId.get(14) ?? [];
    expect(samCopies.length).toBe(2);
    expect(samCopies.every((n) => n.duplicateCount === 2)).toBe(true);
    expect(samCopies.some((n) => n.role === "sibling")).toBe(true);
    expect(samCopies.some((n) => n.role === "spouse")).toBe(true);

    // All 4 Baker children are connected to Ed + Rose's family bus
    const bakerBus = layout.familyBuses.find(
      (b) => b.parentIds.includes(10) && b.parentIds.includes(11),
    );
    expect(bakerBus?.drops.map((d) => d.childId).sort((a, b) => a - b)).toEqual(
      [2, 12, 13, 14],
    );
    assertNoOverlaps(layout);

    // Expanding a shared child (30) and their child (31) keeps 30 visible under
    // both Sam and Lucy while expanding 31 only once.
    data.people.push(
      mk(30, "Baby Baker", "male"),
      mk(31, "Grandkid", "female"),
    );
    data.parent_child.push(pc(14, 30), pc(22, 30), pc(30, 31));
    let withKids = toggleNodeChildren(state, 14, 1);
    withKids = toggleNodeChildren(withKids, 22, 1);
    withKids = toggleNodeChildren(withKids, 30, 0);
    const kidsLayout = computeTreeLayout(data, withKids);
    expect(kidsLayout.nodesByPersonId.get(30)?.length).toBe(2);
    expect(kidsLayout.nodesByPersonId.get(31)?.length).toBe(1);
    assertNoOverlaps(kidsLayout);
  });

  test("terminates cleanly on cyclic parent-child data", () => {
    const data = {
      people: [makePerson(1, "Alpha"), makePerson(2, "Beta")],
      parent_child: [
        {
          parent_id: 2,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 1,
          child_id: 2,
          type: "biological" as const,
          created_by: "user" as const,
        },
      ],
      partnerships: [],
      self_id: null,
    };
    const state = toggleNodeChildren(
      createInitialTreeViewState(data, 1),
      2,
      -1,
    );
    const layout = computeTreeLayout(data, state);
    expect(layout.nodes.length).toBeGreaterThan(0);
    assertNoOverlaps(layout);
  });

  test("adds extra horizontal clearance when adjacent nodes have facing sibling expanders", () => {
    const mk = (id: number, first: string, gender: "male" | "female") => ({
      ...makePerson(id, first),
      gender,
    });

    // Focus (1) -> Father (2) + Mother (3)
    // Father (2) -> PGF (4) + PGM (5)  [PGM (5) is parent-right => right sibling expander]
    // Mother (3) -> MGF (6) + MGM (7)  [MGF (6) is parent-left => left sibling expander]
    // Give PGM (5) a sibling (8) and MGF (6) a sibling (9), both collapsed, so 5 and 6 sit adjacent with facing expanders.
    const baseData = {
      people: [
        mk(1, "Focus", "male"),
        mk(2, "Father", "male"),
        mk(3, "Mother", "female"),
        mk(4, "PGF", "male"),
        mk(5, "PGM", "female"),
        mk(6, "MGF", "male"),
        mk(7, "MGM", "female"),
        mk(10, "PGM_Dad", "male"),
        mk(11, "MGF_Dad", "male"),
      ],
      parent_child: [
        {
          parent_id: 2,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 3,
          child_id: 1,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 4,
          child_id: 2,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 5,
          child_id: 2,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 6,
          child_id: 3,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 7,
          child_id: 3,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 10,
          child_id: 5,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 11,
          child_id: 6,
          type: "biological" as const,
          created_by: "user" as const,
        },
      ],
      self_id: null,
      partnerships: [
        {
          id: 1,
          person_a_id: 2,
          person_b_id: 3,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 2,
          person_a_id: 4,
          person_b_id: 5,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
        {
          id: 3,
          person_a_id: 6,
          person_b_id: 7,
          type: "married" as const,
          created_by: "user" as const,
          start_date: null,
          end_date: null,
        },
      ],
    };

    const withSibsData = {
      ...baseData,
      people: [
        ...baseData.people,
        mk(8, "PGM_Sib", "female"),
        mk(9, "MGF_Sib", "male"),
      ],
      parent_child: [
        ...baseData.parent_child,
        {
          parent_id: 10,
          child_id: 8,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 11,
          child_id: 9,
          type: "biological" as const,
          created_by: "user" as const,
        },
      ],
    };

    const withoutFacing = computeTreeLayout(
      baseData,
      createInitialTreeViewState(baseData, 1),
    );
    const withFacing = computeTreeLayout(
      withSibsData,
      createInitialTreeViewState(withSibsData, 1),
    );

    const gapWithout =
      (withoutFacing.positions.get(6)?.x ?? 0) -
      (withoutFacing.positions.get(5)?.x ?? 0) -
      NODE_WIDTH;
    const gapWith =
      (withFacing.positions.get(6)?.x ?? 0) -
      (withFacing.positions.get(5)?.x ?? 0) -
      NODE_WIDTH;

    expect(gapWith).toBeGreaterThanOrEqual(gapWithout + 20);
    assertNoOverlaps(withFacing);
  });

  test("widens generation vertical spacing dynamically when multiple bus rails overlap", () => {
    // 3 overlapping buses in gen 1 -> gen 0 (focus with 3 partners having interleaved children,
    // or focus + parents where 3 couples in gen 1 connect down to children in gen 0 spanning overlapping x ranges)
    const mk = (id: number, first: string, gender: "male" | "female") => ({
      ...makePerson(id, first),
      gender,
    });

    // Focus (1) has 4 spouses (2, 3, 4, 5) all visible;
    // SpouseA has 4 children on the left, pushing SpouseB/C/D's children right of their origins
    // so all 3 of their horizontal bus rails cross x=0 simultaneously (3 lanes).
    const data = {
      people: [
        mk(1, "Focus", "male"),
        mk(2, "SpouseA", "female"),
        mk(3, "SpouseB", "female"),
        mk(4, "SpouseC", "female"),
        mk(5, "SpouseD", "female"),
        mk(11, "ChildA1", "male"),
        mk(12, "ChildA2", "male"),
        mk(13, "ChildA3", "female"),
        mk(14, "ChildA4", "female"),
        mk(15, "ChildB", "male"),
        mk(16, "ChildC", "male"),
        mk(17, "ChildD", "male"),
      ],
      parent_child: [
        {
          parent_id: 1,
          child_id: 11,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 2,
          child_id: 11,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 1,
          child_id: 12,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 2,
          child_id: 12,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 1,
          child_id: 13,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 2,
          child_id: 13,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 1,
          child_id: 14,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 2,
          child_id: 14,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 1,
          child_id: 15,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 3,
          child_id: 15,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 1,
          child_id: 16,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 4,
          child_id: 16,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 1,
          child_id: 17,
          type: "biological" as const,
          created_by: "user" as const,
        },
        {
          parent_id: 5,
          child_id: 17,
          type: "biological" as const,
          created_by: "user" as const,
        },
      ],
      self_id: null,
      partnerships: [
        {
          id: 1,
          person_a_id: 1,
          person_b_id: 2,
          type: "married" as const,
          created_by: "user" as const,
          start_date: "1990",
          end_date: null,
        },
        {
          id: 2,
          person_a_id: 1,
          person_b_id: 3,
          type: "married" as const,
          created_by: "user" as const,
          start_date: "1995",
          end_date: null,
        },
        {
          id: 3,
          person_a_id: 1,
          person_b_id: 4,
          type: "married" as const,
          created_by: "user" as const,
          start_date: "2000",
          end_date: null,
        },
        {
          id: 4,
          person_a_id: 1,
          person_b_id: 5,
          type: "married" as const,
          created_by: "user" as const,
          start_date: "2005",
          end_date: null,
        },
      ],
    };

    const state = {
      ...createInitialTreeViewState(data, 1),
      visibleSpouses: new Map([[1, [2, 3, 4, 5]]]),
    };
    const layout = computeTreeLayout(data, state);
    const focusY = layout.positions.get(1)?.y ?? 0;
    const childY = layout.positions.get(11)?.y ?? 0;
    const verticalGap = childY - focusY - NODE_HEIGHT;

    // 3 overlapping lanes need at least 26*2 + 2*14 = 80px (> default 72px)
    expect(verticalGap).toBeGreaterThan(72);
    assertNoOverlaps(layout);
  });

  test("generates rounded SVG paths for family buses and supports viewport zoom/culling math", () => {
    const bus = {
      missing: false,
      id: "bus-1",
      originX: 0,
      originY: 0,
      railY: 40,
      railMinX: -100,
      railMaxX: 100,
      parentIds: [1, 2],
      drops: [
        {
          childId: 3,
          childKey: "C3",
          x: -100,
          topY: 80,
          type: "biological" as const,
        },
        {
          childId: 4,
          childKey: "C4",
          x: 0,
          topY: 80,
          type: "biological" as const,
        },
        {
          childId: 5,
          childKey: "C5",
          x: 100,
          topY: 80,
          type: "adoptive" as const,
        },
      ],
    };
    const geom = buildBusPaths(bus);
    expect(geom.railPath).toBe("M -92 40 H 92");
    expect(geom.dropPaths[0].d).toContain("Q -100 40 -100 48");
    expect(geom.dropPaths[1].d).toBe("M 0 40 V 80");
    expect(geom.dropPaths[2].d).toContain("Q 100 40 100 48");

    // Proportional wheel zoom keeps cursor world-point anchored
    const startCam = { x: 100, y: 50, scale: 1 };
    const cursor = { x: 300, y: 200 };
    const smallStep = applyWheelZoom(startCam, cursor, -20, 0);
    const largeStep = applyWheelZoom(startCam, cursor, -120, 0);
    expect(smallStep.scale).toBeGreaterThan(1);
    expect(largeStep.scale).toBeGreaterThan(smallStep.scale);
    const worldBeforeX = (cursor.x - startCam.x) / startCam.scale;
    const worldAfterX = (cursor.x - largeStep.x) / largeStep.scale;
    expect(Math.abs(worldBeforeX - worldAfterX)).toBeLessThan(1e-6);

    // Pinch zoom doubles scale when finger distance doubles and preserves midpoint
    const pinched = applyPinchZoom(
      { x: 0, y: 0, scale: 1 },
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 50, y: 100 },
      { x: 250, y: 100 },
    );
    expect(pinched.scale).toBeCloseTo(2, 5);
    expect(pinched.x).toBeCloseTo(-150, 5);

    // Zoom-adaptive strokes grow when zoomed out
    const zoomedOut = getConnectorStrokeWidths(0.3);
    const normal = getConnectorStrokeWidths(1);
    expect(zoomedOut.bus).toBeGreaterThan(normal.bus);

    // Viewport culling filters far off-screen nodes while retaining selected node
    const data = buildFiveGenTree();
    const layout = computeTreeLayout(data, createInitialTreeViewState(data, 1));
    const farSelectedId = layout.nodes[layout.nodes.length - 1].personId;
    const culled = getVisibleNodes(
      layout.nodes,
      { x: 0, y: 0, scale: 1 },
      { width: 200, height: 200 },
      farSelectedId,
      0,
    );
    expect(culled.length).toBeLessThan(layout.nodes.length);
    expect(culled.some((n) => n.personId === farSelectedId)).toBe(true);
  });
});

describe("person inspector", () => {
  type Profile = Parameters<typeof buildLifeStory>[0];
  type Relative = Profile["partners"][number];
  type ProfileFact = Profile["facts"][number];

  let nextId = 100;
  const base = {
    slug: "sample",
    last_name: null,
    birth_date: null,
    death_date: null,
    bio: null,
    photo_path: null,
    gender: null,
    external_id: null,
    created_by: "user" as const,
  };
  const relative = (
    first_name: string,
    relation_type: string,
    rest: Partial<Relative> = {},
  ): Relative => ({
    ...base,
    id: nextId++,
    first_name,
    relation_type,
    ...rest,
  });
  const fact = (
    type: string,
    value: string,
    rest: Partial<ProfileFact> = {},
  ): ProfileFact => ({
    id: nextId++,
    person_id: 1,
    type,
    value,
    date: null,
    place: null,
    confidence: "verified",
    created_by: "user",
    notes: [],
    ...rest,
  });
  const profile = (
    rest: Omit<Partial<Profile>, "person"> & {
      person?: Partial<Profile["person"]>;
    } = {},
  ): Profile => ({
    parents: [],
    children: [],
    partners: [],
    siblings: [],
    facts: [],
    notes: [],
    research_briefs: [],
    ...rest,
    person: { ...base, id: 1, first_name: "Ada", ...rest.person },
  });
  const titles = (events: ReturnType<typeof buildLifeStory>["dated"]) =>
    events.map((e) => [e.title, e.person?.name].filter(Boolean).join(" "));

  test("tells one life from facts, marriages and children in order", () => {
    const { dated, undated } = buildLifeStory(
      profile({
        person: { birth_date: "1900-06-01", death_date: "1971" },
        partners: [
          relative("Ben", "married", { start_date: "1925-03-02" }),
          relative("Cy", "partner", { start_date: "1950" }),
          relative("Dov", "married"),
        ],
        children: [
          relative("Eve", "biological", {
            birth_date: "1971-02-01",
            gender: "female",
          }),
          relative("Flo", "step", { birth_date: "1920" }),
          relative("Gus", "biological"),
        ],
        facts: [
          fact("burial", "Mount Hope"),
          fact("occupation", "Baker"),
          fact("birth", "Rome", { place: "Rome" }),
          fact("marriage", "License index", { date: "1925" }),
          fact("aka", "Adele"),
        ],
      }),
    );
    // Neither the marriage nor the birth and death appear twice.
    expect(titles(dated)).toEqual([
      "Birth",
      "Married Ben",
      "Partner of Cy",
      "Daughter born Eve",
      "Death",
      "Burial",
    ]);
    expect(dated[0].date).toBe("1900-06-01");
    expect(dated[2].age).toBe("50");
    expect(dated[3].person?.slug).toBe("sample");
    expect(titles(undated)).toEqual(["Occupation"]);

    const withAliases = buildLifeStory(
      profile({
        person: { birth_date: "1900-06-01" },
        facts: [
          fact("birth", "1901 record", { date: "1901" }),
          fact("aka", "Adele"),
        ],
      }),
      { includeAliases: true },
    );
    expect(withAliases.dated.map((e) => `${e.title}:${e.date}`)).toEqual([
      "Birth:1900-06-01",
      "Birth:1901",
    ]);
    expect(titles(withAliases.undated)).toEqual(["Aka"]);
  });

  test("does not guess which marriage a fact is about", () => {
    const { dated } = buildLifeStory(
      profile({
        partners: [
          relative("Ben", "married", { start_date: "1925" }),
          relative("Cy", "married", { start_date: "1940" }),
        ],
        facts: [fact("marriage", "Rome", { date: "1933" })],
      }),
    );
    expect(titles(dated)).toEqual(["Married Ben", "Marriage", "Married Cy"]);
  });

  test("tells a divorce after the marriage it ended", () => {
    const { dated } = buildLifeStory(
      profile({
        partners: [
          relative("Ben", "divorced", {
            start_date: "1925",
            end_date: "1931-04",
          }),
          relative("Cy", "divorced", { start_date: "1940" }),
        ],
        facts: [fact("marriage", "Rome", { date: "1925" })],
      }),
    );
    expect(titles(dated)).toEqual([
      "Married Ben",
      "Divorced Ben",
      "Married Cy",
    ]);
  });

  test("shows a place that the value repeats only once", () => {
    const details = (value: string, place: string | null) =>
      buildLifeStory(profile({ facts: [fact("residence", value, { place })] }))
        .undated[0].details;
    expect(details("Bronx, NY", "Bronx, NY")).toEqual(["Bronx, NY"]);
    expect(details("Bronx, NY — (1991-2020)", "Bronx, NY")).toEqual([
      "Bronx, NY",
      "(1991-2020)",
    ]);
    expect(details("1930 Census", "Bronx, NY")).toEqual([
      "1930 Census",
      "Bronx, NY",
    ]);
    expect(details("Yorkshire", "York")).toEqual(["Yorkshire", "York"]);
    expect(details("Residence", null)).toEqual([]);
  });

  test("lists what is missing without assuming anyone has died", () => {
    expect(findGaps(profile(), 2026)).toEqual(["birth", "parents"]);
    const mother = relative("Mo", "biological");
    const born = (birth_date: string) =>
      profile({ person: { birth_date }, parents: [mother] });
    expect(findGaps(born("1980"), 2026)).toEqual(["parent"]);
    expect(findGaps(born("1880"), 2026)).toEqual(["death", "parent"]);
    expect(getAliases(profile({ facts: [fact("aka", "Adele")] }))).toEqual([
      "Adele",
    ]);
  });

  test("the camera only moves for cards that are hidden", () => {
    const viewport = { width: 1400, height: 800 };
    const insets = { top: 80, right: 430, bottom: 80, left: 20 };
    const camera = { x: 0, y: 0, scale: 1 };
    const pan = (x: number, y: number) =>
      panCardIntoView(camera, viewport, { x, y }, insets);

    expect(pan(500, 400)).toBe(camera);
    // Under the panel: moves left until the card just clears it, no further.
    expect(pan(1200, 400)).toEqual({
      x: 970 - (1200 + NODE_WIDTH / 2),
      y: 0,
      scale: 1,
    });
    expect(pan(500, 0).y).toBe(80 + NODE_HEIGHT / 2);
  });
});

describe("relationship to me", () => {
  const ME = 1;
  type Data = Parameters<typeof buildTreeGraph>[0];
  type Partnering = Data["partnerships"][number];

  /** Builds a tree from [parents, children] families and couples. */
  function describeIn(
    genders: Record<number, "male" | "female" | null>,
    families: Array<[number[], number[], ("adoptive" | "step")?]>,
    couples: Array<[number, number, Partial<Partnering>?]> = [],
    deaths: Record<number, string> = {},
  ) {
    const people = Object.entries(genders).map(([id, gender]) => ({
      id: Number(id),
      first_name: `P${id}`,
      last_name: null,
      birth_date: null,
      death_date: deaths[Number(id)] ?? null,
      photo_path: null,
      gender,
      fact_count: 0,
      note_count: 0,
    }));
    const parent_child = families.flatMap(([parents, children, type]) =>
      parents.flatMap((parent_id) =>
        children.map((child_id) => ({
          parent_id,
          child_id,
          type: type ?? ("biological" as const),
          created_by: "user" as const,
        })),
      ),
    );
    const partnerships = couples.map(([a, b, rest], i) => ({
      id: i + 1,
      person_a_id: Math.min(a, b),
      person_b_id: Math.max(a, b),
      type: "married" as const,
      created_by: "user" as const,
      start_date: null,
      end_date: null,
      ...rest,
    }));
    const graph = buildTreeGraph({
      people,
      parent_child,
      partnerships,
      self_id: ME,
    });
    return (id: number) => describeRelationship(graph, ME, id);
  }

  test("names blood relatives", () => {
    const of = describeIn(
      {
        1: null,
        2: "male",
        3: "female",
        4: "male",
        5: "male",
        6: "male",
        7: "male",
        10: "female",
        11: "male",
        12: null,
        13: "female",
        14: "male",
        15: "male",
        20: "female",
        21: null,
        22: "male",
        30: "female",
        40: null,
      },
      [
        [
          [2, 3],
          [1, 10],
        ],
        [[4], [2, 11]],
        [[5], [4, 13]],
        [[6], [5]],
        [[7], [6]],
        [[11], [12]],
        [[12], [14]],
        [[13], [15]],
        [[10], [20]],
        [[1], [21]],
        [[21], [22]],
        [[22], [30]],
      ],
    );
    expect(of(ME)).toBeNull();
    expect(of(2)).toBe("father");
    expect(of(4)).toBe("grandfather");
    expect(of(5)).toBe("great-grandfather");
    expect(of(6)).toBe("great-great-grandfather");
    expect(of(7)).toBe("3rd great-grandfather");
    expect(of(10)).toBe("sister");
    expect(of(20)).toBe("niece");
    expect(of(11)).toBe("uncle");
    expect(of(13)).toBe("great-aunt");
    expect(of(12)).toBe("first cousin");
    expect(of(14)).toBe("first cousin once removed");
    expect(of(15)).toBe("first cousin once removed");
    expect(of(21)).toBe("child");
    expect(of(22)).toBe("grandson");
    expect(of(30)).toBe("great-granddaughter");
    expect(of(40)).toBeNull();
  });

  test("only calls siblings half when both have two known parents", () => {
    const genders = { 1: null, 2: "male", 3: "female", 4: "female" } as const;
    const people = { ...genders, 5: "male", 6: "male" } as const;
    const of = describeIn(people, [
      [[2, 3], [1]],
      [[2, 4], [5]],
      [[2], [6]],
    ]);
    expect(of(5)).toBe("half-brother");
    expect(of(6)).toBe("brother");
  });

  test("names relatives by marriage, adoption and step links", () => {
    const of = describeIn(
      {
        1: "male",
        2: "female",
        3: "female",
        4: "male",
        5: "male",
        6: "female",
        7: "male",
        8: "female",
        9: "male",
        10: "female",
        11: "male",
        12: "female",
        13: "male",
      },
      [
        [[3], [2, 4]],
        [[5], [1, 7]],
        [[6], [9]],
        [[13], [5, 11]],
        [[10], [1], "adoptive"],
        [[1], [8], "step"],
      ],
      [
        [1, 2],
        [5, 6],
        [11, 12],
      ],
    );
    expect(of(2)).toBe("wife");
    expect(of(3)).toBe("mother-in-law");
    expect(of(4)).toBe("brother-in-law");
    expect(of(6)).toBe("stepmother");
    expect(of(9)).toBe("stepbrother");
    expect(of(8)).toBe("stepdaughter");
    expect(of(10)).toBe("mother");
    expect(of(12)).toBe("uncle's wife");
  });

  test("tells a separation from being widowed", () => {
    const genders = { 1: null, 2: "female", 3: "female" } as const;
    const ended = [[1, 2, { end_date: "1990-05" }]] as [
      number,
      number,
      Partial<Partnering>,
    ][];
    const family: [number[], number[]][] = [[[3], [2]]];
    const separated = describeIn(genders, family, ended);
    expect(separated(2)).toBe("former wife");
    expect(separated(3)).toBe("former wife's mother");
    const widowed = describeIn(genders, family, ended, { 2: "1990" });
    expect(widowed(2)).toBe("wife");
    expect(widowed(3)).toBe("mother-in-law");
    const divorced = describeIn(genders, family, [
      [1, 2, { type: "divorced" }],
    ]);
    expect(divorced(2)).toBe("former wife");
    expect(divorced(3)).toBe("former wife's mother");
  });

  test("is stored once, and forgotten with the person", async () => {
    const put = (person_id: number | null) =>
      app.request("/api/self", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ person_id }),
      });
    const a = domain.createPerson({ first_name: "Self A" });
    const b = domain.createPerson({ first_name: "Self B" });

    expect(domain.getTreeData().self_id).toBeNull();
    expect((await put(a.id)).status).toBe(200);
    expect((await put(b.id)).status).toBe(200);
    expect(domain.getTreeData().self_id).toBe(b.id);
    expect((await put(999_999)).status).toBe(400);
    domain.deletePerson(b.id);
    expect(domain.getTreeData().self_id).toBeNull();
    await put(a.id);
    await put(null);
    expect(domain.getTreeData().self_id).toBeNull();
    domain.deletePerson(a.id);
  });
});

describe("dates", () => {
  test("accepts natural dates, keeps approximation, rejects impossible ones", () => {
    const accepted: Array<[string, string, string]> = [
      ["1950", "1950", "1950"],
      ["june 1950", "1950-06", "June 1950"],
      ["12 Jun 1950", "1950-06-12", "June 12, 1950"],
      ["June 12, 1950", "1950-06-12", "June 12, 1950"],
      ["12 Jun 1950~", "1950-06-12~", "about June 12, 1950"],
      ["about 1890", "1890~", "about 1890"],
      ["c1890", "1890~", "about 1890"],
      ["1890~", "1890~", "about 1890"],
      ["2000-02-29", "2000-02-29", "February 29, 2000"],
    ];
    for (const [input, stored, shown] of accepted) {
      expect(parseDateInput(input)).toBe(stored);
      expect(formatDate(stored)).toBe(shown);
      expect(parseDateInput(shown)).toBe(stored);
      expect(parseDateInput(formatDate(stored, "short"))).toBe(stored);
    }
    expect(formatDate("1908-03-16", "short")).toBe("Mar 16, 1908");
    for (const bad of [
      "1950-13",
      "1950-02-31",
      "1900-02-29",
      "31 Apr 1950",
      "before yesterday",
      "1950-1955",
      "unknown",
    ]) {
      expect(parseDateInput(bad)).toBeNull();
    }
  });
});

const postJson = (path: string, body: unknown, method = "POST") =>
  app.request(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

describe("relatives", () => {
  test("creates and links in one step, or saves nothing", async () => {
    const mum = domain.createPerson({ first_name: "Mum" });
    const dad = domain.createPerson({ first_name: "Dad" });
    const added = await postJson(`/api/people/${mum.id}/relatives`, {
      relation: "child",
      person: { first_name: "Kid" },
      other_parent_id: dad.id,
    });
    expect(added.status).toBe(201);
    const kid = (await added.json()) as { id: number };
    expect(
      domain
        .getParentsOf(kid.id)
        .map((p) => p.id)
        .sort(),
    ).toEqual([mum.id, dad.id].sort());

    const sibling = domain.addRelative(kid.id, {
      relation: "sibling",
      person: { first_name: "Sib" },
    });
    expect(domain.getParentsOf(sibling.id)).toEqual([]);
    expect(domain.getParentsOf(kid.id).map((p) => p.relation_type)).toEqual([
      "biological",
      "biological",
    ]);
    expect(domain.getSiblingsOf(sibling.id)).toMatchObject([
      { id: kid.id, link_created_by: "user" },
    ]);

    const before = domain.listPeople().length;
    const failed = await postJson(`/api/people/${mum.id}/relatives`, {
      relation: "child",
      person: { first_name: "Rolled back" },
      other_parent_id: 999999,
    });
    expect(failed.status).toBe(400);
    expect(domain.listPeople()).toHaveLength(before);
  });

  test("adding a known child keeps how the other parent is related", () => {
    const mum = domain.createPerson({ first_name: "Adoptive mum" });
    const dad = domain.createPerson({ first_name: "Dad" });
    const kid = domain.createPerson({ first_name: "Kid" });
    domain.addParentChild(mum.id, kid.id, "adoptive", "agent");
    domain.addRelative(dad.id, {
      relation: "child",
      person_id: kid.id,
      parent_type: "biological",
      other_parent_id: mum.id,
    });
    expect(
      domain
        .getParentsOf(kid.id)
        .map((p) => [p.first_name, p.relation_type, p.link_created_by]),
    ).toEqual([
      ["Adoptive mum", "adoptive", "agent"],
      ["Dad", "biological", "user"],
    ]);
  });

  test("direct siblings need no parents; shared parents still imply siblings after unlink", async () => {
    const first = domain.createPerson({ first_name: "First sibling" });
    const added = await postJson(`/api/people/${first.id}/relatives`, {
      relation: "sibling",
      person: { first_name: "Second sibling" },
    });
    expect(added.status).toBe(201);
    const second = (await added.json()) as { id: number };
    expect(domain.getParentsOf(first.id)).toEqual([]);
    expect(domain.getParentsOf(second.id)).toEqual([]);
    expect(() => domain.addSibling(first.id, first.id)).toThrow(/own sibling/);
    domain.addSibling(second.id, first.id, "agent");
    expect(() =>
      domain.removeAgentLink(first.id, second.id, "sibling"),
    ).toThrow(/user/);
    const parent = domain.createPerson({ first_name: "Shared parent" });
    domain.addParentChild(parent.id, first.id);
    domain.addParentChild(parent.id, second.id);
    expect(domain.getPersonProfile(first.id)?.siblings).toMatchObject([
      { id: second.id, link_created_by: "user" },
    ]);
    const removed = await app.request(
      `/api/people/${second.id}/siblings/${first.id}`,
      { method: "DELETE" },
    );
    expect(removed.status).toBe(200);
    expect(domain.getSiblingsOf(first.id)).toMatchObject([
      { id: second.id, link_created_by: null },
    ]);
    const note = domain.addNote({ body: "May be siblings" });
    expect(
      (
        await postJson("/api/relationship-notes", {
          person_id: first.id,
          relative_id: second.id,
          relation: "sibling",
          note_id: note.id,
        })
      ).status,
    ).toBe(400);
    expect(domain.getChildrenOf(parent.id)).toHaveLength(2);
  });

  test("a sibling can share all the person's parents, whatever the type", async () => {
    const [kid, mum, dad, half] = ["Kid", "Mum", "Dad", "Half"].map(
      (first_name) => domain.createPerson({ first_name }),
    );
    const add = (body: object) =>
      postJson(`/api/people/${kid.id}/relatives`, {
        relation: "sibling",
        same_parents: true,
        ...body,
      });
    const before = domain.listPeople().length;
    const orphan = await add({ person: { first_name: "Nobody" } });
    expect(orphan.status).toBe(400);
    expect(await orphan.text()).toContain("Add a parent first");
    expect(domain.listPeople()).toHaveLength(before);

    domain.addParentChild(mum.id, kid.id);
    domain.addParentChild(dad.id, kid.id, "adoptive");
    const types = (id: number) =>
      Object.fromEntries(
        domain.getParentsOf(id).map((p) => [p.first_name, p.relation_type]),
      );
    const added = await add({ person: { first_name: "Sib" } });
    const sibling = (await added.json()) as { id: number };
    expect(types(sibling.id)).toEqual({ Mum: "biological", Dad: "adoptive" });
    expect(
      domain.getSiblingsOf(kid.id).find((s) => s.id === sibling.id),
    ).toMatchObject({ link_created_by: null });

    // A parent they already share keeps its own type.
    domain.addParentChild(mum.id, half.id, "step");
    expect((await add({ person_id: half.id })).status).toBe(201);
    expect(types(half.id)).toEqual({ Mum: "step", Dad: "adoptive" });
  });

  test("editing a parent type preserves evidence and rejects stale changes", async () => {
    const parent = domain.createPerson({ first_name: "Parent" });
    const child = domain.createPerson({ first_name: "Child" });
    domain.addParentChild(parent.id, child.id, "unspecified", "agent");
    const note = domain.addNote({ body: "Family account" });
    await postJson("/api/relationship-notes", {
      person_id: child.id,
      relative_id: parent.id,
      relation: "parent",
      note_id: note.id,
    });
    const edit = (expected: string, type: string) =>
      app.request(`/api/people/${child.id}/parents/${parent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expected, type }),
      });
    expect((await edit("unspecified", "biological")).ok).toBe(true);
    expect((await edit("unspecified", "step")).ok).toBe(false);
    expect((await edit("biological", "invalid")).ok).toBe(false);
    expect(domain.getPersonProfile(parent.id)?.children[0]).toMatchObject({
      relation_type: "biological",
      link_created_by: "agent",
      evidence: [{ id: note.id }],
    });
    expect((await edit("biological", "unspecified")).ok).toBe(true);
    expect(domain.getPersonProfile(child.id)?.parents[0]).toMatchObject({
      relation_type: "unspecified",
      evidence: [{ id: note.id }],
    });
  });

  test("editing a partnership changes its type and dates, keeps evidence and rejects stale changes", async () => {
    const a = domain.createPerson({ first_name: "A" });
    const b = domain.createPerson({ first_name: "B" });
    const { id } = domain.addPartnership(
      a.id,
      b.id,
      "partner",
      "1950",
      null,
      "agent",
    );
    const note = domain.addNote({ body: "Divorce decree" });
    domain.linkNoteToRelationship({
      person_id: a.id,
      relative_id: b.id,
      relation: "partner",
      note_id: note.id,
    });
    const before = { type: "partner", start_date: "1950", end_date: null };
    const edit = (expected: object, next: object) =>
      app.request(`/api/people/${b.id}/partners/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expected, ...next }),
      });
    const after = { type: "married", start_date: "", end_date: "June 1972" };
    expect((await edit(before, { ...after, end_date: "someday" })).ok).toBe(
      false,
    );
    expect((await edit(before, { ...after, type: "invalid" })).ok).toBe(false);
    expect((await edit(before, after)).ok).toBe(true);
    expect((await edit(before, after)).ok).toBe(false);
    const married = { type: "married", start_date: null, end_date: "1972-06" };
    expect((await edit(married, { ...married, type: "divorced" })).ok).toBe(
      true,
    );
    expect(domain.getPersonProfile(a.id)?.partners).toMatchObject([
      {
        partnership_id: id,
        relation_type: "divorced",
        start_date: null,
        end_date: "1972-06",
        link_created_by: "agent",
        evidence: [{ id: note.id }],
      },
    ]);
  });

  test("relationship evidence belongs to existing links, appears from either side and cascades on removal", async () => {
    const [parent, kid, partner] = ["Parent", "Child", "Partner"].map(
      (first_name) => domain.createPerson({ first_name }),
    );
    const note = domain.addNote({
      title: "Register",
      body: "Unclear handwriting",
      category: "source",
    });
    const input = {
      person_id: kid.id,
      relative_id: parent.id,
      relation: "parent",
      note_id: note.id,
      explanation: "  May be adoptive  ",
    };
    const link = (body: unknown) => postJson("/api/relationship-notes", body);
    expect((await link(input)).status).toBe(400);
    expect(domain.getParentsOf(kid.id)).toEqual([]);
    domain.addParentChild(parent.id, kid.id);
    expect((await link({ ...input, note_id: 999999 })).status).toBe(400);
    expect((await link({ ...input, relation: "child" })).status).toBe(400);
    expect((await link(input)).status).toBe(201);
    expect((await link(input)).status).toBe(201);
    expect(
      (await link({ ...input, explanation: "Definitely biological" })).status,
    ).toBe(400);
    domain.addParentChild(parent.id, kid.id, "adoptive");
    domain.addParentChild(parent.id, kid.id);
    const profile = domain.getPersonProfile(kid.id);
    expect(profile?.parents).toMatchObject([
      {
        relation_type: "adoptive",
        evidence: [
          {
            id: note.id,
            title: "Register",
            category: "source",
            explanation: "May be adoptive",
          },
        ],
      },
    ]);
    expect(profile?.notes).toEqual([]);
    expect(domain.getPersonProfile(parent.id)?.children[0].evidence).toEqual(
      profile?.parents[0].evidence,
    );
    const partnership = domain.addPartnership(parent.id, partner.id);
    const partnerLink = {
      person_id: partner.id,
      relative_id: parent.id,
      relation: "partner",
      note_id: note.id,
    };
    expect((await link(partnerLink)).status).toBe(201);
    const evidence = domain.getPersonProfile(parent.id)?.partners[0].evidence;
    expect(evidence).toMatchObject([{ id: note.id, explanation: null }]);
    expect(
      (
        await app.request(`/api/relationship-notes/${evidence?.[0].link_id}`, {
          method: "DELETE",
        })
      ).status,
    ).toBe(200);
    expect(domain.getPartnersOf(partner.id)).toMatchObject([
      { id: parent.id, partnership_id: partnership.id },
    ]);
    expect(domain.getPersonProfile(partner.id)?.partners[0].evidence).toEqual(
      [],
    );
    expect((await link(partnerLink)).status).toBe(201);
    domain.removePartnership(partnership.id);
    domain.addPartnership(parent.id, partner.id);
    expect(domain.getPersonProfile(parent.id)?.partners[0].evidence).toEqual(
      [],
    );
    domain.removeParentChild(parent.id, kid.id);
    domain.addParentChild(parent.id, kid.id);
    expect(domain.getPersonProfile(kid.id)?.parents[0].evidence).toEqual([]);
    const { relationshipNoteForUndo } = await import(
      "./client/pages/profile/ProfileFamilyColumn"
    );
    const relative = profile?.parents[0];
    const citation = relative?.evidence?.[0];
    if (!relative || !citation) throw new Error("Missing original citation");
    const undo = relationshipNoteForUndo(kid.id, relative, "parent", citation);
    expect((await link(undo)).status).toBe(201);
    expect(domain.getPersonProfile(kid.id)?.parents[0].evidence).toMatchObject([
      { id: note.id, explanation: "May be adoptive" },
    ]);
    domain.deleteNote(note.id);
    expect(domain.getPersonProfile(kid.id)?.parents[0].evidence).toEqual([]);
  });

  test("family profile leaves evidence to the notes; the forms start from the usual answers", async () => {
    const { createElement: el } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { MemoryRouter } = await import("react-router-dom");
    const { QueryClient, QueryClientProvider } = await import(
      "@tanstack/react-query"
    );
    const { ProfileFamilyColumn } = await import(
      "./client/pages/profile/ProfileFamilyColumn"
    );
    const { AddRelativeDialog } = await import(
      "./client/components/AddRelativeDialog"
    );
    const person = domain.createPerson({ first_name: "Subject" });
    domain.addRelative(person.id, {
      relation: "partner",
      person: { first_name: "Partner" },
    });
    const sibling = domain.addRelative(person.id, {
      relation: "sibling",
      person: { first_name: "Sibling" },
    });
    await Bun.write(join(tempDir, "uploads", "register-copy.pdf"), "register");
    const note = domain.addNote(
      {
        title: "Family register",
        body: "Siblings listed",
      },
      [{ file_path: "register-copy.pdf", original_name: "Register.pdf" }],
    );
    domain.linkNoteToRelationship({
      person_id: person.id,
      relative_id: sibling.id,
      relation: "sibling",
      note_id: note.id,
      explanation: "No parents named",
    });
    const profile = domain.getPersonProfile(person.id);
    if (!profile) throw new Error("No profile");
    const render = (child: ReturnType<typeof el>) =>
      renderToStaticMarkup(
        el(
          QueryClientProvider,
          { client: new QueryClient() },
          el(MemoryRouter, {}, child),
        ),
      );
    const family = render(
      el(ProfileFamilyColumn, { profile, onAddRelative: () => {} }),
    );
    expect(family).toContain("Sibling");
    expect(family).not.toContain("direct link");
    expect(family).not.toContain("shared parent");
    expect(family).not.toContain("Family register");
    expect(family).not.toContain("No parents named");
    const dialog = (relation: "child" | "sibling") =>
      render(el(AddRelativeDialog, { profile, relation, onClose: () => {} }));
    expect(dialog("sibling")).toContain("New person");
    expect(dialog("sibling")).not.toContain("Same parents");
    const child = dialog("child");
    expect(child).toMatch(
      /aria-label="Relationship"[^>]*aria-haspopup="listbox"[^>]*>.*?Biological<\/span>/,
    );
    expect(child).toMatch(
      /aria-label="Other parent"[^>]*aria-haspopup="listbox"[^>]*>.*?Not known \/ not listed<\/span>/,
    );
  });

  test("rejects parent cycles", () => {
    const [a, b, c] = ["A", "B", "C"].map((first_name) =>
      domain.createPerson({ first_name }),
    );
    domain.addParentChild(a.id, b.id);
    domain.addParentChild(b.id, c.id);
    expect(() => domain.addParentChild(c.id, a.id)).toThrow(/own ancestor/);
    domain.addParentChild(a.id, b.id, "adoptive"); // changing the type is fine
  });
});

describe("API input, uploads and downloads", () => {
  test("profile links stay unique and stable across namesakes and corrections", async () => {
    const input = {
      first_name: "Nora",
      last_name: "O’Dell",
      birth_date: "1901-05-01",
    };
    const first = domain.createPerson(input);
    const second = domain.createPerson(input);
    expect(first.slug).toBe("nora-odell");
    expect(second.slug).toBe("nora-odell-1901");
    expect(domain.createPerson(input).slug).toBe("nora-odell-1901-2");
    expect(domain.createPerson({ ...input, birth_date: null }).slug).toBe(
      "nora-odell-2",
    );
    expect(domain.updatePerson(first.id, { first_name: "Eleanor" }).slug).toBe(
      first.slug,
    );
    const other = domain.createPerson({ first_name: "Анна", last_name: "כהן" });
    expect(other.slug).toBe("анна-כהן");
    expect(domain.createPerson({ first_name: "4" }).slug).toBe("person-4");
    for (const p of [first, second, other]) {
      for (const key of [p.id, p.slug]) {
        const res = await app.request(`/api/people/${encodeURIComponent(key)}`);
        expect(await res.json()).toMatchObject({
          person: { id: p.id, slug: p.slug },
        });
      }
    }
    expect((await app.request("/api/people/not-a-real-slug")).status).toBe(404);
  });

  test("people search matches aliases with names but never unrelated facts", async () => {
    const { rankPeople } = await import("./shared/peopleSearch");
    const { id: person_id } = domain.createPerson({
      first_name: "Harriet",
      last_name: "Liddell",
      bio: "Botanist",
    });
    const alternate = { person_id, type: "aka", value: "Henrietta, May" };
    domain.addFact(alternate);
    domain.addFact(alternate);
    domain.addFact({ person_id, type: "nickname", value: "Hetty" });
    domain.addFact({ person_id, type: "occupation", value: "Bookbinder" });
    const [person] = domain.listPeople("Liddell");
    expect(person.aliases).toEqual(["Henrietta, May", "Hetty"]);
    for (const query of ["LIDDELL hetty", "henriETT", "botanist"]) {
      expect(rankPeople([person], query)).toEqual([person]);
      const response = await app.request(
        `/api/people?q=${encodeURIComponent(query)}`,
      );
      expect(await response.json()).toMatchObject({
        items: [person],
        total: 1,
      });
    }
    expect(rankPeople([person], "Bookbinder")).toEqual([]);
    expect(domain.listPeople("Bookbinder")).toEqual([]);
  });

  test("people search forgives accents and typos, closest first", async () => {
    const { rankPeople } = await import("./shared/peopleSearch");
    const people = [
      { first_name: "Maria", last_name: "Nowak" },
      { first_name: "Edmund", last_name: "Marlowski" },
      { first_name: "Marie", last_name: "Smith-Jones" },
      { first_name: "\u00c9lodie", last_name: "Wa\u0142\u0119sa" },
      { first_name: "Sean", last_name: "O'Brien", bio: "Born 1890, a cooper" },
      { first_name: "Stra\u00dfe", aliases: ["Kowalczyk"] },
    ];
    const find = (query: string) =>
      rankPeople(people, query).map((p) => p.first_name);
    for (const query of [
      "Marlovski",
      "marlofsky",
      "Malrowski",
      "marlovs",
      "marlovski edmnud",
    ])
      expect(find(query)).toEqual(["Edmund"]);
    expect(find("elodie walesa")).toEqual(["\u00c9lodie"]);
    expect(find("O\u2019BRIEN")).toEqual(["Sean"]);
    expect(find("obrein")).toEqual(["Sean"]);
    expect(find("smyth")).toEqual(["Marie"]);
    expect(find("smith-jnes")).toEqual(["Marie"]);
    expect(find("strasse")).toEqual(["Stra\u00dfe"]);
    expect(find("covalczyk")).toEqual(["Stra\u00dfe"]);
    // Exact before close, whatever order they came in.
    expect(find("marie")).toEqual(["Marie", "Maria"]);
    // Short words, numbers and bios have to match as written.
    for (const query of ["now nwk", "1891", "coopre", "marlowski zzz"])
      expect(find(query)).toEqual([]);
    expect(find("1890 cooper")).toEqual(["Sean"]);
  });

  test("edits facts and notes, and explains bad input", async () => {
    const person = domain.createPerson({ first_name: "Edit" });
    const fact = domain.addFact({
      person_id: person.id,
      type: "job",
      value: "Baker",
      place: "Lucca",
    });
    const edited = await postJson(
      `/api/facts/${fact.id}`,
      { date: "about 1890", place: null },
      "PATCH",
    );
    expect(await edited.json()).toMatchObject({
      value: "Baker",
      date: "1890~",
      place: null,
    });

    const note = domain.addNote({ body: "old", title: "Keep" });
    await postJson(`/api/notes/${note.id}`, { body: "new" }, "PATCH");
    expect(
      domain.pageNotes({ q: "new" }, { limit: 20, offset: 0 }).items[0],
    ).toMatchObject({
      id: note.id,
      title: "Keep",
    });

    for (const [path, body] of [
      ["/api/people", {}],
      ["/api/people/nope/facts", { type: "job", value: "x" }],
      ["/api/notes", { body: "x", category: "nope" }],
    ] as const) {
      expect((await postJson(path, body)).status).toBe(400);
    }
    const broken = await app.request("/api/people", {
      method: "POST",
      body: "{",
    });
    expect(broken.status).toBe(400);
  });

  test("replaced and orphaned uploads are removed from disk", async () => {
    const uploads = () => readdirSync(join(tempDir, "uploads"));
    const start = uploads().length;
    const send = (path: string, method: string, fields: object) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      return app.request(path, { method, body: form });
    };
    const image = (name: string) =>
      new File(["x"], name, { type: "image/png" });

    const created = await send("/api/people", "POST", {
      first_name: "Pic",
      photo: image("a.png"),
    });
    const { id } = (await created.json()) as { id: number };
    expect(uploads()).toHaveLength(start + 1);

    const path = `/api/people/${id}`;
    await send(path, "PATCH", { photo: image("b.png") });
    expect(uploads()).toHaveLength(start + 1);
    const bad = await send(path, "PATCH", {
      photo: image("c.png"),
      birth_date: "nope",
    });
    expect(bad.status).toBe(400);
    const notImage = await send(path, "PATCH", {
      photo: new File(["x"], "x.html", { type: "text/html" }),
    });
    expect(notImage.status).toBe(400);
    expect(uploads()).toHaveLength(start + 1);

    await app.request(path, { method: "DELETE" });
    expect(uploads()).toHaveLength(start);
  });

  test("multipart notes preserve names and delete only unreferenced files", async () => {
    const files = () => readdirSync(join(tempDir, "uploads"));
    const before = files();
    const form = new FormData();
    form.set("body", "Stories");
    form.set("category", "memory");
    for (const body of ["first", "second"])
      form.append("file", new File([body], "Our notes.md"));
    const created = await app.request("/api/notes", {
      method: "POST",
      body: form,
    });
    expect(created.status).toBe(201);
    const note = (await created.json()) as import("./shared/types").Note;
    expect(note.category).toBe("memory");
    const [first, second] = note.attachments;
    expect(first.original_name).toBe("Our notes.md");
    expect(first.file_path).not.toBe(second.file_path);
    const url = `/api/notes/${note.id}`;
    const download = await app.request(`${url}/attachments/${second.id}`);
    expect(download.headers.get("Content-Disposition")).toContain(
      "Our%20notes.md",
    );
    expect(await download.text()).toBe("second");
    const edits = new FormData();
    edits.set("category", "");
    edits.set("file", new File(["another"], "letter.txt"));
    expect((await app.request(url, { method: "PATCH", body: edits })).ok).toBe(
      true,
    );
    expect(domain.requireNote(note.id).attachments).toHaveLength(3);
    expect(domain.requireNote(note.id).category).toBeNull();
    const shared = domain.addNote({ body: "Shared" }, [
      { file_path: second.file_path, original_name: "Our notes.md" },
    ]);
    const remove = (path: string) => app.request(path, { method: "DELETE" });
    expect(
      (await remove(`/api/notes/${shared.id}/attachments/${first.id}`)).ok,
    ).toBe(false);
    expect((await remove(`${url}/attachments/${first.id}`)).ok).toBe(true);
    expect(files()).not.toContain(first.file_path);
    await remove(url);
    expect(files()).toContain(second.file_path);
    await remove(`/api/notes/${shared.id}`);
    expect(files()).toEqual(before);
  });

  test("any type of file can be attached, but only safe ones open in Kin", async () => {
    const form = new FormData();
    form.set("body", "Odd files");
    form.append("file", new File(["<script>1</script>"], "page.html"));
    form.append("file", new File(["scan"], "scan.png", { type: "image/png" }));
    const created = await app.request("/api/notes", {
      method: "POST",
      body: form,
    });
    expect(created.status).toBe(201);
    const note = (await created.json()) as import("./shared/types").Note;
    const [page, scan] = note.attachments;
    expect(page.original_name).toBe("page.html");
    const served = await app.request(`/uploads/${page.file_path}`);
    expect(served.headers.get("Content-Disposition")).toContain("attachment");
    const image = await app.request(`/uploads/${scan.file_path}`);
    expect(image.headers.get("Cache-Control")).toContain("immutable");
    domain.deleteNote(note.id);
  });

  test("upload paths reject traversal and symlinks", async () => {
    const { resolveUploadPath } = await import("./storage/uploads");
    const target = join(tempDir, "private.txt");
    await Bun.write(target, "private");
    symlinkSync(target, join(tempDir, "uploads", "alias.txt"));
    expect(() => resolveUploadPath("../private.txt")).toThrow();
    expect(() => resolveUploadPath("alias.txt")).toThrow();
    expect((await app.request("/uploads/alias.txt")).status).toBe(404);
    rmSync(join(tempDir, "uploads", "alias.txt"));
  });

  test("backup restores a database and its attachments after live deletion", async () => {
    const form = new FormData();
    form.set("body", "Backup fixture");
    form.set("category", "memory");
    const message = {
      sender: "Jun",
      sent_date: "2012",
      text: "Kept in the blue box.\nDo you remember?",
    };
    form.set("original_messages", JSON.stringify([message]));
    form.append("file", new File(["letter"], "Family letter.txt"));
    form.append("file", new File(["scan"], "Scan.pdf"));
    const created = await app.request("/api/notes", {
      method: "POST",
      body: form,
    });
    expect(created.status).toBe(201);
    const note = (await created.json()) as import("./shared/types").Note;
    const res = await app.request("/api/backup");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/gzip");
    expect(res.headers.get("Content-Disposition")).toContain(".tar.gz");
    await app.request(`/api/notes/${note.id}`, { method: "DELETE" });
    for (const file of note.attachments) {
      expect(
        await Bun.file(join(tempDir, "uploads", file.file_path)).exists(),
      ).toBe(false);
    }

    const restored = mkdtempSync(join(tempDir, "restore-"));
    const archive = join(tempDir, "backup.tar.gz");
    await Bun.write(archive, res);
    const tar = Bun.spawnSync(["tar", "-xzf", archive, "-C", restored]);
    expect(tar.exitCode).toBe(0);
    expect(readdirSync(restored).sort()).toEqual([
      "family.db",
      "metadata.json",
      "uploads",
    ]);
    expect(await Bun.file(join(restored, "metadata.json")).json()).toEqual({
      kinVersion: version,
    });
    using db = new Database(join(restored, "family.db"), { readonly: true });
    expect(
      db
        .query(
          "SELECT sender, sent_date, text FROM memory_messages WHERE note_id=?",
        )
        .get(note.id),
    ).toEqual(message);
    expect(db.query("PRAGMA integrity_check").get()).toEqual({
      integrity_check: "ok",
    });
    expect(db.query("SELECT COUNT(*) AS n FROM people").get()).toEqual({
      n: domain.listPeople().length,
    });
    const files = db
      .query<{ file_path: string; original_name: string }, [number]>(
        "SELECT file_path, original_name FROM attachments WHERE note_id = ? ORDER BY id",
      )
      .all(note.id);
    expect(files.map((file) => file.original_name)).toEqual([
      "Family letter.txt",
      "Scan.pdf",
    ]);
    const contents = await Promise.all(
      files.map((file) =>
        Bun.file(join(restored, "uploads", file.file_path)).text(),
      ),
    );
    expect(contents).toEqual(["letter", "scan"]);
    expect(
      readdirSync(tempDir).some((name) => name.startsWith(".kin-backup-")),
    ).toBe(false);
  });

  test("backup fails cleanly rather than losing a missing attachment", async () => {
    const note = domain.addNote({ body: "Missing" }, [
      { file_path: "missing.pdf", original_name: "missing.pdf" },
    ]);
    try {
      const res = await app.request("/api/backup");
      expect(res.ok).toBe(false);
      expect(await res.text()).toContain("missing.pdf");
      expect(
        readdirSync(tempDir).some((name) => name.startsWith(".kin-backup-")),
      ).toBe(false);
    } finally {
      domain.deleteNote(note.id);
    }
  });

  test("cancelling a backup removes the staged snapshot", async () => {
    const res = await app.request("/api/backup");
    expect(res.status).toBe(200);
    await res.body?.cancel();
    expect(
      readdirSync(tempDir).some((name) => name.startsWith(".kin-backup-")),
    ).toBe(false);
  });
});

describe("GEDCOM export", () => {
  test("unmarked GEDCOM parentage stays unspecified, without PEDI or overwriting a known type", () => {
    const gedcom = `0 @UNMARKED_PARENT@ INDI
1 NAME Unmarked /Parent/
0 @UNMARKED_KID@ INDI
1 NAME Unmarked /Child/
1 FAMC @UNMARKED_FAM@
0 @UNMARKED_FAM@ FAM
1 HUSB @UNMARKED_PARENT@
1 CHIL @UNMARKED_KID@
0 TRLR`;
    domain.importGedcom(gedcom, { mode: "merge" });
    const kid = domain
      .listPeople()
      .find((p) => p.external_id === "@UNMARKED_KID@");
    if (!kid) throw new Error("Missing imported child");
    const [parent] = domain.getParentsOf(kid.id);
    expect(parent.relation_type).toBe("unspecified");
    const childRecord = domain
      .exportGedcom()
      .split("0 @UNMARKED_KID@ INDI")[1]
      .split("\n0 ")[0];
    expect(childRecord).toContain("1 FAMC");
    expect(childRecord).not.toContain("PEDI");
    domain.addParentChild(parent.id, kid.id, "step");
    domain.importGedcom(gedcom, { mode: "merge" });
    expect(domain.getParentsOf(kid.id)[0].relation_type).toBe("step");
  });

  test("round-trips divorces, with and without dates", () => {
    const pair = (name: string, start?: string, end?: string) => {
      const [a, b] = ["Pa", "Ma"].map((p) =>
        domain.createPerson({ first_name: `${name} ${p}` }),
      );
      domain.addPartnership(a.id, b.id, "divorced", start, end);
    };
    pair("Dated", "1946-05-18", "about 1972");
    pair("Undated");
    const text = domain.exportGedcom();
    expect(text).toContain("1 DIV\n2 DATE ABT 1972");
    expect(text).toContain(
      "1 MARR Y\n1 DIV\n2 NOTE Divorce reported, date unknown",
    );
    const partnersAfter = (gedcom: string, name: string) => {
      domain.importGedcom(gedcom, { mode: "replace" });
      const person = domain.listPeople().find((p) => p.first_name === name);
      return domain.getPartnersOf(person?.id ?? 0);
    };
    expect(partnersAfter(text, "Dated Pa")).toMatchObject([
      {
        relation_type: "divorced",
        start_date: "1946-05-18",
        end_date: "1972~",
      },
    ]);
    expect(partnersAfter(text, "Undated Pa")).toMatchObject([
      { relation_type: "divorced", start_date: null, end_date: null },
    ]);
    const denied = text.replaceAll(
      "1 DIV\n2 NOTE Divorce reported, date unknown",
      "1 DIV N",
    );
    expect(partnersAfter(denied, "Undated Pa")).toMatchObject([
      { relation_type: "married" },
    ]);
  });

  test("round-trips people, families, dates and long notes", () => {
    const longBody = `${"word ".repeat(120)}end\nsecond line`;
    const pa = domain.createPerson({
      first_name: "Exp Pa",
      last_name: "Port",
      gender: "male",
      birth_date: "about 1890",
      death_date: "1950-06-12",
    });
    const ma = domain.createPerson({ first_name: "Exp Ma", gender: "female" });
    const kid = domain.createPerson({ first_name: "Exp Kid", bio: longBody });
    const [one, two, child] = ["Exp One", "Exp Two", "Exp Child"].map(
      (first_name) => domain.createPerson({ first_name }),
    );
    domain.addParentChild(one.id, child.id);
    domain.addParentChild(two.id, child.id);
    domain.addPartnership(pa.id, ma.id, "partner", "1910", "1930-02");
    domain.addParentChild(pa.id, kid.id, "adoptive");
    domain.addParentChild(ma.id, kid.id, "biological");
    domain.addFact({
      person_id: pa.id,
      type: "job",
      value: "Baker",
      date: "1912",
      place: "Lucca",
    });

    const text = domain.exportGedcom();
    expect(text).toContain("2 DATE ABT 1890");
    expect(Math.max(...text.split("\n").map((l) => l.length))).toBeLessThan(
      256,
    );

    domain.importGedcom(text, { mode: "replace" });
    const people = new Map(domain.listPeople().map((p) => [p.first_name, p]));
    const child2 = people.get("Exp Child");
    const one2 = people.get("Exp One");
    if (!child2 || !one2) throw new Error("Missing family after reimport");
    expect(domain.getParentsOf(child2.id).map((p) => p.relation_type)).toEqual([
      "biological",
      "biological",
    ]);
    expect(domain.getPartnersOf(one2.id)).toEqual([]);
    const pa2 = people.get("Exp Pa");
    const kid2 = people.get("Exp Kid");
    if (!pa2 || !kid2) throw new Error("People were lost in the round trip.");
    expect(pa2).toMatchObject({
      last_name: "Port",
      gender: "male",
      birth_date: "1890~",
      death_date: "1950-06-12",
    });
    const parentTypes = Object.fromEntries(
      domain.getParentsOf(kid2.id).map((p) => [p.first_name, p.relation_type]),
    );
    expect(parentTypes).toEqual({
      "Exp Pa": "adoptive",
      "Exp Ma": "biological",
    });
    const partnership = domain
      .listPartnerships()
      .find((p) => [p.person_a_id, p.person_b_id].includes(pa2.id));
    expect(partnership).toMatchObject({
      type: "partner",
      start_date: "1910",
      end_date: "1930-02",
    });
    const profile = JSON.stringify(domain.getPersonProfile(kid2.id));
    expect(profile).toContain(JSON.stringify(longBody).slice(1, -1));
    expect(
      domain.listFactsForPerson(pa2.id).find((f) => f.value === "Baker"),
    ).toMatchObject({ date: "1912", place: "Lucca" });
  });
});

describe("MCP server", () => {
  async function connect() {
    const { createMcpServer } = await import("./mcp");
    const { Client } = await import(
      "@modelcontextprotocol/sdk/client/index.js"
    );
    const { InMemoryTransport } = await import(
      "@modelcontextprotocol/sdk/inMemory.js"
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createMcpServer().connect(serverSide);
    const client = new Client({ name: "test", version: "1" });
    await client.connect(clientSide);
    expect(client.getServerVersion()?.version).toBe(version);

    const request = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      const content = result.content as Array<{ type: string; text: string }>;
      return { content, isError: result.isError === true };
    };
    return {
      request,
      call: async (name: string, args: Record<string, unknown> = {}) => {
        const { content, isError } = await request(name, args);
        if (isError) throw new Error(content[0].text);
        return JSON.parse(content[0].text);
      },
      fail: async (name: string, args: Record<string, unknown>) => {
        const { content, isError } = await request(name, args);
        expect(isError).toBe(true);
        return content[0].text;
      },
    };
  }

  test("agents cite direct siblings without inferring parents or overwriting an explanation", async () => {
    const { call, fail } = await connect();
    const first = domain.createPerson({ first_name: "Older" });
    const second = await call("add_relative", {
      person_id: first.id,
      relation: "sibling",
      new_person: { first_name: "Younger" },
    });
    const note = domain.addNote({ body: "Family story" });
    const link = {
      person_id: second.id,
      relative_id: first.id,
      relation: "sibling",
    };
    const citation = {
      note_id: note.id,
      relationship: { ...link, explanation: "Parents unknown" },
    };
    await call("link_note", citation);
    await call("link_note", citation);
    await fail("link_note", {
      ...citation,
      relationship: { ...link, explanation: "Same parents" },
    });
    const profile = await call("get_person_profile", { person_id: first.id });
    expect(profile.parents).toEqual([]);
    expect(profile.siblings).toMatchObject([
      {
        id: second.id,
        link_created_by: "agent",
        evidence: [
          {
            id: note.id,
            explanation: "Parents unknown",
          },
        ],
      },
    ]);
    await call("remove_relationship", link);
    await fail("link_note", citation);
    expect(domain.getSiblingsOf(first.id)).toEqual([]);
    domain.addSibling(second.id, first.id);
    expect(domain.getPersonProfile(first.id)?.siblings[0].evidence).toEqual([]);
  });

  test("revising an explanation checks the exact citation and keeps the same link", async () => {
    const { call, fail } = await connect();
    const a = domain.createPerson({ first_name: "Rilla" });
    const b = domain.createPerson({ first_name: "Theo" });
    domain.addPartnership(a.id, b.id, "married");
    const { id: note_id } = domain.addNote({
      body: "Signed by Rilla and Theo.",
    });
    const link = { person_id: a.id, relative_id: b.id, relation: "partner" };
    const read = () =>
      domain.getPersonProfile(b.id)?.partners[0].evidence ?? [];
    const edit = (
      expected_explanation: string | null,
      explanation: string,
    ) => ({
      note_id,
      relationship: { ...link, expected_explanation, explanation },
    });
    await fail("link_note", edit(null, "Missing link"));
    expect(read()).toEqual([]);
    await call("link_note", { note_id, relationship: link });
    const original = read()[0];
    await call("link_note", edit(null, "Index only"));
    await fail("link_note", edit(null, "Stale"));
    await fail("link_note", edit("Index only", "   "));
    const other = domain.addNote({ body: "Second witness." });
    await call("link_note", {
      note_id: other.id,
      relationship: { ...link, explanation: "Index only" },
    });
    const revision = edit("Index only", "Both signed on May 9.");
    await call("link_note", revision);
    await fail("link_note", revision);
    expect(read()).toMatchObject([
      { id: other.id, explanation: "Index only" },
      {
        id: note_id,
        link_id: original.link_id,
        explanation: "Both signed on May 9.",
      },
    ]);
  });

  test("agents grow the tree under their own name", async () => {
    const { call, fail } = await connect();
    const kid = domain.createPerson({ first_name: "Mcp Kid" });
    const dad = domain.createPerson({ first_name: "Mcp Dad" });
    domain.addParentChild(dad.id, kid.id, "adoptive");

    const mum = await call("add_relative", {
      person_id: kid.id,
      relation: "parent",
      new_person: { first_name: "Mcp Mum", birth_date: "about 1890" },
    });
    expect(mum).toMatchObject({ created_by: "agent", birth_date: "1890~" });
    await call("add_relative", {
      person_id: dad.id,
      relation: "partner",
      relative_id: mum.id,
    });
    const profile = await call("get_person_profile", { person_id: kid.id });
    expect(
      Object.fromEntries(
        profile.parents.map((p: { id: number; link_created_by: string }) => [
          p.id,
          p.link_created_by,
        ]),
      ),
    ).toEqual({ [dad.id]: "user", [mum.id]: "agent" });
    expect(profile.parents).toContainEqual(
      expect.objectContaining({ id: mum.id, relation_type: "biological" }),
    );
    const tree = await call("get_tree");
    expect(
      tree.partnerships.find(
        (p: { person_b_id: number }) => p.person_b_id === mum.id,
      ).created_by,
    ).toBe("agent");

    // Links the user made can be neither retyped nor removed.
    expect(
      await fail("add_relative", {
        person_id: kid.id,
        relation: "parent",
        relative_id: dad.id,
        parent_type: "biological",
      }),
    ).toContain('already "adoptive"');
    await fail("remove_relationship", {
      person_id: kid.id,
      relative_id: dad.id,
      relation: "parent",
    });
    await call("remove_relationship", {
      person_id: kid.id,
      relative_id: mum.id,
      relation: "parent",
    });
    expect(domain.getParentsOf(kid.id).map((p) => p.id)).toEqual([dad.id]);

    // A relative is either new or existing, never both or neither.
    await fail("add_relative", { person_id: kid.id, relation: "child" });
  });

  test("MCP proposals combine supporting notes atomically, and withdrawals are not rejections", async () => {
    const { call, fail } = await connect();
    const { id: person_id } = domain.createPerson({
      first_name: "Agent search",
    });
    const ids = ["One", "Two", "Three"].map(
      (body) => domain.addNote({ body }).id,
    );
    const input = {
      person_id,
      type: "nickname",
      value: "Pipster",
      note_ids: [ids[0]],
    };
    await fail("add_fact", { ...input, note_ids: [ids[1], 999999] });
    expect(domain.listFactsForPerson(person_id)).toEqual([]);
    const added = await call("add_fact", {
      ...input,
      confidence: "likely",
      note_ids: [...ids, ids[1]],
    });
    const [fact] = domain.listFactsForPerson(person_id);
    expect(fact.id).toBe(added.id);
    expect(fact.notes.map((note) => note.id)).toEqual(ids.toReversed());
    const search = () => call("list_people", { search: "pipster" });
    expect(await search()).toMatchObject([
      { id: person_id, aliases: ["Pipster"] },
    ]);
  });

  test("MCP profile corrections guard each field and batches roll back on stale data", async () => {
    const { call, fail } = await connect();
    const one = domain.createPerson({
      first_name: "June",
      last_name: "Stone",
      birth_date: "1900",
    });
    const two = domain.createPerson({ first_name: "May" });
    const edit = {
      person_id: one.id,
      last_name: "Stowe",
      expected: { last_name: "Stone" },
    };
    const other = {
      person_id: two.id,
      last_name: "Stowe",
      expected: { last_name: null },
    };
    await fail("update_people", { updates: [{ ...edit, first_name: "Jane" }] });
    await fail("update_people", { updates: [{ ...edit, last_name: " " }] });
    await fail("update_people", {
      updates: [
        {
          person_id: one.id,
          birth_date: "1901",
          expected: { birth_date: "1900" },
        },
      ],
    });
    await fail("update_people", {
      updates: [edit, { ...other, expected: { last_name: "Old" } }],
    });
    expect(domain.getPersonById(one.id)?.last_name).toBe("Stone");
    const result = await call("update_people", { updates: [edit, other] });
    expect(result.map((p: { last_name: string }) => p.last_name)).toEqual([
      "Stowe",
      "Stowe",
    ]);
    await fail("update_people", {
      updates: [{ ...edit, bio: "Do not save" }],
    });
    expect(domain.getPersonById(one.id)?.bio).toBeNull();
    expect(
      await call("update_people", {
        updates: [
          {
            person_id: one.id,
            first_name: "Jane",
            expected: { first_name: "June" },
          },
        ],
      }),
    ).toMatchObject([{ first_name: "Jane", slug: one.slug }]);
  });

  test("MCP link corrections preserve evidence and ownership and never insert links", async () => {
    const { call, fail } = await connect();
    const a = domain.createPerson({ first_name: "A" });
    const b = domain.createPerson({ first_name: "B" });
    const child = domain.createPerson({ first_name: "C" });
    domain.addParentChild(a.id, child.id, "unspecified", "agent");
    const partnership = domain.addPartnership(
      a.id,
      b.id,
      "partner",
      "1900",
      "1910",
    );
    const link = { person_id: child.id, relative_id: a.id, relation: "parent" };
    const note = domain.addNote({ body: "Family record" });
    await call("link_note", {
      note_id: note.id,
      relationship: { ...link, explanation: "Recorded parent" },
    });
    const parent = {
      ...link,
      parent_type: "biological",
      expected: { parent_type: "unspecified" },
    };
    const partners = {
      person_id: b.id,
      relative_id: a.id,
      relation: "partner",
      partnership_type: "married",
      expected: { partnership_type: "partner" },
    };
    await fail("update_relationships", {
      updates: [{ ...link, parent_type: "biological" }],
    });
    await fail("update_relationships", {
      updates: [{ ...parent, partnership_type: "married" }],
    });
    await fail("update_relationships", {
      updates: [parent, { ...parent, relative_id: b.id }],
    });
    expect(domain.getParentsOf(child.id)).toMatchObject([
      { id: a.id, relation_type: "unspecified" },
    ]);
    await call("update_relationships", { updates: [parent, partners] });
    await fail("update_relationships", { updates: [parent] });
    await fail("update_relationships", { updates: [partners] });
    expect(domain.getPartnersOf(a.id)).toMatchObject([
      {
        partnership_id: partnership.id,
        relation_type: "married",
        start_date: "1900",
        end_date: "1910",
        link_created_by: "user",
      },
    ]);
    expect(domain.getPersonProfile(child.id)?.parents).toMatchObject([
      {
        relation_type: "biological",
        link_created_by: "agent",
        evidence: [{ id: note.id, explanation: "Recorded parent" }],
      },
    ]);
    await call("update_relationships", {
      updates: [
        {
          person_id: a.id,
          relative_id: child.id,
          relation: "child",
          parent_type: "adoptive",
          expected: { parent_type: "biological" },
        },
      ],
    });
    expect(domain.getParentsOf(child.id)[0].relation_type).toBe("adoptive");
  });

  test("MCP saves private backups outside uploads", async () => {
    const { call } = await connect();
    const { path, bytes } = await call("create_backup");
    expect(path.startsWith(join(tempDir, "kin-backup-"))).toBe(true);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(bytes).toBeGreaterThan(0);
    const tar = Bun.spawnSync(["tar", "-tzf", path]);
    expect(tar.exitCode).toBe(0);
    expect(tar.stdout.toString()).toContain("family.db");
    expect(tar.stdout.toString()).toContain("uploads/");
  });

  test("agents fill blanks and update fact confidence as evidence grows", async () => {
    const { call, fail } = await connect();
    const person = domain.createPerson({
      first_name: "Mcp Ann",
      birth_date: "1900",
    });
    expect(
      await fail("update_people", {
        updates: [
          {
            person_id: person.id,
            birth_date: "1901",
            bio: "Baker",
          },
        ],
      }),
    ).toContain("birth_date is already");
    expect(domain.getPersonById(person.id)?.bio).toBeNull();
    await call("update_people", {
      updates: [{ person_id: person.id, bio: "Baker" }],
    });
    expect(domain.getPersonById(person.id)).toMatchObject({
      bio: "Baker",
      birth_date: "1900",
    });

    const fact = await call("add_fact", {
      person_id: person.id,
      type: "birth",
      value: "Parish register",
      date: "1901-02-03",
      confidence: "unverified",
    });
    expect(fact).toMatchObject({
      created_by: "agent",
      confidence: "unverified",
    });
    await fail("update_fact", { fact_id: fact.id, confidence: "verified" });
    const register = domain.addNote({
      title: "Register",
      body: "Date of birth confirmed in the original register.",
      category: "source",
    });
    domain.linkFactToNote(fact.id, register.id);
    const upgraded = await call("update_fact", {
      fact_id: fact.id,
      confidence: "verified",
    });
    expect(upgraded.confidence).toBe("verified");
  });

  test("agents work through notes, research briefs, and attachments", async () => {
    const { call, fail, request } = await connect();
    const { saveUpload } = await import("./storage/uploads");
    const file_path = await saveUpload(new File(["Born in Lucca"], "a.txt"));
    const note = domain.addNote({ title: "Letter", body: "From Ann" }, [
      { file_path, original_name: "a.txt" },
    ]);

    await call("update_note", {
      note_id: note.id,
      source: "Attic",
      append: "Read it.",
    });
    expect(domain.getNoteById(note.id)).toMatchObject({
      title: "Letter",
      body: "From Ann\n\nRead it.",
      source: "Attic",
    });
    await fail("update_note", { note_id: note.id, title: "Other" });

    const brief = await call("save_research_brief", {
      title: "Lucca search",
      body: "Check parish index.",
    });
    await call("save_research_brief", {
      brief_id: brief.id,
      title: "Lucca search",
      body: "Parish index checked, found 1898 entry.",
    });
    expect(domain.getResearchBriefById(brief.id)?.body).toBe(
      "Parish index checked, found 1898 entry.",
    );
    expect(
      await call("get_research_brief", { brief_id: brief.id }),
    ).toMatchObject({
      earlier_versions: 1,
      body: "Parish index checked, found 1898 entry.",
    });
    expect(
      await call("get_research_brief", { brief_id: brief.id, revision: 1 }),
    ).toMatchObject({
      revision: { title: "Lucca search" },
      body: "Check parish index.",
    });
    await fail("get_research_brief", { brief_id: brief.id, revision: 2 });

    const text = await request("read_attachment", { note_id: note.id });
    expect(text.content[1].text).toBe("Born in Lucca");
    const png = await saveUpload(new File([new Uint8Array(8)], "a.png"));
    const ann = domain.createPerson({ first_name: "Pic", photo_path: png });
    const photo = await request("read_attachment", { person_id: ann.id });
    expect(photo.content[1]).toMatchObject({
      type: "image",
      mimeType: "image/png",
    });
    await fail("read_attachment", {});
    await fail("link_note", { fact_id: 999999, note_id: note.id });
    await fail("link_note", { note_id: note.id });
    await fail("link_note", {
      note_id: note.id,
      person_id: ann.id,
      fact_id: 1,
    });
    await call("link_note", { note_id: note.id, person_id: ann.id });
    expect(domain.listNotesForPerson(ann.id).map((n) => n.id)).toEqual([
      note.id,
    ]);
  });

  test("MCP imports only explicit local files and filters attached notes", async () => {
    const { call, fail, request } = await connect();
    const person = domain.createPerson({ first_name: "Reader" });
    const note = await call("add_note", {
      body: "Memoirs",
      category: "memory",
      person_ids: [person.id],
    });
    const note_id = note.id;
    const root = mkdtempSync(join(tempDir, "inbox-"));
    const before = process.env.KIN_IMPORT_DIR;
    try {
      delete process.env.KIN_IMPORT_DIR;
      await fail("attach_file", { note_id, path: "story.md" });
      process.env.KIN_IMPORT_DIR = root;
      await Bun.write(join(root, "story.md"), "**True**");
      await Bun.write(join(tempDir, "other.md"), "private");
      symlinkSync(join(tempDir, "other.md"), join(root, "alias.md"));
      symlinkSync(tempDir, join(root, "alias"));
      for (const path of [
        "../story.md",
        join(tempDir, "other.md"),
        "alias.md",
        "alias/other.md",
      ]) {
        await fail("attach_file", { note_id, path });
      }
      const file = await call("attach_file", { note_id, path: "story.md" });
      expect(file.original_name).toBe("story.md");
      expect((await call("get_note", { note_id })).attachments).toEqual([file]);
      const result = await request("read_attachment", {
        note_id,
        attachment_id: file.id,
      });
      expect(result.content[1].text).toBe("**True**");
      const filters = {
        person_id: person.id,
        category: "memory",
        status: "inbox",
        has_attachment: true,
      };
      expect(
        await call("search_notes", { query: "Memo", ...filters }),
      ).toMatchObject({ total: 1, notes: [{ attachment_count: 1 }] });
      expect(
        await call("search_notes", { ...filters, has_attachment: false }),
      ).toEqual({ total: 0, notes: [] });
    } finally {
      if (before === undefined) delete process.env.KIN_IMPORT_DIR;
      else process.env.KIN_IMPORT_DIR = before;
    }
  });

  test("note searches return short pages of excerpts, not whole notes", async () => {
    const { call, fail } = await connect();
    const filler = "filler ".repeat(500);
    for (let i = 0; i < 25; i++)
      domain.addNote({ body: `${filler} zeppelin ${i} ${filler}` });
    const search = (args: object = {}) =>
      call("search_notes", { query: "zeppelin", ...args });
    const first = await search();
    expect(first.total).toBe(25);
    expect(first.notes).toHaveLength(20);
    for (const note of first.notes) {
      expect(note.body).toBeUndefined();
      expect(note.excerpt).toContain("zeppelin");
      expect(note.excerpt.length).toBeLessThan(400);
    }
    const rest = await search({ offset: 20 });
    expect(rest.notes).toHaveLength(5);
    const ids = [...first.notes, ...rest.notes].map((n) => n.id);
    expect(new Set(ids).size).toBe(25);
    expect((await search({ limit: 3 })).notes).toHaveLength(3);
    await fail("search_notes", { query: "zeppelin", limit: 101 });
  });

  test("agent reads stay short however long the notes are", async () => {
    const { call, request } = await connect();
    const parent = domain.createPerson({ first_name: "Long", bio: "Baker" });
    const child = domain.createPerson({ first_name: "Short" });
    domain.addParentChild(parent.id, child.id);
    const body = Array.from({ length: 6000 }, (_, i) => i).join(" ");
    const { id: note_id } = domain.addNote({
      body,
      person_ids: [parent.id],
    });
    await call("link_note", {
      note_id,
      relationship: {
        person_id: child.id,
        relative_id: parent.id,
        relation: "parent",
        explanation: "Named as parent",
      },
    });
    await call("add_fact", {
      person_id: parent.id,
      type: "occupation",
      value: "Baker",
      confidence: "likely",
      note_ids: [note_id],
    });
    const reads: [string, object][] = [
      ["get_person_profile", { person_id: parent.id }],
      ["get_person_profile", { person_id: child.id }],
      ["update_note", { note_id, source: "Archive" }],
      ["search_notes", { limit: 1 }],
      ["list_research_briefs", { limit: 1 }],
    ];
    for (const [name, args] of reads) {
      const { content, isError } = await request(name, { ...args });
      expect(isError).toBe(false);
      expect(content[0].text.length).toBeLessThan(3000);
      expect(content[0].text).not.toContain("null");
    }
    const profile = await call("get_person_profile", { person_id: child.id });
    expect(profile.parents[0].evidence).toMatchObject([
      { id: note_id, explanation: "Named as parent" },
    ]);

    let text = "";
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const page = await call("get_note", { note_id, offset });
      expect(page.body.length).toBeLessThanOrEqual(12_000);
      expect(page.total_chars).toBe(body.length);
      text += page.body;
      offset = page.next_offset;
    }
    expect(text).toBe(body);

    const tree = await call("get_tree");
    expect(
      tree.parent_child.find(
        (link: { child_id: number }) => link.child_id === child.id,
      ),
    ).toEqual({ parent_id: parent.id, child_id: child.id });
  });

  test("blocks near-duplicate agent facts and notes, lets agents remove own facts, and filters agent notes", async () => {
    const { call, fail } = await connect();
    const person = domain.createPerson({ first_name: "Dedupe Test" });
    const userFact = domain.addFact({
      person_id: person.id,
      type: "occupation",
      value: "Tailor",
      created_by: "user",
    });

    const agentFact = await call("add_fact", {
      person_id: person.id,
      type: "Residence",
      value: "New York, NY",
      date: "1920",
      place: "Manhattan",
    });
    expect(
      await fail("add_fact", {
        person_id: person.id,
        type: "residence",
        value: "new york ny",
        date: "1920",
        place: "  manhattan ",
      }),
    ).toContain(`Fact #${agentFact.id}`);

    // Agents can remove their own facts, but not user-added facts.
    await fail("remove_fact", { fact_id: userFact.id });
    await call("remove_fact", { fact_id: agentFact.id });
    expect(domain.listFactsForPerson(person.id).map((f) => f.id)).toEqual([
      userFact.id,
    ]);

    const userNote = domain.addNote({
      title: "User Memory",
      body: "Grandma baked challah every Friday.",
      category: "memory",
      created_by: "user",
    });
    const agentNote = await call("add_note", {
      title: "1920 Census",
      body: "Enumerated at 42 Main St.",
      source: "US Census 1920, Sheet 4A",
      category: "source",
      person_ids: [person.id],
    });
    expect(
      await fail("add_note", {
        title: "Different Title",
        body: "  enumerated at 42 main st ",
        category: "source",
        person_ids: [person.id],
      }),
    ).toContain(`Note #${agentNote.id}`);
    expect(
      await fail("add_note", {
        title: "1920 census",
        body: "Slightly reworded summary of the same sheet.",
        source: "US Census 1920, Sheet 4A",
        category: "source",
        person_ids: [person.id],
      }),
    ).toContain(`Note #${agentNote.id}`);

    const res = await app.request(
      `/api/notes?created_by=agent&contains=${encodeURIComponent("42 Main St")}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: { id: number }[] };
    expect(body.items.map((n) => n.id)).toContain(agentNote.id);
    expect(body.items.map((n) => n.id)).not.toContain(userNote.id);
  });

  test("offers agents no way to delete people or archive notes, or import trees", async () => {
    const { createMcpServer } = await import("./mcp");
    const tools = Object.keys(
      (createMcpServer() as unknown as { _registeredTools: object })
        ._registeredTools,
    );
    expect(tools).toContain("get_note");
    expect(tools).toContain("attach_file");
    expect(tools.filter((t) => /approve|delete|import/.test(t))).toEqual([]);
  });

  test("agents add to facts the user entered but can't replace them", async () => {
    const { call, fail } = await connect();
    const { id: person_id } = domain.createPerson({ first_name: "Guarded" });
    const { id: fact_id } = domain.addFact({
      person_id,
      type: "residence",
      value: "Maple Street",
      date: "1950",
      confidence: "likely",
    });
    const stored = () => domain.listFactsForPerson(person_id)[0];
    for (const change of [
      { value: "Oak Street" },
      { type: "burial" },
      { date: "1951", place: "Toledo" },
      { confidence: "unverified" },
    ])
      await fail("update_fact", { fact_id, ...change });
    expect(stored()).toMatchObject({ value: "Maple Street", place: null });

    await call("update_fact", { fact_id, date: null, place: "Toledo" });
    expect(stored()).toMatchObject({ date: "1950", place: "Toledo" });
    const { id: note_id } = domain.addNote({
      body: "Deed",
      category: "source",
    });
    await call("link_note", { note_id, fact_id });
    await call("update_fact", { fact_id, confidence: "verified" });
    expect(stored()).toMatchObject({
      value: "Maple Street",
      confidence: "verified",
      created_by: "user",
    });

    const own = await call("add_fact", {
      person_id,
      type: "occupation",
      value: "Baker",
      date: "1950",
    });
    expect(
      await call("update_fact", { fact_id: own.id, value: "Cook", date: null }),
    ).toMatchObject({ value: "Cook" });
  });

  test("agents keep a few distinct active briefs per person", async () => {
    const { call, fail } = await connect();
    const [one, two] = ["Brief One", "Brief Two"].map(
      (first_name) => domain.createPerson({ first_name }).id,
    );
    const save = (title: string, more: object = {}) => ({
      title,
      body: `${title} details`,
      person_ids: [one],
      ...more,
    });
    const first = await call("save_research_brief", save("Open questions"));
    expect(
      await fail(
        "save_research_brief",
        save("open questions!", { body: "Other", person_ids: [two, one] }),
      ),
    ).toContain(`brief_id ${first.id}`);
    expect(domain.listResearchBriefsForPerson(two)).toEqual([]);
    await call(
      "save_research_brief",
      save("Open questions", { person_ids: [two] }),
    );

    const loose = { title: "Loose end", body: "A" };
    await call("save_research_brief", loose);
    await fail("save_research_brief", { ...loose, body: "B" });

    // Nor can a brief be renamed to match another one.
    const second = await call("save_research_brief", save("Question 2"));
    await fail(
      "save_research_brief",
      save("Open Questions", { brief_id: second.id }),
    );
    expect(domain.getResearchBriefById(second.id)?.title).toBe("Question 2");
    await call(
      "save_research_brief",
      save("question 2", { brief_id: second.id, body: "Condensed" }),
    );

    for (let i = 3; i <= 8; i++)
      await call("save_research_brief", save(`Question ${i}`));
    expect(await fail("save_research_brief", save("Question 9"))).toContain(
      "limit 8",
    );

    // The user isn't limited, and a crowded person can still be tidied up.
    domain.saveResearchBrief(save("Question 9"));
    const update = save("Open questions", { brief_id: first.id });
    await call("save_research_brief", { ...update, body: "Condensed" });
    await call("save_research_brief", { ...update, status: "history" });
    await fail("save_research_brief", { ...update, status: "active" });
    expect(domain.listResearchBriefsForPerson(one)).toHaveLength(8);
  });

  test("rewriting a note preserves evidence and rejects stale edits", async () => {
    const { call, fail } = await connect();
    const person = domain.createPerson({ first_name: "Tilla" });
    const note = domain.addNote({
      title: "Register",
      body: "Tilla, weaver",
      category: "source",
      source: "Loomwick",
      citation: { title: "Trade register" },
      person_ids: [person.id],
    });
    const edit = {
      note_id: note.id,
      expected_title: note.title,
      expected_body: note.body,
      title: "Tilla’s occupation",
      body: "The Loomwick register lists Tilla as a weaver.",
    };
    await fail("rewrite_note", { ...edit, expected_title: null });
    await fail("rewrite_note", { ...edit, expected_body: "Tilla" });
    await fail("rewrite_note", { ...edit, body: " " });
    await fail("rewrite_note", { ...edit, body: "x".repeat(12_001) });
    await call("rewrite_note", edit);
    await fail("rewrite_note", edit);
    expect(await call("get_note", { note_id: note.id })).toMatchObject({
      title: edit.title,
      body: edit.body,
      category: "source",
      source: note.source,
      citation: { title: "Trade register" },
      tagged_people: "Tilla",
      earlier_versions: 1,
    });
    expect(
      await call("get_note", { note_id: note.id, revision: 1 }),
    ).toMatchObject({
      revision: { title: note.title },
      body: note.body,
    });
  });

  test("citation revisions preserve unedited fields and reject stale changes atomically", async () => {
    const { call, fail } = await connect();
    const { id: note_id } = domain.addNote({
      body: "Register of marriages",
      category: "source",
    });
    const read = () => call("get_note", { note_id });
    const citation = {
      title: "West Ferry register",
      author: "Town clerk",
      locator: "page 3",
      url: "https://example.org/register/3",
    };
    await fail("update_note", { note_id, citation });
    await fail("update_note", {
      note_id,
      expected_citation: null,
      citation: { locator: "page 1" },
    });
    const initial = { note_id, expected_citation: null, citation };
    await call("update_note", initial);
    await fail("update_note", initial);
    const expected_citation = (await read()).citation;
    const change = {
      note_id,
      expected_citation,
      citation: { locator: "page 33" },
    };
    await fail("update_note", {
      ...change,
      expected_citation: { title: citation.title },
    });
    await fail("update_note", { ...change, citation: { author: " " } });
    await fail("update_note", { ...change, citation: { url: "invalid" } });
    await call("update_note", change);
    await fail("update_note", { ...change, append: "Stale draft" });
    const saved = await read();
    expect(saved).toMatchObject({
      body: "Register of marriages",
      citation: { ...citation, locator: "page 33" },
      earlier_versions: 1,
    });
    const previous = await call("get_note", { note_id, revision: 1 });
    expect(previous.revision.title).toBe("Previous citation");
    expect(previous.body).toContain("page 3");
    await call("update_note", { ...change, expected_citation: saved.citation });
    expect((await read()).earlier_versions).toBe(1);
  });

  test("a memory retains its citation without becoming documentary proof", async () => {
    const { call, fail } = await connect();
    const { id: person_id } = domain.createPerson({ first_name: "Elsa" });
    const citation = {
      title: "Recollections of the mill",
      author: "Elsa",
      kind: "Interview",
    };
    const { id: note_id } = await call("add_note", {
      category: "memory",
      body: "I wove linen on Saturdays.",
      source: "Elsa speaking to her nephew",
      citation,
      person_ids: [person_id],
    });
    const note = await call("get_note", { note_id });
    expect(note.citation).toMatchObject(citation);
    await call("update_note", {
      note_id,
      expected_citation: note.citation,
      citation: { locator: "Tape 1" },
    });
    expect(await call("get_note", { note_id })).toMatchObject({
      category: "memory",
      source: note.source,
      citation: { ...citation, locator: "Tape 1" },
    });
    await fail("add_fact", {
      person_id,
      type: "occupation",
      value: "Weaver",
      confidence: "verified",
      note_ids: [note_id],
    });
    const uncategorized = domain.addNote({
      body: "Another interview",
      citation,
    });
    await call("update_note", {
      note_id: uncategorized.id,
      category: "memory",
    });
    expect(
      (await call("get_note", { note_id: uncategorized.id })).citation,
    ).toMatchObject(citation);
  });

  test("memory originals stay separate from the story across follow-ups, retries and rewrites", async () => {
    const { call, fail } = await connect();
    const person = domain.createPerson({ first_name: "Aldora" });
    const first = {
      sender: "José",
      sent_date: "2018-03",
      text: "  Помню вокзал.\nSecond platform.  ",
    };
    const followUp = {
      sender: "Aunt Nell",
      text: "The suitcase was amethyst.",
    };
    const body = "Aldora left by train.";
    const { id: note_id } = await call("add_note", {
      category: "memory",
      body,
      person_ids: [person.id],
      original_messages: [first],
    });
    const read = () => call("get_note", { note_id });
    expect((await read()).original_messages).toEqual([first]);
    const update = { note_id, original_messages: [first, followUp] };
    await call("update_note", update);
    await call("update_note", update);
    expect((await read()).original_messages).toEqual([first, followUp]);
    expect((await read()).body).toBe(body);
    expect((await read()).earlier_versions).toBeUndefined();
    const query = await call("search_notes", {
      category: "memory",
      query: "Jose вокзал",
    });
    expect(query).toMatchObject({
      total: 1,
      notes: [{ id: note_id, original_message_count: 2 }],
    });
    expect(query.notes[0].original_messages).toBeUndefined();
    const profile = await call("get_person_profile", { person_id: person.id });
    expect(profile.notes).toHaveLength(1);
    expect(profile.notes[0].original_messages).toBeUndefined();
    const revised = {
      note_id,
      expected_body: body,
      expected_title: null,
      body: "Aldora took a suitcase on the train.",
    };
    const later = { text: "I think it was raining." };
    await call("rewrite_note", { ...revised, original_messages: [later] });
    await fail("rewrite_note", {
      ...revised,
      original_messages: [{ text: "Stale" }],
    });
    await fail("update_note", {
      note_id,
      append: "Invalid",
      original_messages: [{ text: "Unsaved" }, { text: "  " }],
    });
    expect(await read()).toMatchObject({
      body: revised.body,
      original_messages: [first, followUp, later],
      earlier_versions: 1,
    });
    expect(
      (await call("get_note", { note_id, revision: 1 })).original_messages,
    ).toBeUndefined();
    expect(() =>
      domain.updateNote(
        note_id,
        {
          original_messages: [],
          expected_original_messages: [first, followUp, later],
        },
        [],
        "agent",
      ),
    ).toThrow();
    await fail("add_note", {
      category: "source",
      body: "No messages here",
      original_messages: [first],
    });
    const { id } = domain.addNote({
      category: "source",
      body: "Printed railway schedule",
    });
    await fail("update_note", { note_id: id, original_messages: [first] });
    expect(
      (await call("search_notes", { query: "No messages here" })).total,
    ).toBe(0);
  });

  test("get_note pages long sets of originals without breaking a quote", async () => {
    const { call } = await connect();
    const original_messages = [
      { text: "a".repeat(8000) },
      { text: "b".repeat(8000) },
    ];
    const { id: note_id } = await call("add_note", {
      category: "memory",
      body: "Remembering the vineyard",
      original_messages,
    });
    const first = await call("get_note", { note_id });
    expect(first.next_message_offset).toBe(1);
    const second = await call("get_note", {
      note_id,
      message_offset: first.next_message_offset,
    });
    expect([...first.original_messages, ...second.original_messages]).toEqual(
      original_messages,
    );
    expect(second.next_message_offset).toBeUndefined();
  });

  test("the editor safely corrects original messages, searches them and keeps private text out of GEDCOM", async () => {
    const msg = { sender: "Jo", text: "First trip to Hornbeam Quay." };
    const form = new FormData();
    form.set("category", "memory");
    form.set("body", "Our first ferry ride.");
    form.set("original_messages", JSON.stringify([msg]));
    const created = await app.request("/api/notes", {
      method: "POST",
      body: form,
    });
    expect(created.status).toBe(201);
    const note = await created.json();
    const path = `/api/notes/${note.id}`;
    const read = async () => (await app.request(path)).json();
    const patch = (input: object) =>
      app.request(path, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(input),
      });
    const found = await (
      await app.request("/api/notes?contains=hornbeam")
    ).json();
    expect(found.items.map((n: { id: number }) => n.id)).toEqual([note.id]);
    expect((await patch({ category: "source" })).status).toBe(400);
    const second = { text: "At noon." };
    await patch({ original_messages: [second] });
    const stale = await patch({
      body: "Lost update",
      expected_original_messages: [msg],
      original_messages: [],
    });
    expect(stale.status).toBe(400);
    expect((await read()).body).toBe("Our first ferry ride.");
    const corrected = { ...msg, sender: "Joan" };
    expect(
      (
        await patch({
          expected_original_messages: [msg, second],
          original_messages: [corrected],
        })
      ).status,
    ).toBe(200);
    expect((await read()).original_messages).toMatchObject([corrected]);
    const citation = { title: "Ferry interview", locator: "Tape 2" };
    expect((await patch({ citation })).status).toBe(200);
    const evidence = await app.request(`/api/evidence/note/${note.id}`);
    expect((await evidence.json()).citation).toMatchObject(citation);
    expect((await read()).original_messages).toMatchObject([corrected]);
    for (const version of ["5.5.1", "7.0"] as const) {
      const ged = domain.exportGedcom(version);
      expect(ged).toContain("Our first ferry ride.");
      expect(ged).not.toContain("Hornbeam Quay");
    }
    await app.request(path, { method: "DELETE" });
    const { getDb } = await import("./db/database");
    expect(
      getDb()
        .query("SELECT 1 FROM memory_messages WHERE note_id = ?")
        .get(note.id),
    ).toBeNull();
  });

  test("untagged sources stay searchable without appearing on a profile", async () => {
    const { call } = await connect();
    const person = domain.createPerson({ first_name: "Marlow" });
    const { id } = await call("add_note", {
      category: "source",
      body: "The Millbrook directory lists M. Marlow as a printer.",
      citation: { title: "Millbrook directory" },
    });
    const search = { query: "Millbrook", category: "source" };
    expect((await call("search_notes", search)).notes).toMatchObject([{ id }]);
    const byPerson = { ...search, person_id: person.id };
    expect((await call("search_notes", byPerson)).total).toBe(0);
    await call("link_note", { note_id: id, person_id: person.id });
    expect((await call("search_notes", byPerson)).total).toBe(1);
  });

  test("agents keep notes to one page with or without person tags", async () => {
    const { call, fail } = await connect();
    const { id } = domain.createPerson({ first_name: "Tagged" });
    const source = { body: "Tagged in a register", person_ids: [id] };
    await call("add_note", { body: "An unsigned postcard from Oakfield." });
    await fail("add_note", { body: "x".repeat(12_001) });
    await call("add_note", { body: "Told by Nan", category: "memory" });
    await fail("add_note", { ...source, body: "x".repeat(12_001) });
    const { id: note_id } = await call("add_note", source);
    await fail("update_note", { note_id, append: "y".repeat(12_000) });
    expect(domain.getNoteById(note_id)?.body).toBe(source.body);

    // Only the text is limited, so long notes can still be described.
    const long = domain.addNote({ body: "z".repeat(20_000) });
    await call("update_note", { note_id: long.id, title: "Diary" });
    await fail("update_note", { note_id: long.id, append: "More" });
  });

  test("agents can't add someone who is already in the tree", async () => {
    const { call, fail } = await connect();
    const existing = domain.createPerson({
      first_name: "Zo\u00eb",
      last_name: "Dupe",
      birth_date: "1890-04-02",
    });
    const zoe = { first_name: "zoe", last_name: "Dupe" };
    const same = { ...zoe, birth_date: "about 1890" };
    expect(await fail("create_person", same)).toContain(
      `Person #${existing.id}`,
    );
    const child = domain.createPerson({ first_name: "Dupe Child" });
    await fail("add_relative", {
      person_id: child.id,
      relation: "parent",
      new_person: same,
    });
    await call("create_person", { ...zoe, birth_date: "1915" });
    await call("create_person", zoe);
    await fail("create_person", zoe);
    await call("create_person", { first_name: "Mary" });
    await call("create_person", { first_name: "Mary" });
    domain.createPerson({ ...zoe, birth_date: "1890" });
  });

  test("only the last few versions of a note or brief are kept", () => {
    const { id } = domain.addNote({ body: "Version 0" });
    const brief = domain.saveResearchBrief({ title: "V", body: "Version 0" });
    for (let i = 1; i <= 9; i++) {
      domain.updateNote(id, { body: `Version ${i}` });
      domain.saveResearchBrief({
        brief_id: brief.id,
        title: "V",
        body: `Version ${i}`,
      });
    }
    const kept = [8, 7, 6, 5, 4].map((i) => `Version ${i}`);
    const bodies = (kind: "note" | "brief", of: number) =>
      domain.evidence(kind, of).history.map((entry) => entry.body);
    expect(bodies("note", id)).toEqual(kept);
    expect(bodies("brief", brief.id)).toEqual(kept);
  });

  test("revisions record whether the user or an agent wrote each version", async () => {
    const { call } = await connect();
    const note = domain.addNote({
      title: "Census",
      body: "Draft 1",
      created_by: "user",
    });
    expect(note.updated_by).toBe("user");

    await call("rewrite_note", {
      note_id: note.id,
      expected_title: "Census",
      expected_body: "Draft 1",
      body: "Draft 2",
    });
    expect(domain.getNoteById(note.id)?.updated_by).toBe("agent");

    // Non-text changes keep the current text's author intact.
    domain.updateNote(note.id, { category: "memory" });
    expect(domain.getNoteById(note.id)?.updated_by).toBe("agent");

    domain.updateNote(note.id, { body: "Draft 3" });
    expect(domain.getNoteById(note.id)?.updated_by).toBe("user");
    expect(
      domain
        .evidence("note", note.id)
        .history.map((e) => [e.body, e.updated_by]),
    ).toEqual([
      ["Draft 2", "agent"],
      ["Draft 1", "user"],
    ]);

    const brief = domain.saveResearchBrief(
      { title: "Question", body: "First take" },
      "agent",
    );
    expect(brief.updated_by).toBe("agent");
    // Status-only updates don't reassign who wrote the text.
    const archived = domain.saveResearchBrief({
      brief_id: brief.id,
      title: "Question",
      body: "First take",
      status: "history",
    });
    expect(archived.updated_by).toBe("agent");

    const edited = domain.saveResearchBrief({
      brief_id: brief.id,
      title: "Question",
      body: "Second take",
    });
    expect(edited.updated_by).toBe("user");
    expect(
      domain
        .evidence("brief", brief.id)
        .history.map((e) => [e.body, e.updated_by]),
    ).toEqual([["First take", "agent"]]);
  });
});

describe("long lists load in pages", () => {
  const get = async (path: string) => {
    const response = await app.request(path);
    return { status: response.status, body: await response.json() };
  };
  const idsOf = (body: { items: { id: number }[] }) =>
    body.items.map((item) => item.id);

  test("people page, sort and leave some out", async () => {
    const made = ["Cleo", "Abel", "Dora", "Bram", "Edda"].map((first_name, i) =>
      domain.createPerson({
        first_name,
        last_name: "Pagewright",
        // Two share a year, so only a stable order keeps pages apart.
        birth_date: ["1903", "1901", "1903", "1905", null][i],
      }),
    );
    const [cleo, abel, dora, bram, edda] = made.map((p) => p.id);
    const people = (query: string) =>
      get(`/api/people?q=pagewright${query}`).then(({ body }) => body);

    const first = await people("&sort=name&limit=2");
    expect(idsOf(first)).toEqual([abel, bram]);
    expect(first.total).toBe(5);
    expect(first.everyone).toBe(domain.listPeople().length);
    expect(idsOf(await people("&sort=name&limit=2&offset=4"))).toEqual([edda]);

    const byBirth: number[] = [];
    for (let offset = 0; offset < 5; offset++)
      byBirth.push(
        ...idsOf(await people(`&sort=birth&limit=1&offset=${offset}`)),
      );
    expect(byBirth[0]).toBe(abel);
    expect(byBirth.slice(1, 3).sort()).toEqual([cleo, dora].sort());
    expect(byBirth.slice(3)).toEqual([bram, edda]);

    const without = await people(`&exclude=${abel},${bram}`);
    expect(idsOf(without).sort()).toEqual([cleo, dora, edda].sort());
    const { body: chosen } = await get(
      `/api/people?ids=${cleo},${edda}&limit=1`,
    );
    expect(idsOf(chosen).sort()).toEqual([cleo, edda].sort());
  });

  test("notes page newest first and can be fetched alone", async () => {
    const ids = [1, 2, 3, 4, 5].map(
      (n) => domain.addNote({ body: `zephyrpage entry ${n}` }).id,
    );
    const seen: number[] = [];
    for (const offset of [0, 2, 4]) {
      const { body } = await get(
        `/api/notes?contains=zephyrpage&limit=2&offset=${offset}`,
      );
      expect(body.total).toBe(5);
      seen.push(...idsOf(body));
    }
    expect(seen).toEqual([...ids].reverse());
    const { body } = await get(
      `/api/notes?contains=zephyrpage&exclude=${ids[0]},${ids[1]}`,
    );
    expect(body.total).toBe(3);

    const { body: listed } = await get(
      "/api/notes?contains=zephyrpage&limit=1",
    );
    const alone = await get(`/api/notes/${ids[4]}`);
    expect(alone).toEqual({ status: 200, body: listed.items[0] });
    expect((await get("/api/notes/99999999")).status).toBe(404);
  });

  test("note search finds text anywhere, taken literally", async () => {
    const person = domain.createPerson({
      first_name: "\u00c9lodie",
      last_name: "Quillfeather",
    });
    const form = new FormData();
    form.set("body", "Saw 100%_sure in the vellumbook");
    form.set("person_id", String(person.id));
    form.append("files", new File(["x"], "gravestone-kx7.txt"));
    const note = await (
      await app.request("/api/notes", { method: "POST", body: form })
    ).json();
    await app.request(`/api/notes/${note.id}/people`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ person_id: person.id }),
    });
    domain.addNote({ body: "Saw 100 xsure in the vellumbook" });
    const find = (text: string) =>
      get(`/api/notes?contains=${encodeURIComponent(text)}`).then(({ body }) =>
        idsOf(body),
      );
    for (const text of [
      "100%_sure",
      "llumboo 100%",
      "STONE-KX7",
      "quillfeath",
      "\u00e9lodie vellum",
      "ELODIE vellum",
    ])
      expect(await find(text)).toEqual([note.id]);
    expect(await find("vellumbook nowhere")).toEqual([]);
  });

  test("notes filter by person, untagged, cited and sort by date or title", async () => {
    const person = domain.createPerson({
      first_name: "Nora",
      last_name: "Sortnote",
    });
    const taggedCited = domain.addNote({
      title: "Beta census",
      body: "sortnotetag entry 1",
      category: "source",
      person_ids: [person.id],
    });
    const untagged = domain.addNote({
      title: "Alpha letter",
      body: "sortnotetag entry 2",
      category: "source",
    });
    const untitled = domain.addNote({
      body: "sortnotetag entry 3",
      category: "source",
      person_ids: [person.id],
    });
    domain.addFact({
      person_id: person.id,
      type: "residence",
      value: "Boston",
      note_ids: [taggedCited.id],
    });

    const base = "/api/notes?category=source&contains=sortnotetag";
    expect(idsOf((await get(`${base}&sort=newest`)).body)).toEqual([
      untitled.id,
      untagged.id,
      taggedCited.id,
    ]);
    expect(idsOf((await get(`${base}&sort=oldest`)).body)).toEqual([
      taggedCited.id,
      untagged.id,
      untitled.id,
    ]);
    expect(idsOf((await get(`${base}&sort=title`)).body)).toEqual([
      untagged.id,
      taggedCited.id,
      untitled.id,
    ]);
    expect(idsOf((await get(`${base}&person_id=${person.id}`)).body)).toEqual([
      untitled.id,
      taggedCited.id,
    ]);
    expect(idsOf((await get(`${base}&untagged=true`)).body)).toEqual([
      untagged.id,
    ]);
    expect(idsOf((await get(`${base}&cited=true`)).body)).toEqual([
      taggedCited.id,
    ]);
    expect(idsOf((await get(`${base}&cited=false`)).body)).toEqual([
      untitled.id,
      untagged.id,
    ]);
  });

  test("research briefs filter by untagged and sort by date or title", async () => {
    const person = domain.createPerson({
      first_name: "Rory",
      last_name: "Sortbrief",
    });
    const first = domain.saveResearchBrief({
      title: "Zeta question",
      body: "sortbrieftag one",
      person_ids: [person.id],
    });
    const second = domain.saveResearchBrief({
      title: "Alpha question",
      body: "sortbrieftag two",
    });

    const base = "/api/research-briefs?contains=sortbrieftag";
    expect(idsOf((await get(`${base}&sort=newest`)).body)).toEqual([
      second.id,
      first.id,
    ]);
    expect(idsOf((await get(`${base}&sort=oldest`)).body)).toEqual([
      first.id,
      second.id,
    ]);
    expect(idsOf((await get(`${base}&sort=title`)).body)).toEqual([
      second.id,
      first.id,
    ]);
    expect(idsOf((await get(`${base}&untagged=true`)).body)).toEqual([
      second.id,
    ]);
    expect(idsOf((await get(`${base}&person_id=${person.id}`)).body)).toEqual([
      first.id,
    ]);
  });

  test("people sort by surname, documented, recent and filter by presets", async () => {
    const sparse = domain.createPerson({
      first_name: "Zara",
      last_name: "AardvarkSort",
      created_by: "agent",
    });
    const documented = domain.createPerson({
      first_name: "Aaron",
      last_name: "ZebraSort",
      birth_date: "1920",
      created_by: "user",
    });
    domain.addFact({
      person_id: documented.id,
      type: "occupation",
      value: "Tailor",
    });
    domain.addNote({
      body: "Documented note",
      person_ids: [documented.id],
    });
    const ids = `${sparse.id},${documented.id}`;

    expect(
      idsOf((await get(`/api/people?ids=${ids}&sort=surname`)).body),
    ).toEqual([sparse.id, documented.id]);
    expect(
      idsOf((await get(`/api/people?ids=${ids}&sort=documented`)).body),
    ).toEqual([documented.id, sparse.id]);
    expect(
      idsOf((await get(`/api/people?ids=${ids}&sort=recent`)).body),
    ).toEqual([documented.id, sparse.id]);
    expect(
      idsOf((await get(`/api/people?ids=${ids}&filter=agent`)).body),
    ).toEqual([sparse.id]);
    expect(
      idsOf((await get(`/api/people?ids=${ids}&filter=missing_dates`)).body),
    ).toEqual([sparse.id]);
    expect(
      idsOf((await get(`/api/people?ids=${ids}&filter=sparse`)).body),
    ).toEqual([sparse.id]);
  });

  test("rejects page sizes and ids it can't use", async () => {
    for (const path of [
      "/api/people?limit=0",
      "/api/notes?limit=201",
      "/api/research-briefs?offset=-1",
      "/api/people?ids=1,x",
    ])
      expect((await get(path)).status).toBe(400);
  });
});

describe("found by GUI fuzzing", () => {
  test("notes without a type are listed with the sources", () => {
    const { id } = domain.addNote({ body: "Untyped quokka" });
    const find = (category: "source" | "memory") =>
      domain
        .pageNotes({ category, contains: "quokka" }, { limit: 9, offset: 0 })
        .items.map((note) => note.id);
    expect(find("source")).toEqual([id]);
    expect(find("memory")).toEqual([]);
  });

  test("putting an unlinked relative back keeps who linked them", async () => {
    const parent = domain.createPerson({ first_name: "Undo parent" });
    const child = domain.createPerson({ first_name: "Undo child" });
    const response = await app.request(`/api/people/${child.id}/relatives`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        relation: "parent",
        person_id: parent.id,
        created_by: "agent",
      }),
    });
    expect(response.status).toBe(201);
    expect(domain.getParentsOf(child.id)[0].link_created_by).toBe("agent");
  });

  test("an edit sends only the fields it changed", () => {
    expect(
      changedFields({ name: "Ann", bio: "" }, { name: "Anna", bio: "" }),
    ).toEqual({ name: "Anna" });
  });

  test("labels keep apostrophes, accents and whole characters", () => {
    expect(formatFactType("driver's license")).toBe("Driver's License");
    expect(formatFactType("\u00e9tat_civil")).toBe("\u00c9tat Civil");
    expect(initials({ first_name: "\u{20bb7}", last_name: "Li" })).toBe(
      "\u{20bb7}L",
    );
  });

  function smallFamily(parentChild: string[], couples: string[]): TreeData {
    const pairs = (list: string[]) =>
      list.map((pair) => pair.split(" ").map(Number));
    const ids = new Set([...pairs(parentChild), ...pairs(couples)].flat());
    return {
      people: [...ids].sort().map((id) => ({
        id,
        first_name: `P${id}`,
        last_name: null,
        birth_date: String(1900 + id * 10),
        death_date: null,
        photo_path: null,
        gender: null,
        fact_count: 0,
        note_count: 0,
      })),
      parent_child: pairs(parentChild).map(([parent_id, child_id]) => ({
        parent_id,
        child_id,
        type: "step",
        created_by: "user",
      })),
      partnerships: pairs(couples).map(([person_a_id, person_b_id], i) => ({
        id: i + 1,
        person_a_id,
        person_b_id,
        type: "married",
        start_date: null,
        end_date: null,
        created_by: "user",
      })),
      self_id: null,
    };
  }

  test("no button to show or hide relatives another button drew", () => {
    const expandersOf = (data: TreeData, focusId: number, id: number) =>
      computeTreeLayout(
        data,
        createInitialTreeViewState(data, focusId),
      ).nodes.find((node) => node.personId === id)?.expanders;

    const stepfamily = smallFamily(["1 2", "2 3"], ["1 3"]);
    expect(expandersOf(stepfamily, 3, 2)?.children).toBeUndefined();

    // 5 is a half-sibling of both 3 and 2; expanding 2's siblings shows 5 in both rows.
    const tangled = smallFamily(["1 2", "2 3", "3 4", "1 5", "2 5"], []);
    const initial = createInitialTreeViewState(tangled, 4);
    expect(expandersOf(tangled, 4, 3)?.siblings?.expanded).toBe(true);
    expect(expandersOf(tangled, 4, 2)?.siblings?.expanded).toBe(false);
    const expanded = computeTreeLayout(
      tangled,
      toggleNodeSiblings(initial, 2, 2),
    );
    expect(expanded.nodesByPersonId.get(5)?.length).toBe(2);
  });

  test("hiding a parent's extra partner keeps the other parent", () => {
    // 1 was with 2 first, then had 4 with 3.
    const data = smallFamily(["1 4", "3 4"], ["1 2", "1 3"]);
    let state = createInitialTreeViewState(data, 4);
    const press = () => {
      const layout = computeTreeLayout(data, state);
      const parent = layout.nodes.find((node) => node.personId === 1);
      state = toggleExtraSpouses(
        state,
        1,
        parent?.expanders.extraSpouses ?? [],
      );
      return computeTreeLayout(data, state)
        .nodes.map((node) => node.personId)
        .sort();
    };
    expect(press()).toEqual([1, 2, 3, 4]);
    expect(press()).toEqual([1, 3, 4]);
  });
});

describe("Archive provenance", () => {
  test("GEDCOM preserves qualifiers, citations, and extensions without trusting imported judgments", async () => {
    const raw = `0 HEAD
1 GEDC
2 VERS 7.0
0 @I901@ INDI
1 NAME Test /Reader/
1 BIRT
2 DATE BEF 1 JAN 1901
2 SOUR @S9@
3 PAGE folio 28
3 DATA
4 TEXT Born before 1901
2 _CONF verified
1 _PRIVATE unseen detail
0 @S9@ SOUR
1 AUTH Recorder
1 TITL Civil register
0 TRLR`;
    const { getDb } = await import("./db/database");
    const db = getDb();
    domain.importGedcom(raw, { mode: "replace" });
    const person = domain.getPersonByExternalId("@I901@");
    expect(person?.birth_date).toBe("BEF 1 JAN 1901");
    const facts = domain.listFactsForPerson(person?.id ?? 0);
    expect(facts[0].confidence).toBe("unverified");
    expect(facts[0].notes.length).toBe(1);
    expect(db.query("SELECT locator FROM citations").get()).toEqual({
      locator: "folio 28",
    });
    expect(() => domain.importGedcom(raw.replace("Reader", "Someone"))).toThrow(
      "already belongs",
    );
    expect(() =>
      domain.importGedcom(raw.replace("0 TRLR", "0 @I901@ INDI")),
    ).toThrow("Duplicate");
    expect(domain.listPeople().length).toBe(1);
    expect(domain.importGedcom(raw).summary.notes_created).toBe(0);
    for (const version of ["5.5.1", "7.0"] as const) {
      const text = domain.exportGedcom(version);
      expect(text).toContain(`2 VERS ${version}`);
      expect(text).toContain("3 PAGE folio 28");
      if (version === "7.0") expect(text).not.toContain(" CONC ");
      domain.importGedcom(text, { mode: "replace" });
      expect(
        domain.listFactsForPerson(domain.listPeople()[0].id)[0],
      ).toMatchObject({ confidence: "unverified", date: "BEF 1 JAN 1901" });
      expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    }
  });
  test("research remains searchable after closing and revising a question", async () => {
    const brief = domain.saveResearchBrief({
      title: "Local register",
      body: "Excluded a namesake in folio twenty.",
    });
    domain.saveResearchBrief({
      brief_id: brief.id,
      title: brief.title,
      body: "Resolved.",
      status: "history",
    });
    const opts = { limit: 10, offset: 0 };
    expect(
      domain.pageResearchBriefs(
        { status: "history", contains: "namesake" },
        opts,
      ).total,
    ).toBe(1);
    expect(
      domain.pageResearchBriefs({ status: "history", q: "namesake" }, opts)
        .total,
    ).toBe(1);
    expect(
      domain.pageResearchBriefs(
        { status: "active", contains: "namesake" },
        opts,
      ).total,
    ).toBe(0);
    const res = await app.request(`/api/evidence/brief/${brief.id}`);
    expect(await res.json()).toMatchObject({ history: [{ body: brief.body }] });
    expect((await app.request(`/api/evidence/other/${brief.id}`)).status).toBe(
      400,
    );
  });
  test("round-trips untitled source notes, @-wrapped bios, and qualified dates", async () => {
    const { formatDate } = await import("./shared/dates");
    const { formatLifespan } = await import("./client/lib/utils");
    expect(formatDate("BEF 1900-05-01")).toBe("before May 1, 1900");
    expect(formatDate("BET 1900-01-01 AND 1905-12-31")).toBe(
      "between January 1, 1900 and December 31, 1905",
    );
    expect(formatLifespan("1871-05-08", "BEF 21 Oct 1931")).toBe(
      "1871 – bef. 1931",
    );

    const p = domain.createPerson({
      first_name: "Nora",
      birth_date: "before May 1, 1900",
      bio: "@handle@",
    });
    const undated = domain.createPerson({ first_name: "Undated" });
    const parent = domain.createPerson({ first_name: "Parent" });
    domain.addParentChild(parent.id, undated.id);
    domain.addParentChild(parent.id, p.id);
    expect(domain.getChildrenOf(parent.id).map((c) => c.first_name)).toEqual([
      "Nora",
      "Undated",
    ]);

    const untitled = domain.addNote({
      body: "Original untitled transcription",
      category: "source",
      person_ids: [p.id],
      citation: { title: "Parish Register", locator: "p. 12" },
    });
    // No-op update with empty strings for null fields should not create history
    domain.updateNote(untitled.id, {
      title: "",
      source: "",
      citation: { title: "Parish Register", locator: "p. 12" },
    });
    const evBefore = await (
      await app.request(`/api/evidence/note/${untitled.id}`)
    ).json();
    expect(evBefore.history).toHaveLength(0);

    for (const version of ["5.5.1", "7.0"] as const) {
      const text = domain.exportGedcom(version);
      expect(text).toContain("2 DATE BEF 1 MAY 1900");
      domain.importGedcom(text, { mode: "replace" });
      const reimported = domain
        .listPeople()
        .find((x) => x.first_name === "Nora");
      expect(reimported?.bio).toBe("@handle@");
      const notes = domain.pageNotes(
        { person_id: reimported?.id },
        { limit: 10, offset: 0 },
      ).items;
      expect(notes).toHaveLength(1);
      expect(notes[0].body).toBe("Original untitled transcription");
      const ev = await (
        await app.request(`/api/evidence/note/${notes[0].id}`)
      ).json();
      expect(ev.citation).toMatchObject({
        title: "Parish Register",
        locator: "p. 12",
      });
    }

    // Clearing citation preserves the previous one and removes active citation; FTS finds history
    const nora = domain.listPeople().find((x) => x.first_name === "Nora");
    const noteId = domain.pageNotes(
      { person_id: nora?.id },
      { limit: 10, offset: 0 },
    ).items[0].id;
    domain.updateNote(noteId, {
      body: "Condensed transcription",
      citation: null,
    });
    expect(
      domain.pageNotes({ q: "untitled" }, { limit: 10, offset: 0 }).total,
    ).toBe(1);
    const evAfter = await (
      await app.request(`/api/evidence/note/${noteId}`)
    ).json();
    expect(evAfter.citation).toBeNull();
    expect(evAfter.history.length).toBeGreaterThanOrEqual(2);
  });
  test("round-trips shared memories and family citations without creating research tasks", () => {
    const [a, b] = ["Orla", "Faye"].map((first_name) =>
      domain.createPerson({ first_name }),
    );
    domain.addParentChild(a.id, b.id, "unspecified");
    const body = `@home\n${"л".repeat(350)} @ x`;
    const citation = {
      title: "Orla's interview",
      author: "Faye",
      publication: "Family collection",
      locator: "Part 2",
      identifier: "Tape 4",
      url: "https://example.org/tape/4",
      accessed: "2024-06-08",
      kind: "Recording",
    };
    const n = domain.addNote({
      title: "Family testimony",
      citation,
      body,
      category: "memory",
      source: "A relative",
      person_ids: [a.id, b.id],
    });
    domain.linkNoteToRelationship({
      person_id: a.id,
      relative_id: b.id,
      relation: "child",
      note_id: n.id,
      explanation: "Family account",
    });
    for (const version of ["7.0", "5.5.1"] as const) {
      const text = domain.exportGedcom(version);
      domain.importGedcom(text, { mode: "replace" });
      const kid = domain.listPeople().find((p) => p.first_name === "Faye");
      const profile = domain.getPersonProfile(kid?.id ?? 0);
      expect(profile?.parents[0].evidence?.[0]).toMatchObject({
        body,
        category: "memory",
        explanation: "Family account",
      });
      const memory = profile?.parents[0].evidence?.[0];
      expect(domain.evidence("note", memory?.id ?? 0).citation).toEqual(
        citation,
      );
      expect(profile?.research_briefs).toHaveLength(0);
    }
  });
  test("imports inline FAM notes, multi-line event values, and warns on missing note pointers", () => {
    const gedcom = `0 HEAD
1 GEDC
2 VERS 5.5.1
0 @I1@ INDI
1 NAME Shared /One/
1 NOTE @GONE@
1 OCCU Master baker
2 CONT and pastry chef
0 @I2@ INDI
1 NAME Shared /Two/
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 NOTE About them both
0 TRLR`;
    const { warnings } = domain.importGedcom(gedcom, { mode: "replace" });
    expect(warnings).toEqual(["Note @GONE@ is missing from the file."]);
    const one = domain.getPersonByExternalId("@I1@");
    expect(domain.listFactsForPerson(one?.id ?? 0)[0]?.value).toBe(
      "Master baker\nand pastry chef",
    );
    expect(domain.listResearchBriefsForPerson(one?.id ?? 0)).toHaveLength(0);
    const notes = domain.pageNotes({}, { limit: 10, offset: 0 }).items;
    expect(notes).toMatchObject([
      { body: "About them both", tagged_people: "Shared One, Shared Two" },
    ]);
  });
});

describe("multiple family trees", () => {
  test("creates, renames, isolates data & uploads, exports, and deletes independent trees", async () => {
    const initial = await (await app.request("/api/trees")).json();
    expect(initial.trees).toHaveLength(1);
    expect(initial.trees[0]).toMatchObject({
      slug: "default",
      is_default: true,
    });

    // Create a second independent tree
    const createdRes = await app.request("/api/trees", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Biological Family" }),
    });
    expect(createdRes.status).toBe(201);
    const bio = await createdRes.json();
    expect(bio).toMatchObject({
      slug: "biological-family",
      name: "Biological Family",
      is_default: false,
      person_count: 0,
    });

    // Add a person with a photo to the default tree and a different person + attachment to the new tree
    const mainPersonRes = await app.request("/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ first_name: "MainOnly" }),
    });
    expect(mainPersonRes.status).toBe(201);

    const bioForm = new FormData();
    bioForm.set("first_name", "BioOnly");
    bioForm.set(
      "photo",
      new File([new Uint8Array([137, 80, 78, 71])], "portrait.png", {
        type: "image/png",
      }),
    );
    const bioPersonRes = await app.request(`/t/${bio.slug}/api/people`, {
      method: "POST",
      body: bioForm,
    });
    expect(bioPersonRes.status).toBe(201);
    const bioPerson = await bioPersonRes.json();
    expect(bioPerson.photo_path).toBeTruthy();

    // Verify isolation of people and uploads across trees
    const mainTree = await (await app.request("/api/tree")).json();
    const bioTree = await (await app.request(`/t/${bio.slug}/api/tree`)).json();
    expect(
      mainTree.people.map((p: { first_name: string }) => p.first_name),
    ).toContain("MainOnly");
    expect(
      mainTree.people.map((p: { first_name: string }) => p.first_name),
    ).not.toContain("BioOnly");
    expect(
      bioTree.people.map((p: { first_name: string }) => p.first_name),
    ).toEqual(["BioOnly"]);

    // Upload is served under the tree's own path and NOT under the default tree
    expect(
      (await app.request(`/t/${bio.slug}/uploads/${bioPerson.photo_path}`))
        .status,
    ).toBe(200);
    expect((await app.request(`/uploads/${bioPerson.photo_path}`)).status).toBe(
      404,
    );

    // GEDCOM export is scoped to the tree and includes its slug in the filename
    const gedcomRes = await app.request(`/t/${bio.slug}/api/export/gedcom`);
    expect(gedcomRes.status).toBe(200);
    expect(gedcomRes.headers.get("Content-Disposition")).toContain(
      `kin-${bio.slug}-`,
    );
    const gedcomText = await gedcomRes.text();
    expect(gedcomText).toContain("BioOnly");
    expect(gedcomText).not.toContain("MainOnly");

    // Rename both default and secondary trees
    const renamed = await (
      await app.request(`/api/trees/${bio.slug}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Mom's Bio Tree" }),
      })
    ).json();
    expect(renamed).toMatchObject({
      slug: bio.slug,
      name: "Mom's Bio Tree",
      person_count: 1,
    });

    // Cannot delete default tree
    expect(
      (await app.request("/api/trees/default", { method: "DELETE" })).status,
    ).toBe(400);

    // Missing tree returns 404
    expect((await app.request("/t/no-such-tree/api/tree")).status).toBe(404);

    // Delete the secondary tree and confirm main tree is unaffected
    expect(
      (await app.request(`/api/trees/${bio.slug}`, { method: "DELETE" }))
        .status,
    ).toBe(200);
    expect((await app.request(`/t/${bio.slug}/api/tree`)).status).toBe(404);
    const afterDelete = await (await app.request("/api/trees")).json();
    expect(afterDelete.trees).toHaveLength(1);
  });

  test("MCP supports list_trees, create_tree, select_tree, and per-call tree override", async () => {
    const { createMcpServer } = await import("./mcp");
    const { Client } = await import(
      "@modelcontextprotocol/sdk/client/index.js"
    );
    const { InMemoryTransport } = await import(
      "@modelcontextprotocol/sdk/inMemory.js"
    );
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createMcpServer().connect(serverSide);
    const client = new Client({ name: "multi-tree-test", version: "1" });
    await client.connect(clientSide);

    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      const text = (result.content as Array<{ text: string }>)[0]?.text ?? "";
      return {
        isError: Boolean(result.isError),
        text,
        json: result.isError ? null : JSON.parse(text),
      };
    };

    const created = await call("create_tree", {
      name: "MCP Research",
      select: true,
    });
    expect(created.isError).toBe(false);
    expect(created.json.active_tree).toBe("mcp-research");

    const added = await call("create_person", { first_name: "McpOnly" });
    expect(added.isError).toBe(false);

    // Active tree now has McpOnly
    const activeTreeData = await call("get_tree");
    expect(
      activeTreeData.json.people.map(
        (p: { first_name: string }) => p.first_name,
      ),
    ).toEqual(["McpOnly"]);

    // Explicit tree override reads default tree without changing session active_tree
    const defaultTreeData = await call("get_tree", { tree: "default" });
    expect(
      defaultTreeData.json.people.map(
        (p: { first_name: string }) => p.first_name,
      ),
    ).not.toContain("McpOnly");

    // Unknown tree fails cleanly
    const missing = await call("get_tree", { tree: "does-not-exist" });
    expect(missing.isError).toBe(true);

    // Switch back to default tree and clean up
    const switched = await call("select_tree", { tree: "default" });
    expect(switched.json.active_tree).toBe("default");
    const listed = await call("list_trees");
    expect(listed.json.active_tree).toBe("default");
    expect(listed.json.trees.map((t: { slug: string }) => t.slug)).toContain(
      "mcp-research",
    );

    await client.close();
    await app.request("/api/trees/mcp-research", { method: "DELETE" });
  });
});
