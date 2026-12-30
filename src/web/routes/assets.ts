import { join, resolve } from "node:path";
import { Hono } from "hono";
import { treeExists, withTree } from "../../db/database";
import { resolveUploadPath } from "../../storage/uploads";

const CLIENT_DIST_DIR = resolve(import.meta.dir, "../../../dist/client");

/** Uploads can be any file type, so none may run scripts as part of Kin. */
function uploadHeaders(type: string): Record<string, string> {
  const isPdf = type === "application/pdf";
  const canPreview =
    isPdf ||
    /^image\/(png|jpeg|gif|webp|avif)$|^text\/(plain|csv|markdown)|^application\/json|^audio\/|^video\//.test(
      type,
    );
  return {
    // Each upload gets a new random name and is never changed afterwards.
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": canPreview ? "inline" : "attachment",
    // Browsers refuse to open their PDF viewer inside a sandbox.
    ...(isPdf ? {} : { "Content-Security-Policy": "sandbox" }),
  };
}

export function createAssetsRoutes(): Hono {
  const routes = new Hono();

  async function serveUpload(filename: string) {
    let path: string;
    try {
      path = resolveUploadPath(filename);
    } catch {
      return null;
    }
    const file = Bun.file(path);
    if (!(await file.exists())) return null;
    return new Response(file, { headers: uploadHeaders(file.type) });
  }

  routes.get("/uploads/:filename", async (c) => {
    const response = await serveUpload(c.req.param("filename"));
    return response ?? c.text("File not found", 404);
  });

  routes.get("/t/:tree/uploads/:filename", async (c) => {
    const tree = c.req.param("tree");
    if (!treeExists(tree)) return c.text("File not found", 404);
    const response = await withTree(tree, () =>
      serveUpload(c.req.param("filename")),
    );
    return response ?? c.text("File not found", 404);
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
