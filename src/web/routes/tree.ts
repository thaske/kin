import { Hono } from "hono";
import { getPendingReviewCount } from "../../domain/review";
import { getTreeData } from "../../domain/tree";
import { renderTreePage } from "../views/tree";

export function createTreeRoutes(): Hono {
  const routes = new Hono();

  routes.get("/tree", (c) => {
    return c.html(renderTreePage({ pendingCount: getPendingReviewCount() }));
  });

  routes.get("/api/tree", (c) => c.json(getTreeData()));

  return routes;
}
