import { type Context, Hono } from "hono";
import {
  addFact,
  deleteFact,
  type FactConfidence,
  linkFactToNote,
} from "../../domain/facts";
import {
  extractGedcomFromBuffer,
  type GedcomImportMode,
  importGedcom,
} from "../../domain/gedcom";
import {
  addNote,
  deleteNote,
  linkNoteToPerson,
  listAllNotes,
  type NoteKind,
  type NoteStatus,
  unlinkNoteFromPerson,
  updateNoteStatus,
} from "../../domain/notes";
import {
  createPerson,
  deletePerson,
  listPeople,
  updatePerson,
} from "../../domain/people";
import { getPersonProfile } from "../../domain/profile";
import {
  addParentChild,
  addPartnership,
  type ParentChildType,
  type PartnershipType,
  removeParentChild,
  removePartnership,
} from "../../domain/relationships";
import {
  approveProposedFact,
  getPendingReview,
  getPendingReviewCount,
  rejectProposedFact,
} from "../../domain/review";
import { getTreeData } from "../../domain/tree";
import { saveUpload } from "../../storage/uploads";
import { errorMessage, readFile, readIdList, readText } from "../http";

function parseJsonError(c: Context, err: unknown, fallback: string) {
  return c.json({ error: errorMessage(err, fallback) }, 400);
}

function isMultipart(c: Context): boolean {
  const ct = c.req.header("content-type") ?? "";
  return ct.includes("multipart/form-data");
}

function buildPersonUpdateFromForm(
  body: Record<string, string | File | (string | File)[]>,
  photoPath: string | undefined,
) {
  const patch: Record<string, string | null | undefined> = {};
  if (body.first_name !== undefined) {
    patch.first_name = readText(body, "first_name") ?? undefined;
  }
  if (body.last_name !== undefined)
    patch.last_name = readText(body, "last_name");
  if (body.birth_date !== undefined)
    patch.birth_date = readText(body, "birth_date");
  if (body.death_date !== undefined)
    patch.death_date = readText(body, "death_date");
  if (body.bio !== undefined) patch.bio = readText(body, "bio");
  if (body.gender !== undefined) patch.gender = readText(body, "gender");
  if (photoPath !== undefined) patch.photo_path = photoPath;
  return patch;
}

