import { Hono } from "hono";
import { createAssetsRoutes } from "./routes/assets";
import { createInboxRoutes } from "./routes/inbox";
import { createPeopleRoutes } from "./routes/people";
import { createReviewRoutes } from "./routes/review";
import { createTreeRoutes } from "./routes/tree";

export function createApp(): Hono {
  const app = new Hono();

  app.route("/", createAssetsRoutes());
  app.route("/", createInboxRoutes());
  app.route("/", createPeopleRoutes());
  app.route("/", createTreeRoutes());
  app.route("/", createReviewRoutes());

  return app;
}
