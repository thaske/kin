import { join } from "node:path";
import { Hono } from "hono";
import { resolveUploadPath } from "../../storage/uploads";

const TREE_CLIENT_PATH = join(import.meta.dir, "../../client/tree.js");

export function createAssetsRoutes(): Hono {
  const routes = new Hono();

  routes.get("/tree.js", () => {
    return new Response(Bun.file(TREE_CLIENT_PATH), {
      headers: {
        "Content-Type": "application/javascript; charset=utf-8",
        "Cache-Control": "public, max-age=300",
      },
    });
  });

  routes.get("/uploads/:filename", async (c) => {
    const file = Bun.file(resolveUploadPath(c.req.param("filename")));
    if (!(await file.exists())) return c.text("File not found", 404);
    return new Response(file, {
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  return routes;
}
