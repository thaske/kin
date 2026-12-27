import { type Context, Hono } from "hono";
import {
  addFact,
  deleteFact,
  linkFactToNote,
  updateFact,
} from "../../domain/facts";
import { extractGedcomFromBuffer, importGedcom } from "../../domain/gedcom";
import { exportGedcom } from "../../domain/gedcom-export";
import {
  addNote,
  deleteNote,
  getNoteById,
  linkNoteToPerson,
  listAllNotes,
  unlinkNoteFromPerson,
  updateNote,
} from "../../domain/notes";
import {
  createPerson,
  deletePerson,
  getPersonById,
  isUploadInUse,
  listPeople,
  setSelf,
  updatePerson,
} from "../../domain/people";
import { getPersonProfile } from "../../domain/profile";
import {
  addParentChild,
  addPartnership,
  removeParentChild,
  removePartnership,
} from "../../domain/relationships";
import { addRelative } from "../../domain/relatives";
import {
  approveProposedFact,
  getPendingReview,
  getPendingReviewCount,
  rejectProposedFact,
} from "../../domain/review";
import { getTreeData } from "../../domain/tree";
import { createBackup } from "../../storage/backup";
import { deleteUpload, saveUpload } from "../../storage/uploads";
import { notifyChange, openEventStream } from "../events";
import { handleApiError, readBody, readFile } from "../http";
import {
  addChildSchema,
  addFactSchema,
  addNoteSchema,
  addParentSchema,
  addPartnerSchema,
  addRelativeSchema,
  approveSchema,
  createPersonSchema,
  idSchema,
  importSchema,
  linkNoteSchema,
  noteFilterSchema,
  selfSchema,
  tagPersonSchema,
  updateFactSchema,
  updateNoteSchema,
  updatePersonSchema,
} from "../schemas";

const idParam = (c: Context, name = "id") => idSchema.parse(c.req.param(name));

/** Saves the upload, and removes it again if storing the record fails. */
async function withUpload<T>(
  file: File | null,
  store: (filename: string | undefined) => T,
): Promise<T> {
  const filename = file ? await saveUpload(file) : undefined;
  try {
    return store(filename);
  } catch (err) {
    if (filename) await deleteUpload(filename);
    throw err;
  }
}

async function removeUnusedUpload(filename?: string | null): Promise<void> {
  if (filename && !isUploadInUse(filename)) await deleteUpload(filename);
}

function readPhoto(body: Record<string, unknown>): File | null {
  const photo = readFile(body, "photo");
  if (photo && !photo.type.startsWith("image/")) {
    throw new Error("The photo must be an image file.");
  }
  return photo;
}

