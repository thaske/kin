import { type Context, Hono } from "hono";
import {
  addNote,
  getResearchInbox,
  type NoteKind,
  type NoteStatus,
  searchNotes,
  updateNoteStatus,
} from "../../domain/notes";
import { listPeopleOptions } from "../../domain/people";
import { getPendingReviewCount } from "../../domain/review";
import { saveUpload } from "../../storage/uploads";
import { errorMessage, readFile, readIdList, readText } from "../http";
import {
  renderInboxPage,
  renderNoteCard,
  renderNotesList,
} from "../views/inbox";

function renderInbox(c: Context, error?: string) {
  const html = renderInboxPage({
    notes: getResearchInbox(),
    people: listPeopleOptions(),
    pendingCount: getPendingReviewCount(),
    error,
  });
  return c.html(html, error ? 400 : 200);
}

export function createInboxRoutes(): Hono {
  const routes = new Hono();

  routes.get("/", (c) => renderInbox(c));

  routes.post("/notes", async (c) => {
    try {
      const body = await c.req.parseBody({ all: true });
      const attachment = readFile(body, "file");
      const filePath = attachment ? await saveUpload(attachment) : null;

      addNote({
        title: readText(body, "title"),
        body: readText(body, "body") ?? "",
        source: readText(body, "source"),
        kind: (readText(body, "kind") ?? "hearsay") as NoteKind,
        file_path: filePath,
        person_ids: readIdList(body, "person_ids"),
      });
      return c.redirect("/");
    } catch (err) {
      return renderInbox(c, errorMessage(err, "Failed to save note."));
    }
  });

  routes.get("/notes/search", (c) => {
    const query = (c.req.query("q") || "").trim();
    const notes = query ? searchNotes(query) : getResearchInbox();
    return c.html(renderNotesList({ notes, query: query || undefined }));
  });

  routes.post("/notes/:id/status", async (c) => {
    const noteId = Number(c.req.param("id"));
    const body = await c.req.parseBody();
    const status = (readText(body, "status") ?? "") as NoteStatus;

    try {
      const updated = updateNoteStatus(noteId, status);
      if (!updated) return c.text("Note not found", 404);
      return c.html(renderNoteCard({ note: updated }));
    } catch (err) {
      return c.text(errorMessage(err, "Invalid status"), 400);
    }
  });

  return routes;
}
