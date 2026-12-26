import { type Context, Hono } from "hono";
import { addFact, type FactConfidence } from "../../domain/facts";
import { listNoteOptions } from "../../domain/notes";
import {
  createPerson,
  listPeople,
  listPeopleOptions,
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
import { getPendingReviewCount } from "../../domain/review";
import { saveUpload } from "../../storage/uploads";
import { errorMessage, readFile, readId, readIdList, readText } from "../http";
import { renderPeopleListPage, renderPersonProfilePage } from "../views/people";

function renderPeopleList(c: Context, search = "", error?: string) {
  const html = renderPeopleListPage({
    people: listPeople(search),
    search,
    pendingCount: getPendingReviewCount(),
    error,
  });
  return c.html(html, error ? 400 : 200);
}

function renderPersonProfile(c: Context, personId: number, error?: string) {
  const profile = getPersonProfile(personId);
  if (!profile) return c.text("Person not found", 404);

  const html = renderPersonProfilePage({
    profile,
    allPeople: listPeopleOptions(),
    allNotes: listNoteOptions(),
    pendingCount: getPendingReviewCount(),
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

export function createPeopleRoutes(): Hono {
  const routes = new Hono();

  routes.get("/people", (c) => renderPeopleList(c, c.req.query("q") || ""));

  routes.post("/people", async (c) => {
    try {
      const body = await c.req.parseBody();
      const person = createPerson({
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

  routes.get("/people/:id", (c) =>
    renderPersonProfile(c, Number(c.req.param("id"))),
  );

  routes.post("/people/:id/edit", async (c) => {
    const personId = Number(c.req.param("id"));
    return onPersonAction(c, personId, async () => {
      const body = await c.req.parseBody();
      const photo = readFile(body, "photo");
      const photoPath = photo ? await saveUpload(photo) : undefined;

      updatePerson(personId, {
        first_name: readText(body, "first_name") ?? undefined,
        last_name: readText(body, "last_name"),
        birth_date: readText(body, "birth_date"),
        death_date: readText(body, "death_date"),
        bio: readText(body, "bio"),
        ...(photoPath !== undefined ? { photo_path: photoPath } : {}),
      });
    });
  });

  routes.post("/people/:id/parents", async (c) => {
    const childId = Number(c.req.param("id"));
    return onPersonAction(c, childId, async () => {
      const body = await c.req.parseBody();
      const type = (readText(body, "type") ?? "biological") as ParentChildType;
      addParentChild(readId(body, "parent_id"), childId, type);
    });
  });

  routes.post("/people/:id/parents/:parentId/delete", (c) => {
    const childId = Number(c.req.param("id"));
    removeParentChild(Number(c.req.param("parentId")), childId);
    return c.redirect(`/people/${childId}`);
  });

  routes.post("/people/:id/children", async (c) => {
    const parentId = Number(c.req.param("id"));
    return onPersonAction(c, parentId, async () => {
      const body = await c.req.parseBody();
      const type = (readText(body, "type") ?? "biological") as ParentChildType;
      addParentChild(parentId, readId(body, "child_id"), type);
    });
  });

  routes.post("/people/:id/children/:childId/delete", (c) => {
    const parentId = Number(c.req.param("id"));
    removeParentChild(parentId, Number(c.req.param("childId")));
    return c.redirect(`/people/${parentId}`);
  });

  routes.post("/people/:id/partners", async (c) => {
    const personId = Number(c.req.param("id"));
    return onPersonAction(c, personId, async () => {
      const body = await c.req.parseBody();
      const type = (readText(body, "type") ?? "married") as PartnershipType;
      addPartnership(
        personId,
        readId(body, "partner_id"),
        type,
        readText(body, "start_date"),
        null,
      );
    });
  });

  routes.post("/people/:id/partners/:partnershipId/delete", (c) => {
    const personId = Number(c.req.param("id"));
    removePartnership(Number(c.req.param("partnershipId")));
    return c.redirect(`/people/${personId}`);
  });

  routes.post("/people/:id/facts", async (c) => {
    const personId = Number(c.req.param("id"));
    return onPersonAction(c, personId, async () => {
      const body = await c.req.parseBody({ all: true });
      addFact({
        person_id: personId,
        type: readText(body, "type") ?? "",
        value: readText(body, "value") ?? "",
        date: readText(body, "date"),
        place: readText(body, "place"),
        confidence: (readText(body, "confidence") ??
          "unverified") as FactConfidence,
        note_ids: readIdList(body, "note_ids"),
      });
    });
  });

  return routes;
}
