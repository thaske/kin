import { Hono } from "hono";
import { createApiRoutes } from "./routes/api";
import { createAssetsRoutes } from "./routes/assets";

export function createApp(): Hono {
  const app = new Hono();

  app.route("/api", createApiRoutes());
  app.route("/", createAssetsRoutes());

  return app;
}
