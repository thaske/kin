import { Hono } from "hono";
import {
  approveProposedFact,
  getPendingReview,
  getPendingReviewCount,
  rejectProposedFact,
} from "../../domain/review";
import { readText } from "../http";
import { renderReviewPage, renderReviewStatusCard } from "../views/review";

export function createReviewRoutes(): Hono {
  const routes = new Hono();

  routes.get("/review", (c) => {
    return c.html(
      renderReviewPage({
        items: getPendingReview(),
        pendingCount: getPendingReviewCount(),
      }),
    );
  });

  routes.post("/review/:id/approve", async (c) => {
    const factId = Number(c.req.param("id"));
    const body = await c.req.parseBody();
    const confidence =
      readText(body, "confidence") === "likely" ? "likely" : "unverified";
    const updated = approveProposedFact(factId, confidence);
    if (!updated) return c.text("Proposed fact not found", 404);
    return c.html(
      renderReviewStatusCard(`Approved Fact #${factId} as ${confidence}.`),
    );
  });

  routes.post("/review/:id/reject", (c) => {
    const factId = Number(c.req.param("id"));
    if (!rejectProposedFact(factId))
      return c.text("Proposed fact not found", 404);
    return c.html(
      renderReviewStatusCard(`Rejected and removed proposed Fact #${factId}.`),
    );
  });

  return routes;
}
