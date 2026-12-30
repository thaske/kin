import { type Context, Hono } from "hono";
import {
  createTree,
  deleteTree,
  getCurrentTreeSlug,
  listTrees,
  renameTree,
  treeExists,
} from "../../db/database";
import { evidence } from "../../domain/evidence";
import {
  addFact,
  deleteFact,
  linkFactToNote,
  unlinkFactFromNote,
  updateFact,
} from "../../domain/facts";
import { extractGedcomFromBuffer, importGedcom } from "../../domain/gedcom";
import { exportGedcom } from "../../domain/gedcom-export";
import {
  addNote,
  deleteNote,
  getNoteById,
  linkNoteToPerson,
  pageNotes,
  removeAttachment,
  unlinkNoteFromPerson,
  updateNote,
} from "../../domain/notes";
import {
  createPerson,
  deletePerson,
  getPersonById,
  isUploadInUse,
  pagePeople,
  personIdForSlug,
  setSelf,
  updatePerson,
} from "../../domain/people";
import { getPersonProfile } from "../../domain/profile";
import {
  changeParentType,
  linkNoteToRelationship,
  removeParentChild,
  removePartnership,
  removeSibling,
  unlinkRelationshipNote,
  updatePartnership,
} from "../../domain/relationships";
import { addRelative } from "../../domain/relatives";
import {
  deleteResearchBrief,
  getResearchBriefById,
  pageResearchBriefs,
  saveResearchBrief,
} from "../../domain/research";
import { getTreeData } from "../../domain/tree";
import { DEFAULT_TREE_SLUG } from "../../shared/types";
import { createBackup } from "../../storage/backup";
import {
  deleteUpload,
  resolveUploadPath,
  saveUpload,
  withAttachments,
} from "../../storage/uploads";
import { notifyAllTrees, notifyChange, openEventStream } from "../events";
import { handleApiError, readBody, readFile } from "../http";
import {
  addFactSchema,
  addNoteSchema,
  addRelativeSchema,
  changeParentTypeSchema,
  createPersonSchema,
  idSchema,
  importSchema,
  linkNoteSchema,
  noteFilterSchema,
  pageSchema,
  peopleQuerySchema,
  relationshipNoteSchema,
  researchBriefFilterSchema,
  saveResearchBriefSchema,
  selfSchema,
  tagPersonSchema,
  treeNameSchema,
  updateFactSchema,
  updateNoteSchema,
  updatePartnershipSchema,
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
  if (photo && !/\.(png|jpe?g|gif|webp|avif)$/i.test(photo.name)) {
    throw new Error("Choose a PNG, JPEG, GIF, WebP or AVIF photo.");
  }
  return photo;
}

function download(body: BodyInit, type: string, extension: string): Response {
  const today = new Date().toISOString().slice(0, 10);
  const slug = getCurrentTreeSlug();
  const prefix = slug === DEFAULT_TREE_SLUG ? "kin" : `kin-${slug}`;
  return new Response(body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${prefix}-${today}.${extension}"`,
    },
  });
}

