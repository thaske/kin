import { Hono } from "hono";
import { treeExists, withTree } from "../db/database";
import { createApiRoutes, createTreesApiRoutes } from "./routes/api";
import { createAssetsRoutes } from "./routes/assets";

export function createApp(): Hono {
  const app = new Hono();

  app.route("/api/trees", createTreesApiRoutes());
  app.route("/api", createApiRoutes());

  const scopedApi = new Hono();
  scopedApi.use("*", async (c, next) => {
    const tree = c.req.param("tree");
    if (!tree || !treeExists(tree)) {
      return c.json({ error: "Tree not found" }, 404);
    }
    return withTree(tree, () => next());
  });
  scopedApi.route("/", createApiRoutes());
  app.route("/t/:tree/api", scopedApi);

  app.route("/", createAssetsRoutes());

  return app;
}