function registerPeopleApi(api: Hono): void {
  api.get("/people", (c) => {
    const q = c.req.query("q") || undefined;
    return c.json(listPeople(q));
  });

  api.post("/people", async (c) => {
    try {
      if (isMultipart(c)) {
        const body = await c.req.parseBody();
        const photo = readFile(body, "photo");
        const photoPath = photo ? await saveUpload(photo) : null;
        const person = createPerson({
          first_name: readText(body, "first_name") ?? "",
          last_name: readText(body, "last_name"),
          birth_date: readText(body, "birth_date"),
          death_date: readText(body, "death_date"),
          bio: readText(body, "bio"),
          gender: readText(body, "gender"),
          photo_path: photoPath,
        });
        return c.json(person, 201);
      }
      const data = await c.req.json();
      const person = createPerson(data);
      return c.json(person, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to create person.");
    }
  });

  api.get("/people/:id", (c) => {
    const profile = getPersonProfile(Number(c.req.param("id")));
    if (!profile) return c.json({ error: "Person not found" }, 404);
    return c.json(profile);
  });

  api.patch("/people/:id", async (c) => {
    const personId = Number(c.req.param("id"));
    try {
      if (isMultipart(c)) {
        const body = await c.req.parseBody();
        const photo = readFile(body, "photo");
        const photoPath = photo ? await saveUpload(photo) : undefined;
        return c.json(
          updatePerson(personId, buildPersonUpdateFromForm(body, photoPath)),
        );
      }
      const data = await c.req.json();
      return c.json(updatePerson(personId, data));
    } catch (err) {
      return parseJsonError(c, err, "Failed to update person.");
    }
  });

  api.delete("/people/:id", (c) => {
    deletePerson(Number(c.req.param("id")));
    return c.json({ ok: true });
  });
}

function registerRelationshipsApi(api: Hono): void {
  api.post("/people/:id/parents", async (c) => {
    const childId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as {
        parent_id: number;
        type?: ParentChildType;
      };
      addParentChild(
        Number(data.parent_id),
        childId,
        data.type ?? "biological",
      );
      return c.json({ ok: true }, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to add parent.");
    }
  });

  api.delete("/people/:id/parents/:parentId", (c) => {
    removeParentChild(
      Number(c.req.param("parentId")),
      Number(c.req.param("id")),
    );
    return c.json({ ok: true });
  });

  api.post("/people/:id/children", async (c) => {
    const parentId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as {
        child_id: number;
        type?: ParentChildType;
      };
      addParentChild(
        parentId,
        Number(data.child_id),
        data.type ?? "biological",
      );
      return c.json({ ok: true }, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to add child.");
    }
  });

  api.delete("/people/:id/children/:childId", (c) => {
    removeParentChild(
      Number(c.req.param("id")),
      Number(c.req.param("childId")),
    );
    return c.json({ ok: true });
  });

  api.post("/people/:id/partners", async (c) => {
    const personId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as {
        partner_id: number;
        type?: PartnershipType;
        start_date?: string | null;
        end_date?: string | null;
      };
      const partnership = addPartnership(
        personId,
        Number(data.partner_id),
        data.type ?? "married",
        data.start_date,
        data.end_date,
      );
      return c.json(partnership, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to add partnership.");
    }
  });

  api.delete("/people/:id/partners/:partnershipId", (c) => {
    removePartnership(Number(c.req.param("partnershipId")));
    return c.json({ ok: true });
  });
}

function registerFactsApi(api: Hono): void {
  api.post("/people/:id/facts", async (c) => {
    const personId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as {
        type: string;
        value: string;
        date?: string | null;
        place?: string | null;
        confidence?: FactConfidence;
        note_ids?: number[];
      };
      const fact = addFact({
        person_id: personId,
        type: data.type,
        value: data.value,
        date: data.date,
        place: data.place,
        confidence: data.confidence ?? "unverified",
        note_ids: data.note_ids,
      });
      return c.json(fact, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to add fact.");
    }
  });

  api.delete("/facts/:id", (c) => {
    deleteFact(Number(c.req.param("id")));
    return c.json({ ok: true });
  });

  api.post("/facts/:id/notes", async (c) => {
    const factId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as { note_id: number };
      linkFactToNote(factId, Number(data.note_id));
      return c.json({ ok: true }, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to link note to fact.");
    }
  });
}

function registerNotesApi(api: Hono): void {
  api.get("/notes", (c) => {
    try {
      const status = (c.req.query("status") || undefined) as
        | NoteStatus
        | undefined;
      const kind = (c.req.query("kind") || undefined) as NoteKind | undefined;
      const q = c.req.query("q") || undefined;
      return c.json(listAllNotes({ status, kind, q }));
    } catch (err) {
      return parseJsonError(c, err, "Failed to list notes.");
    }
  });

  api.post("/notes", async (c) => {
    try {
      if (isMultipart(c)) {
        const body = await c.req.parseBody({ all: true });
        const attachment = readFile(body, "file");
        const filePath = attachment ? await saveUpload(attachment) : null;
        const note = addNote({
          title: readText(body, "title"),
          body: readText(body, "body") ?? "",
          source: readText(body, "source"),
          kind: (readText(body, "kind") ?? "hearsay") as NoteKind,
          status: (readText(body, "status") ?? "inbox") as NoteStatus,
          file_path: filePath,
          person_ids: readIdList(body, "person_ids"),
        });
        return c.json(note, 201);
      }
      const data = await c.req.json();
      const note = addNote(data);
      return c.json(note, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to create note.");
    }
  });

  api.patch("/notes/:id/status", async (c) => {
    const noteId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as { status: NoteStatus };
      const updated = updateNoteStatus(noteId, data.status);
      if (!updated) return c.json({ error: "Note not found" }, 404);
      return c.json(updated);
    } catch (err) {
      return parseJsonError(c, err, "Invalid note status.");
    }
  });

  api.post("/notes/:id/people", async (c) => {
    const noteId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as { person_id: number };
      linkNoteToPerson(noteId, Number(data.person_id));
      return c.json({ ok: true }, 201);
    } catch (err) {
      return parseJsonError(c, err, "Failed to tag person.");
    }
  });

  api.delete("/notes/:id/people/:personId", (c) => {
    unlinkNoteFromPerson(
      Number(c.req.param("id")),
      Number(c.req.param("personId")),
    );
    return c.json({ ok: true });
  });

  api.delete("/notes/:id", (c) => {
    deleteNote(Number(c.req.param("id")));
    return c.json({ ok: true });
  });
}

function registerReviewApi(api: Hono): void {
  api.get("/review", (c) => {
    const items = getPendingReview();
    return c.json({ items, count: items.length });
  });

  api.get("/review/count", (c) => {
    return c.json({ count: getPendingReviewCount() });
  });

  api.post("/review/:id/approve", async (c) => {
    const factId = Number(c.req.param("id"));
    try {
      const data = (await c.req.json()) as { confidence?: string };
      const confidence = data.confidence === "likely" ? "likely" : "unverified";
      const updated = approveProposedFact(factId, confidence);
      if (!updated) return c.json({ error: "Proposed fact not found" }, 404);
      return c.json(updated);
    } catch (err) {
      return parseJsonError(c, err, "Failed to approve fact.");
    }
  });

  api.post("/review/:id/reject", (c) => {
    const factId = Number(c.req.param("id"));
    if (!rejectProposedFact(factId)) {
      return c.json({ error: "Proposed fact not found" }, 404);
    }
    return c.json({ ok: true });
  });
}

function registerImportApi(api: Hono): void {
  api.post("/import/gedcom", async (c) => {
    try {
      const body = await c.req.parseBody();
      const file = readFile(body, "file");
      if (!file) {
        return c.json({ error: "Select a .ged or .zip file to import." }, 400);
      }
      const rawMode = readText(body, "mode");
      const mode: GedcomImportMode =
        rawMode === "replace" ? "replace" : "merge";
      const dryRun = readText(body, "dry_run") === "true";

      const bytes = new Uint8Array(await file.arrayBuffer());
      const gedcomText = extractGedcomFromBuffer(bytes, file.name);
      const result = importGedcom(gedcomText, { mode, dryRun });
      return c.json(result);
    } catch (err) {
      return parseJsonError(c, err, "Failed to import GEDCOM file.");
    }
  });
}

export function createApiRoutes(): Hono {
  const api = new Hono();

  api.get("/tree", (c) => c.json(getTreeData()));
  registerPeopleApi(api);
  registerRelationshipsApi(api);
  registerFactsApi(api);
  registerNotesApi(api);
  registerReviewApi(api);
  registerImportApi(api);

  return api;
}
