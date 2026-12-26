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

describe("web routes", () => {
  test("all primary pages and API endpoints return 200", async () => {
    const [alice] = domain.listPeople("Alice");
    for (const path of [
      "/",
      "/people",
      `/people/${alice.id}`,
      "/tree",
      "/tree.js",
      "/api/tree",
      "/review",
      "/notes/search?q=Toledo",
    ]) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
    }
  });

  test("HTMX note status toggle and review actions work", async () => {
    const [alice] = domain.listPeople("Alice");
    const [note] = domain.getResearchInbox();

    const statusForm = new FormData();
    statusForm.set("status", "researching");
    const statusRes = await app.request(`/notes/${note.id}/status`, {
      method: "POST",
      body: statusForm,
    });
    expect(statusRes.status).toBe(200);
    expect(await statusRes.text()).toContain("researching");

    const proposed = domain.proposeFact({
      person_id: alice.id,
      type: "occupation",
      value: "Librarian",
      note_id: note.id,
    });

    const approveForm = new FormData();
    approveForm.set("confidence", "likely");
    const approveRes = await app.request(`/review/${proposed.id}/approve`, {
      method: "POST",
      body: approveForm,
    });
    expect(approveRes.status).toBe(200);
    expect(await approveRes.text()).toContain("Approved Fact");
  });
});
