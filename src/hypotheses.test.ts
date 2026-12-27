import { afterAll, afterEach, beforeEach, expect, test, vi } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Hypothesis, HypothesisInput } from "./shared/hypotheses";

// Bun shares the database singleton across test files unless we reset imports.
vi.resetModules();
const previousDir = process.env.KIN_DATA_DIR;
const dir = mkdtempSync(join(tmpdir(), "kin-hypotheses-"));
process.env.KIN_DATA_DIR = dir;
const domain = await import("./domain");
const { getDb } = await import("./db/database");
const { createApp } = await import("./web/app");
const app = createApp();
const db = getDb();

beforeEach(() => db.exec("BEGIN"));
afterEach(() => db.exec("ROLLBACK"));
afterAll(() => {
  db.close();
  vi.resetModules();
  if (previousDir === undefined) delete process.env.KIN_DATA_DIR;
  else process.env.KIN_DATA_DIR = previousDir;
  rmSync(dir, { recursive: true, force: true });
});

function proposal(
  relation: HypothesisInput["relation"] = "parent",
): HypothesisInput {
  return {
    person_id: domain.createPerson({ first_name: "A" }).id,
    relative_id: domain.createPerson({ first_name: "B" }).id,
    relation,
    confidence: "medium",
    support: "Shared address",
    conflicts: "Dates disagree",
    note_ids: [domain.addNote({ body: "Address book" }).id],
  };
}

function resolve(row: Hypothesis, status: Hypothesis["status"]) {
  return domain.resolveHypothesis(row.id, { status, version: row.version });
}

