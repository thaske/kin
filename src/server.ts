import { Hono, type Context } from "hono";
import { basename, join } from "node:path";
import { ensureDataDirs, getDb, UPLOADS_DIR } from "./db";
import * as service from "./service";
import { views } from "./views";

// Initialize database and data directories on startup
getDb();

export const app = new Hono();

const TREE_CLIENT_PATH = join(import.meta.dir, "tree-client.js");

// ---------- Request & Rendering Helpers ----------

type FormBody = Record<string, string | File | (string | File)[]>;

function readText(body: FormBody, key: string): string | null {
  const value = body[key];
  return typeof value === "string" ? value : null;
}

function readId(body: FormBody, key: string): number {
  return Number(readText(body, key));
}

function readIdList(body: FormBody, key: string): number[] {
  const raw = body[key];
  const list = Array.isArray(raw) ? raw : raw !== undefined ? [raw] : [];
  return list.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
}

function readFile(body: FormBody, key: string): File | null {
  const value = body[key];
  return value instanceof File && value.size > 0 ? value : null;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

async function saveUpload(file: File): Promise<string> {
  ensureDataDirs();
  const safeName =
    basename(file.name).replace(/[^a-zA-Z0-9._-]/g, "_") || "upload";
  const filename = `${Date.now()}-${safeName}`;
  await Bun.write(join(UPLOADS_DIR, filename), file);
  return filename;
}

function renderInbox(c: Context, error?: string) {
  const html = views.inbox({
    notes: service.getResearchInbox(),
    people: service.listPeople(),
    pendingCount: service.getPendingReviewCount(),
    error,
  });
  return c.html(html, error ? 400 : 200);
}

function renderPeopleList(c: Context, search = "", error?: string) {
  const html = views.peopleList({
    people: service.listPeople(search),
    search,
    pendingCount: service.getPendingReviewCount(),
    error,
  });
  return c.html(html, error ? 400 : 200);
}

function renderPersonProfile(c: Context, personId: number, error?: string) {
  const profile = service.getPersonProfile(personId);
  if (!profile) return c.text("Person not found", 404);

  const html = views.personProfile({
    profile,
    allPeople: service.listPeople(),
    allNotes: service.listAllNotes(),
    pendingCount: service.getPendingReviewCount(),
    error,
  });
  return c.html(html, error ? 400 : 200);
}

async function onPersonAction(
  c: Context,
  personId: number,
  action: () => Promise<void> | void,
) {
  try {
    await action();
    return c.redirect(`/people/${personId}`);
  } catch (err) {
    return renderPersonProfile(
      c,
      personId,
      errorMessage(err, "Action failed."),
    );
  }
}

// ---------- Static Assets ----------

app.get("/tree.js", () => {
  return new Response(Bun.file(TREE_CLIENT_PATH), {
    headers: { "Content-Type": "application/javascript; charset=utf-8" },
  });
});

app.get("/uploads/:filename", async (c) => {
  const file = Bun.file(join(UPLOADS_DIR, basename(c.req.param("filename"))));
  if (!(await file.exists())) return c.text("File not found", 404);
  return new Response(file);
});

// ---------- Inbox ----------

app.get("/", (c) => renderInbox(c));

app.post("/notes", async (c) => {
  try {
    const body = await c.req.parseBody({ all: true });
    const attachment = readFile(body, "file");
    const filePath = attachment ? await saveUpload(attachment) : null;

    service.addNote({
      title: readText(body, "title"),
      body: readText(body, "body") ?? "",
      source: readText(body, "source"),
      kind: (readText(body, "kind") ?? "hearsay") as service.NoteKind,
      file_path: filePath,
      person_ids: readIdList(body, "person_ids"),
    });
    return c.redirect("/");
  } catch (err) {
    return renderInbox(c, errorMessage(err, "Failed to save note."));
  }
});

app.get("/notes/search", (c) => {
  const query = (c.req.query("q") || "").trim();
  const notes = query ? service.searchNotes(query) : service.getResearchInbox();
  return c.html(views.notesList({ notes, query: query || undefined }));
});

app.post("/notes/:id/status", async (c) => {
  const noteId = Number(c.req.param("id"));
  const body = await c.req.parseBody();
  const status = (readText(body, "status") ?? "") as service.NoteStatus;

  try {
    const updated = service.updateNoteStatus(noteId, status);
    if (!updated) return c.text("Note not found", 404);
    return c.html(views.noteCard({ note: updated }));
  } catch (err) {
    return c.text(errorMessage(err, "Invalid status"), 400);
  }
});

// ---------- People ----------

app.get("/people", (c) => renderPeopleList(c, c.req.query("q") || ""));

app.post("/people", async (c) => {
  try {
    const body = await c.req.parseBody();
    const person = service.createPerson({
      first_name: readText(body, "first_name") ?? "",
      last_name: readText(body, "last_name"),
      birth_date: readText(body, "birth_date"),
      death_date: readText(body, "death_date"),
      bio: readText(body, "bio"),
    });
    return c.redirect(`/people/${person.id}`);
  } catch (err) {
    return renderPeopleList(
      c,
      "",
      errorMessage(err, "Failed to create person."),
    );
  }
});

app.get("/people/:id", (c) =>
  renderPersonProfile(c, Number(c.req.param("id"))),
);

app.post("/people/:id/edit", async (c) => {
  const personId = Number(c.req.param("id"));
  return onPersonAction(c, personId, async () => {
    const body = await c.req.parseBody();
    const photo = readFile(body, "photo");
    const photoPath = photo ? await saveUpload(photo) : undefined;

    service.updatePerson(personId, {
      first_name: readText(body, "first_name") ?? undefined,
      last_name: readText(body, "last_name"),
      birth_date: readText(body, "birth_date"),
      death_date: readText(body, "death_date"),
      bio: readText(body, "bio"),
      ...(photoPath !== undefined ? { photo_path: photoPath } : {}),
    });
  });
});

app.post("/people/:id/parents", async (c) => {
  const childId = Number(c.req.param("id"));
  return onPersonAction(c, childId, async () => {
    const body = await c.req.parseBody();
    const type = (readText(body, "type") ??
      "biological") as service.ParentChildType;
    service.addParentChild(readId(body, "parent_id"), childId, type);
  });
});

app.post("/people/:id/parents/:parentId/delete", (c) => {
  const childId = Number(c.req.param("id"));
  service.removeParentChild(Number(c.req.param("parentId")), childId);
  return c.redirect(`/people/${childId}`);
});

app.post("/people/:id/children", async (c) => {
  const parentId = Number(c.req.param("id"));
  return onPersonAction(c, parentId, async () => {
    const body = await c.req.parseBody();
    const type = (readText(body, "type") ??
      "biological") as service.ParentChildType;
    service.addParentChild(parentId, readId(body, "child_id"), type);
  });
});

app.post("/people/:id/children/:childId/delete", (c) => {
  const parentId = Number(c.req.param("id"));
  service.removeParentChild(parentId, Number(c.req.param("childId")));
  return c.redirect(`/people/${parentId}`);
});

app.post("/people/:id/partners", async (c) => {
  const personId = Number(c.req.param("id"));
  return onPersonAction(c, personId, async () => {
    const body = await c.req.parseBody();
    const type = (readText(body, "type") ??
      "married") as service.PartnershipType;
    service.addPartnership(
      personId,
      readId(body, "partner_id"),
      type,
      readText(body, "start_date"),
      null,
    );
  });
});

app.post("/people/:id/partners/:partnershipId/delete", (c) => {
  const personId = Number(c.req.param("id"));
  service.removePartnership(Number(c.req.param("partnershipId")));
  return c.redirect(`/people/${personId}`);
});

app.post("/people/:id/facts", async (c) => {
  const personId = Number(c.req.param("id"));
  return onPersonAction(c, personId, async () => {
    const body = await c.req.parseBody({ all: true });
    service.addFact({
      person_id: personId,
      type: readText(body, "type") ?? "",
      value: readText(body, "value") ?? "",
      date: readText(body, "date"),
      place: readText(body, "place"),
      confidence: (readText(body, "confidence") ??
        "unverified") as service.FactConfidence,
      note_ids: readIdList(body, "note_ids"),
    });
  });
});

// ---------- Tree ----------

app.get("/tree", (c) => {
  return c.html(views.tree({ pendingCount: service.getPendingReviewCount() }));
});

app.get("/api/tree", (c) => c.json(service.getTreeData()));

// ---------- Agent Review Queue ----------

app.get("/review", (c) => {
  return c.html(
    views.review({
      items: service.getPendingReview(),
      pendingCount: service.getPendingReviewCount(),
    }),
  );
});

app.post("/review/:id/approve", async (c) => {
  const factId = Number(c.req.param("id"));
  const body = await c.req.parseBody();
  const confidence =
    readText(body, "confidence") === "likely" ? "likely" : "unverified";
  const updated = service.approveProposedFact(factId, confidence);
  if (!updated) return c.text("Proposed fact not found", 404);
  return c.html(
    views.reviewStatus(`Approved Fact #${factId} as ${confidence}.`),
  );
});

app.post("/review/:id/reject", (c) => {
  const factId = Number(c.req.param("id"));
  if (!service.rejectProposedFact(factId))
    return c.text("Proposed fact not found", 404);
  return c.html(
    views.reviewStatus(`Rejected and removed proposed Fact #${factId}.`),
  );
});

const port = Number(process.env.PORT || 3000);
if (import.meta.main) {
  console.log(`Kin web app running at http://localhost:${port}`);
}

export default {
  port,
  fetch: app.fetch,
};
