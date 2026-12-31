import { DEFAULT_TREE_SLUG } from "../../shared/types";

const TREE_PATH_RE = /^\/t\/([a-z0-9][a-z0-9-]{0,63})(?:\/|$)/;

/** Reads the active tree slug from a URL pathname (or the current location). */
export function treeSlugFromPath(
  pathname = typeof window !== "undefined" ? window.location.pathname : "/",
): string {
  return TREE_PATH_RE.exec(pathname)?.[1] ?? DEFAULT_TREE_SLUG;
}

/** Strips any /t/<slug> prefix so route matching works identically across trees. */
export function stripTreePrefix(pathname: string): string {
  const match = TREE_PATH_RE.exec(pathname);
  if (!match) return pathname;
  const rest = pathname.slice(`/t/${match[1]}`.length);
  return rest || "/";
}

/** Prefix for API, upload and page paths: "" for the main tree, "/t/<slug>" otherwise. */
export function treePrefix(slug = treeSlugFromPath()): string {
  return slug === DEFAULT_TREE_SLUG ? "" : `/t/${slug}`;
}

/** Builds a client route path inside the active (or given) tree. */
export function treePath(path: string, slug = treeSlugFromPath()): string {
  const prefix = treePrefix(slug);
  if (!prefix) return path;
  if (path === "/") return prefix;
  if (path.startsWith("/?")) return `${prefix}${path.slice(1)}`;
  return `${prefix}${path.startsWith("/") ? path : `/${path}`}`;
}

/** Builds a tree-scoped API URL. */
export function apiUrl(path: string, slug = treeSlugFromPath()): string {
  return `${treePrefix(slug)}${path}`;
}

/** Builds a tree-scoped upload URL. */
export function uploadUrl(filename: string, slug = treeSlugFromPath()): string {
  return `${treePrefix(slug)}/uploads/${encodeURIComponent(filename)}`;
}

/** Builds a tree-scoped backup download URL. */
export function backupUrl(slug = treeSlugFromPath()): string {
  return `${treePrefix(slug)}/api/backup`;
}

/** Builds a tree-scoped GEDCOM export download URL. */
export function gedcomExportUrl(
  version?: "7",
  slug = treeSlugFromPath(),
): string {
  const base = `${treePrefix(slug)}/api/export/gedcom`;
  return version === "7" ? `${base}?version=7` : base;
}