async function request(
  method: string,
  path: string,
  body: unknown,
  status = 200,
) {
  const response = await app.request(`/api/hypotheses${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(status);
  return response.json();
}

test("hypotheses API replaces evidence, rejects stale writes and preserves rejected proposals", async () => {
  const input = proposal();
  await request("POST", "", { ...input, support: " " }, 400);
  await request("POST", "", { ...input, confidence: "proven" }, 400);
  const row = await request("POST", "", input, 201);
  expect(row).toEqual({
    ...input,
    id: expect.any(Number),
    version: 1,
    status: "open",
  });
  const path = `/${row.id}`;
  const edit = { ...input, note_ids: [], support: "New source", version: 1 };
  await request("PUT", path, input, 400);
  const updated = await request("PUT", path, edit);
  expect(updated).toEqual({ ...row, ...edit, version: 2 });
  await request("PUT", path, edit, 400);
  await request(
    "POST",
    `${path}/resolve`,
    { version: 1, status: "confirmed" },
    400,
  );
  const rejected = await request("POST", `${path}/resolve`, {
    version: 2,
    status: "rejected",
  });
  expect(rejected).toEqual({ ...updated, version: 3, status: "rejected" });
  expect(await request("GET", "", undefined)).toEqual([rejected]);
  await request("PUT", path, { ...edit, version: 3 }, 400);
  await request("POST", "", input, 400);
  expect(domain.getParentsOf(input.person_id)).toEqual([]);
  const reopened = await request("POST", `${path}/resolve`, {
    version: 3,
    status: "open",
  });
  expect(reopened).toEqual({ ...updated, version: 4 });
  const confirmed = await request("POST", `${path}/resolve`, {
    version: 4,
    status: "confirmed",
  });
  expect(confirmed).toEqual({ ...updated, version: 5, status: "confirmed" });
  expect(() => resolve(confirmed, "open")).toThrow();
});

test("createHypothesis and updateHypothesis enforce identities, references and symmetric uniqueness", () => {
  const input = proposal("sibling");
  const { person_id, relative_id } = input;
  const reversed = { ...input, person_id: relative_id, relative_id: person_id };
  expect(() =>
    domain.createHypothesis({ ...input, person_id: relative_id }),
  ).toThrow(/different/);
  expect(() =>
    domain.createHypothesis({ ...input, relative_id: 999999 }),
  ).toThrow(/not found/);
  const first = domain.createHypothesis(input);
  expect(() => domain.createHypothesis(reversed)).toThrow(/already exists/);
  const second = domain.createHypothesis({ ...input, relation: "relative" });
  expect(() =>
    domain.updateHypothesis(second.id, {
      ...reversed,
      version: second.version,
    }),
  ).toThrow(/already exists/);
  expect(() =>
    domain.updateHypothesis(first.id, { ...first, note_ids: [999999] }),
  ).toThrow(/not found/);
  expect(domain.listHypotheses()).toEqual([second, first]);
  domain.deleteNote(input.note_ids[0]);
  expect(() => resolve(first, "confirmed")).toThrow(/changed/);
  expect(domain.listHypotheses()[0].note_ids).toEqual([]);
  domain.deletePerson(relative_id);
  expect(domain.listHypotheses()).toEqual([]);
});

for (const relation of ["parent", "sibling", "partner"] as const) {
  test(`resolveHypothesis creates a direct ${relation} link with evidence only on confirmation`, () => {
    const input = proposal(relation);
    const noteId = domain.addNote({ body: "Second source" }).id;
    const row = domain.createHypothesis({
      ...input,
      note_ids: [noteId, ...input.note_ids, noteId],
    });
    expect(row.note_ids).toEqual([noteId, ...input.note_ids]);
    const relatives = () =>
      domain.getRelativesWithEvidence(input.person_id, relation);
    expect(relatives()).toEqual([]);
    const confirmed = resolve(row, "confirmed");
    expect(relatives()).toMatchObject([
      {
        id: input.relative_id,
        relation_type: relation === "parent" ? "unspecified" : relation,
        evidence: [{ id: noteId }, { id: input.note_ids[0] }],
      },
    ]);
    expect(() => resolve(confirmed, "rejected")).toThrow();
    expect(domain.listHypotheses()).toEqual([confirmed]);
  });
}

test("confirmation preserves existing partnership details and evidence", () => {
  const input = proposal("partner");
  const row = domain.createHypothesis(input);
  const union = domain.addPartnership(
    input.person_id,
    input.relative_id,
    "married",
    "1921",
    "1950",
    "agent",
  );
  domain.linkNoteToRelationship({
    ...input,
    relation: "partner",
    note_id: input.note_ids[0],
    explanation: "Original",
  });
  resolve(row, "confirmed");
  expect(domain.listPartnerships()).toEqual([union]);
  expect(
    domain.getRelativesWithEvidence(input.person_id, "partner")[0].evidence,
  ).toMatchObject([{ explanation: "Original" }]);
});

test("confirmation rolls back a new link if evidence cannot be attached", () => {
  const row = domain.createHypothesis(proposal());
  db.exec(`CREATE TEMP TRIGGER fail_evidence BEFORE INSERT ON relationship_notes
    BEGIN SELECT RAISE(ABORT, 'evidence error'); END`);
  expect(() => resolve(row, "confirmed")).toThrow(/evidence error/);
  expect(domain.getParentsOf(row.person_id)).toEqual([]);
  expect(domain.listHypotheses()).toEqual([row]);
});

test("ancestor cycles are checked again against the tree at confirmation", () => {
  const row = domain.createHypothesis(proposal());
  const middle = domain.createPerson({ first_name: "C" });
  domain.addParentChild(row.person_id, middle.id);
  domain.addParentChild(middle.id, row.relative_id);
  expect(() => resolve(row, "confirmed")).toThrow(/ancestor/);
  expect(() =>
    domain.createHypothesis({ ...row, relation: "ancestor" }),
  ).toThrow(/ancestor/);
  expect(domain.listHypotheses()).toEqual([row]);
  expect(resolve(row, "rejected").status).toBe("rejected");
});

test("non-direct confirmation records a conclusion without merging people or inventing links", () => {
  for (const relation of ["ancestor", "same_person", "relative"] as const) {
    const input = proposal(relation);
    const before = domain.getTreeData();
    const confirmed = resolve(domain.createHypothesis(input), "confirmed");
    expect(confirmed.status).toBe("confirmed");
    expect(domain.getTreeData()).toEqual(before);
    expect(domain.getSiblingsOf(input.person_id)).toEqual([]);
  }
});
