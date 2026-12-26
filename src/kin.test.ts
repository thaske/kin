import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempDir = mkdtempSync(join(tmpdir(), "kin-test-"));
process.env.KIN_DATA_DIR = tempDir;

const domain = await import("./domain");
const { app } = await import("./server");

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
      domain.createPerson({ first_name: "Bad", birth_date: "May 1940" }),
    ).toThrow(/ISO partial format/);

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

  test("indexes notes in FTS5 and manages agent review queue", () => {
    const [alice] = domain.listPeople("Alice");
    const note = domain.addNote({
      title: "1950 Census lead",
      body: "Alice Rivera lived on Maple Street in Toledo.",
      source: "1950 Census",
      kind: "lead",
      person_ids: [alice.id],
    });

    const hits = domain.searchNotes("Toledo");
    expect(hits.length).toBe(1);
    expect(hits[0].id).toBe(note.id);
    expect(hits[0].tagged_people).toContain("Alice Rivera");

    const proposed1 = domain.proposeFact({
      person_id: alice.id,
      type: "residence",
      value: "Maple Street",
      date: "1950",
      place: "Toledo, OH",
      note_id: note.id,
    });
    const proposed2 = domain.proposeFact({
      person_id: alice.id,
      type: "nickname",
      value: "Ali",
      note_id: note.id,
    });

    expect(proposed1.created_by).toBe("agent");
    expect(proposed1.confidence).toBe("proposed");
    expect(domain.getPendingReview().length).toBe(2);

    const approved = domain.approveProposedFact(proposed1.id, "likely");
    expect(approved?.confidence).toBe("likely");
    expect(domain.rejectProposedFact(proposed2.id)).toBe(true);
    expect(domain.getPendingReview().length).toBe(0);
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
  test("primary JSON API endpoints and SPA shell return 200", async () => {
    const [alice] = domain.listPeople("Alice");
    for (const path of [
      "/",
      "/api/tree",
      "/api/people",
      `/api/people/${alice.id}`,
      "/api/notes",
      "/api/notes?q=Toledo",
      "/api/review",
      "/api/review/count",
    ]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
    }
  });

  test("JSON note status update and review approve actions work", async () => {
    const [alice] = domain.listPeople("Alice");
    const [note] = domain.getResearchInbox();

    const statusRes = await app.request(`/api/notes/${note.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "researching" }),
    });
    expect(statusRes.status).toBe(200);
    const updatedNote = (await statusRes.json()) as { status: string };
    expect(updatedNote.status).toBe("researching");

    const proposed = domain.proposeFact({
      person_id: alice.id,
      type: "occupation",
      value: "Librarian",
      note_id: note.id,
    });

    const approveRes = await app.request(`/api/review/${proposed.id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confidence: "likely" }),
    });
    expect(approveRes.status).toBe(200);
    const approvedFact = (await approveRes.json()) as { confidence: string };
    expect(approvedFact.confidence).toBe("likely");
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
1 BIRT
2 DATE 23/04/1875
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 MARR
2 DATE Jun 1897
2 PLAC New York, NY
0 TRLR`;

describe("GEDCOM import", () => {
  test("normalizes English, Italian, slash, range, and qualified dates", () => {
    expect(domain.parseGedcomDate("4 Feb 2004").iso).toBe("2004-02-04");
    expect(domain.parseGedcomDate("8 maggio 1871").iso).toBe("1871-05-08");
    expect(domain.parseGedcomDate("25/08/1908").iso).toBe("1908-08-25");
    expect(domain.parseGedcomDate("Bef. 21 Oct 1931")).toEqual({
      iso: "1931-10-21",
      raw: "Bef. 21 Oct 1931",
      isRangeOrApprox: true,
    });
    expect(domain.parseGedcomDate("3 Feb 1941-9 Nov 1944").iso).toBe(
      "1941-02-03",
    );
    expect(domain.parseGedcomDate("unknown").iso).toBeNull();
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
    expect(ettore.birth_date).toBe("1871-05-08");
    expect(ettore.death_date).toBe("1931-10-21");

    // Preserve local bio across idempotent merge re-import
    domain.updatePerson(ettore.id, { bio: "Local bio note" });
    const profile1 = domain.getPersonProfile(ettore.id);
    if (!profile1) throw new Error("Expected profile1");
    const factCount1 = profile1.facts.length;
    const noteCount1 = profile1.notes.length;

    // Verify CONT/CONC research lead landed in inbox & aka was created
    expect(
      profile1.facts.some((f) => f.type === "aka" && f.value === "Hugh Valdi"),
    ).toBe(true);
    expect(
      profile1.notes.some(
        (n) =>
          n.kind === "lead" &&
          n.status === "researching" &&
          n.body.includes("Check 1920 census record\nSecond line"),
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
