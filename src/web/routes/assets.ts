import { join, resolve } from "node:path";
import { Hono } from "hono";
import { resolveUploadPath } from "../../storage/uploads";

const CLIENT_DIST_DIR = resolve(import.meta.dir, "../../../dist/client");

export function createAssetsRoutes(): Hono {
  const routes = new Hono();

  routes.get("/uploads/:filename", async (c) => {
    const file = Bun.file(resolveUploadPath(c.req.param("filename")));
    if (!(await file.exists())) return c.text("File not found", 404);
    return new Response(file, {
      headers: {
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  });

  routes.get("*", async (c) => {
    const reqPath = c.req.path === "/" ? "/index.html" : c.req.path;
    const candidate = resolve(CLIENT_DIST_DIR, `.${reqPath}`);

    if (candidate.startsWith(CLIENT_DIST_DIR)) {
      const staticFile = Bun.file(candidate);
      if (await staticFile.exists()) {
        const isAsset = reqPath.startsWith("/assets/");
        return new Response(staticFile, {
          headers: {
            "Cache-Control": isAsset
              ? "public, max-age=31536000, immutable"
              : "no-cache",
          },
        });
      }
    }

    const indexFile = Bun.file(join(CLIENT_DIST_DIR, "index.html"));
    if (await indexFile.exists()) {
      return new Response(indexFile, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-cache",
        },
      });
    }

    return c.text(
      "Frontend build not found. Run `bun run build` or `bun run dev:client`.",
      503,
    );
  });

  return routes;
}