function registerPeopleApi(api: Hono): void {
  api.get("/people", (c) =>
    c.json(pagePeople(peopleQuerySchema.parse(c.req.query()))),
  );

  api.post("/people", async (c) => {
    const body = await readBody(c);
    const input = createPersonSchema.parse(body);
    const person = await withUpload(readPhoto(body), (photo_path) =>
      createPerson({ ...input, photo_path }),
    );
    return c.json(person, 201);
  });

  api.get("/people/:id", (c) => {
    const key = c.req.param("id");
    const id =
      personIdForSlug(key) ?? (/^\d+$/.test(key) ? idParam(c) : undefined);
    const profile = id ? getPersonProfile(id) : null;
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
    const { created_by, ...input } = addRelativeSchema.parse(
      await c.req.json(),
    );
    return c.json(addRelative(idParam(c), input, created_by), 201);
  });

  api.delete("/people/:id/siblings/:siblingId", (c) => {
    removeSibling(idParam(c), idParam(c, "siblingId"));
    return c.json({ ok: true });
  });

  api.post("/relationship-notes", async (c) => {
    linkNoteToRelationship(relationshipNoteSchema.parse(await c.req.json()));
    return c.json({ ok: true }, 201);
  });

  api.delete("/relationship-notes/:id", (c) => {
    unlinkRelationshipNote(idParam(c));
    return c.json({ ok: true });
  });

  api.patch("/people/:id/parents/:parentId", async (c) => {
    const { expected, type } = changeParentTypeSchema.parse(await c.req.json());
    changeParentType(idParam(c, "parentId"), idParam(c), expected, type);
    return c.json({ ok: true });
  });

  api.delete("/people/:id/parents/:parentId", (c) => {
    removeParentChild(idParam(c, "parentId"), idParam(c));
    return c.json({ ok: true });
  });

  api.delete("/people/:id/children/:childId", (c) => {
    removeParentChild(idParam(c), idParam(c, "childId"));
    return c.json({ ok: true });
  });

  api.patch("/people/:id/partners/:partnershipId", async (c) => {
    const { expected, ...next } = updatePartnershipSchema.parse(
      await c.req.json(),
    );
    return c.json(
      updatePartnership(idParam(c, "partnershipId"), expected, next),
    );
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

  api.delete("/facts/:id/notes/:noteId", (c) => {
    unlinkFactFromNote(idParam(c), idParam(c, "noteId"));
    return c.json({ ok: true });
  });
}

function noteFiles(body: Record<string, unknown>): File[] {
  return [body.file, body.files]
    .flat()
    .filter((item): item is File => item instanceof File);
}

function registerNotesApi(api: Hono): void {
  api.get("/notes", (c) => {
    const query = c.req.query();
    return c.json(
      pageNotes(noteFilterSchema.parse(query), pageSchema.parse(query)),
    );
  });

  api.get("/notes/:id", (c) => {
    const note = getNoteById(idParam(c));
    return note ? c.json(note) : c.json({ error: "Note not found" }, 404);
  });

  api.post("/notes", async (c) => {
    const body = await readBody(c);
    const input = addNoteSchema.parse(body);
    const note = await withAttachments(noteFiles(body), (files) =>
      addNote(input, files),
    );
    return c.json(note, 201);
  });

  api.patch("/notes/:id", async (c) => {
    const body = await readBody(c);
    const input = updateNoteSchema.parse(body);
    const note = await withAttachments(noteFiles(body), (files) =>
      updateNote(idParam(c), input, files),
    );
    return c.json(note);
  });

  api.get("/notes/:id/attachments/:attachmentId", async (c) => {
    const attachmentId = idParam(c, "attachmentId");
    const attachment = getNoteById(idParam(c))?.attachments.find(
      (a) => a.id === attachmentId,
    );
    if (!attachment) return c.notFound();
    const file = Bun.file(resolveUploadPath(attachment.file_path));
    if (!(await file.exists())) return c.notFound();
    const filename = encodeURIComponent(attachment.original_name).replace(
      /['()*]/g,
      (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    return new Response(file, {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
        "Cache-Control": "no-store",
      },
    });
  });

  api.delete("/notes/:id/attachments/:attachmentId", async (c) => {
    const attachmentId = idParam(c, "attachmentId");
    await removeUnusedUpload(removeAttachment(idParam(c), attachmentId));
    return c.json({ ok: true });
  });

  api.delete("/notes/:id", async (c) => {
    const noteId = idParam(c);
    const attachments = getNoteById(noteId)?.attachments ?? [];
    deleteNote(noteId);
    for (const file of attachments) await removeUnusedUpload(file.file_path);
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

function registerResearchApi(api: Hono): void {
  api.get("/evidence/:kind/:id", (c) => {
    const kind = c.req.param("kind");
    if (kind !== "note" && kind !== "brief")
      return c.json({ error: "Invalid evidence kind" }, 400);
    return c.json(evidence(kind, idParam(c)));
  });
  api.get("/research-briefs", (c) => {
    const query = c.req.query();
    return c.json(
      pageResearchBriefs(
        researchBriefFilterSchema.parse(query),
        pageSchema.parse(query),
      ),
    );
  });

  api.get("/research-briefs/:id", (c) => {
    const brief = getResearchBriefById(idParam(c));
    return brief
      ? c.json(brief)
      : c.json({ error: "Research brief not found" }, 404);
  });

  api.post("/research-briefs", async (c) => {
    const input = saveResearchBriefSchema.parse(await c.req.json());
    return c.json(saveResearchBrief(input), 201);
  });

  api.patch("/research-briefs/:id", async (c) => {
    const briefId = idParam(c);
    const input = saveResearchBriefSchema.parse(await c.req.json());
    return c.json(saveResearchBrief({ ...input, brief_id: briefId }));
  });

  api.delete("/research-briefs/:id", (c) => {
    deleteResearchBrief(idParam(c));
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

  api.get("/export/gedcom", (c) =>
    download(
      exportGedcom(c.req.query("version") === "7" ? "7.0" : "5.5.1"),
      "text/vnd.familysearch.gedcom",
      "ged",
    ),
  );

  api.get("/backup", async (c) =>
    download(
      await createBackup(c.req.raw.signal),
      "application/gzip",
      "tar.gz",
    ),
  );
}

export function createTreesApiRoutes(): Hono {
  const api = new Hono();
  api.onError(handleApiError);

  api.get("/", (c) => c.json({ trees: listTrees() }));

  api.post("/", async (c) => {
    const { name } = treeNameSchema.parse(await c.req.json());
    const tree = createTree(name);
    notifyAllTrees();
    return c.json(tree, 201);
  });

  api.patch("/:slug", async (c) => {
    const slug = c.req.param("slug");
    if (!treeExists(slug)) return c.json({ error: "Tree not found" }, 404);
    const { name } = treeNameSchema.parse(await c.req.json());
    const tree = renameTree(slug, name);
    notifyAllTrees();
    return c.json(tree);
  });

  api.delete("/:slug", (c) => {
    const slug = c.req.param("slug");
    if (!treeExists(slug)) return c.json({ error: "Tree not found" }, 404);
    deleteTree(slug);
    notifyAllTrees();
    return c.json({ ok: true });
  });

  return api;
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
  registerResearchApi(api);
  registerDataApi(api);

  return api;
}