function download(body: BodyInit, type: string, extension: string): Response {
  const today = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="kin-${today}.${extension}"`,
    },
  });
}

function registerPeopleApi(api: Hono): void {
  api.get("/people", (c) => c.json(listPeople(c.req.query("q") || undefined)));

  api.post("/people", async (c) => {
    const body = await readBody(c);
    const input = createPersonSchema.parse(body);
    const person = await withUpload(readPhoto(body), (photo_path) =>
      createPerson({ ...input, photo_path }),
    );
    return c.json(person, 201);
  });

  api.get("/people/:id", (c) => {
    const profile = getPersonProfile(idParam(c));
    if (!profile) return c.json({ error: "Person not found" }, 404);
    return c.json(profile);
  });

  api.patch("/people/:id", async (c) => {
    const personId = idParam(c);
    const body = await readBody(c);
    const input = updatePersonSchema.parse(body);
    const previousPhoto = getPersonById(personId)?.photo_path;
    const person = await withUpload(readPhoto(body), (photo_path) =>
      updatePerson(personId, { ...input, photo_path }),
    );
    await removeUnusedUpload(previousPhoto);
    return c.json(person);
  });

  api.delete("/people/:id", async (c) => {
    const personId = idParam(c);
    const photo = getPersonById(personId)?.photo_path;
    deletePerson(personId);
    await removeUnusedUpload(photo);
    return c.json({ ok: true });
  });
}

function registerSelfApi(api: Hono): void {
  api.put("/self", async (c) => {
    setSelf(selfSchema.parse(await c.req.json()).person_id);
    return c.json({ ok: true });
  });
}

function registerRelationshipsApi(api: Hono): void {
  api.post("/people/:id/relatives", async (c) => {
    const input = addRelativeSchema.parse(await c.req.json());
    return c.json(addRelative(idParam(c), input), 201);
  });

  api.post("/people/:id/parents", async (c) => {
    const { parent_id, type } = addParentSchema.parse(await c.req.json());
    addParentChild(parent_id, idParam(c), type);
    return c.json({ ok: true }, 201);
  });

  api.delete("/people/:id/parents/:parentId", (c) => {
    removeParentChild(idParam(c, "parentId"), idParam(c));
    return c.json({ ok: true });
  });

  api.post("/people/:id/children", async (c) => {
    const { child_id, type } = addChildSchema.parse(await c.req.json());
    addParentChild(idParam(c), child_id, type);
    return c.json({ ok: true }, 201);
  });

  api.delete("/people/:id/children/:childId", (c) => {
    removeParentChild(idParam(c), idParam(c, "childId"));
    return c.json({ ok: true });
  });

  api.post("/people/:id/partners", async (c) => {
    const input = addPartnerSchema.parse(await c.req.json());
    const partnership = addPartnership(
      idParam(c),
      input.partner_id,
      input.type,
      input.start_date,
      input.end_date,
    );
    return c.json(partnership, 201);
  });

  api.delete("/people/:id/partners/:partnershipId", (c) => {
    removePartnership(idParam(c, "partnershipId"));
    return c.json({ ok: true });
  });
}

function registerFactsApi(api: Hono): void {
  api.post("/people/:id/facts", async (c) => {
    const input = addFactSchema.parse(await c.req.json());
    return c.json(addFact({ ...input, person_id: idParam(c) }), 201);
  });

  api.patch("/facts/:id", async (c) => {
    const input = updateFactSchema.parse(await c.req.json());
    return c.json(updateFact(idParam(c), input));
  });

  api.delete("/facts/:id", (c) => {
    deleteFact(idParam(c));
    return c.json({ ok: true });
  });

  api.post("/facts/:id/notes", async (c) => {
    const { note_id } = linkNoteSchema.parse(await c.req.json());
    linkFactToNote(idParam(c), note_id);
    return c.json({ ok: true }, 201);
  });
}

function registerNotesApi(api: Hono): void {
  api.get("/notes", (c) =>
    c.json(
      listAllNotes(
        noteFilterSchema.parse({
          status: c.req.query("status") || undefined,
          kind: c.req.query("kind") || undefined,
          q: c.req.query("q") || undefined,
        }),
      ),
    ),
  );

  api.post("/notes", async (c) => {
    const body = await readBody(c);
    const input = addNoteSchema.parse(body);
    const note = await withUpload(readFile(body, "file"), (file_path) =>
      addNote({ ...input, file_path }),
    );
    return c.json(note, 201);
  });

  api.patch("/notes/:id", async (c) => {
    const input = updateNoteSchema.parse(await c.req.json());
    return c.json(updateNote(idParam(c), input));
  });

  api.delete("/notes/:id", async (c) => {
    const noteId = idParam(c);
    const attachment = getNoteById(noteId)?.file_path;
    deleteNote(noteId);
    await removeUnusedUpload(attachment);
    return c.json({ ok: true });
  });

  api.post("/notes/:id/people", async (c) => {
    const { person_id } = tagPersonSchema.parse(await c.req.json());
    linkNoteToPerson(idParam(c), person_id);
    return c.json({ ok: true }, 201);
  });

  api.delete("/notes/:id/people/:personId", (c) => {
    unlinkNoteFromPerson(idParam(c), idParam(c, "personId"));
    return c.json({ ok: true });
  });
}

function registerReviewApi(api: Hono): void {
  api.get("/review", (c) => {
    const items = getPendingReview();
    return c.json({ items, count: items.length });
  });

  api.get("/review/count", (c) => c.json({ count: getPendingReviewCount() }));

  api.post("/review/:id/approve", async (c) => {
    const { confidence } = approveSchema.parse(await c.req.json());
    const updated = approveProposedFact(idParam(c), confidence);
    if (!updated) return c.json({ error: "Proposed fact not found" }, 404);
    return c.json(updated);
  });

  api.post("/review/:id/reject", (c) => {
    if (!rejectProposedFact(idParam(c))) {
      return c.json({ error: "Proposed fact not found" }, 404);
    }
    return c.json({ ok: true });
  });
}

function registerDataApi(api: Hono): void {
  api.post("/import/gedcom", async (c) => {
    const body = await readBody(c);
    const file = readFile(body, "file");
    if (!file) throw new Error("Select a .ged or .zip file to import.");
    const { mode, dry_run } = importSchema.parse(body);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const gedcomText = extractGedcomFromBuffer(bytes, file.name);
    return c.json(
      importGedcom(gedcomText, { mode, dryRun: dry_run === "true" }),
    );
  });

  api.get("/export/gedcom", () =>
    download(exportGedcom(), "text/vnd.familysearch.gedcom", "ged"),
  );

  api.get("/backup", async () =>
    download(await createBackup(), "application/gzip", "tar.gz"),
  );
}

export function createApiRoutes(): Hono {
  const api = new Hono();
  api.onError(handleApiError);

  api.use(async (c, next) => {
    await next();
    if (c.req.method !== "GET" && c.res.ok) notifyChange();
  });

  api.get("/events", () => openEventStream());
  api.get("/tree", (c) => c.json(getTreeData()));
  registerPeopleApi(api);
  registerSelfApi(api);
  registerRelationshipsApi(api);
  registerFactsApi(api);
  registerNotesApi(api);
  registerReviewApi(api);
  registerDataApi(api);

  return api;
}
