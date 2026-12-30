import { Database } from "bun:sqlite";
import { AsyncLocalStorage } from "node:async_hooks";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { DEFAULT_TREE_SLUG, type TreeInfo } from "../shared/types";
import { migrate } from "./migrations";
import { backfillSlugs } from "./personSlugs";

// Anchored to the project, as MCP clients start Kin from any folder.
const DATA_DIR = process.env.KIN_DATA_DIR
  ? resolve(process.env.KIN_DATA_DIR)
  : resolve(import.meta.dir, "../../data");
const TREES_DIR = join(DATA_DIR, "trees");
const REGISTRY_PATH = join(DATA_DIR, "trees.json");
const DEFAULT_TREE_NAME = "Main";
const VALID_SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_TREE_NAME = 80;

interface TreeEntry {
  slug: string;
  name: string;
  created_at: string;
}

interface TreeRegistry {
  defaultName?: string;
  trees: TreeEntry[];
}

const treeContext = new AsyncLocalStorage<string>();
const dbInstances = new Map<string, Database>();

/** Runs work scoped to a specific tree's database and uploads directory. */
export function withTree<T>(slug: string, fn: () => T): T {
  return treeContext.run(slug, fn);
}

export function getCurrentTreeSlug(): string {
  return treeContext.getStore() ?? DEFAULT_TREE_SLUG;
}

function getTreeDir(slug = getCurrentTreeSlug()): string {
  if (slug === DEFAULT_TREE_SLUG) return DATA_DIR;
  if (!VALID_SLUG.test(slug)) throw new Error("Invalid tree slug.");
  return join(TREES_DIR, slug);
}

export function getUploadsDir(slug = getCurrentTreeSlug()): string {
  return join(getTreeDir(slug), "uploads");
}

export function ensureDataDirs(slug = getCurrentTreeSlug()): void {
  mkdirSync(getTreeDir(slug), { recursive: true });
  mkdirSync(getUploadsDir(slug), { recursive: true });
}

function readRegistry(): TreeRegistry {
  if (!existsSync(REGISTRY_PATH)) return { trees: [] };
  try {
    const raw = JSON.parse(
      readFileSync(REGISTRY_PATH, "utf8"),
    ) as Partial<TreeRegistry>;
    const trees = Array.isArray(raw.trees)
      ? raw.trees.filter(
          (entry): entry is TreeEntry =>
            typeof entry?.slug === "string" &&
            VALID_SLUG.test(entry.slug) &&
            entry.slug !== DEFAULT_TREE_SLUG &&
            typeof entry?.name === "string" &&
            entry.name.trim().length > 0,
        )
      : [];
    const defaultName =
      typeof raw.defaultName === "string" && raw.defaultName.trim()
        ? raw.defaultName.trim()
        : undefined;
    return { defaultName, trees };
  } catch {
    return { trees: [] };
  }
}

function writeRegistry(registry: TreeRegistry): void {
  mkdirSync(DATA_DIR, { recursive: true });
  const tempPath = `${REGISTRY_PATH}.${crypto.randomUUID()}.tmp`;
  writeFileSync(tempPath, `${JSON.stringify(registry, null, 2)}\n`, "utf8");
  renameSync(tempPath, REGISTRY_PATH);
}

function validateTreeName(rawName: string): string {
  const name = rawName.trim();
  if (!name) throw new Error("Give the tree a name.");
  if (name.length > MAX_TREE_NAME) {
    throw new Error(`Tree name must be ${MAX_TREE_NAME} characters or fewer.`);
  }
  return name;
}

function generateTreeSlug(name: string, taken: Set<string>): string {
  const base =
    name
      .normalize("NFD")
      .replaceAll(/\p{M}/gu, "")
      .replaceAll(/['’]/g, "")
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, "-")
      .replaceAll(/^-+|-+$/g, "")
      .slice(0, 48) || "tree";
  const initial = base === DEFAULT_TREE_SLUG ? "tree" : base;
  if (!taken.has(initial)) return initial;
  for (let i = 2; i < 10_000; i++) {
    const candidate = `${initial}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${initial}-${crypto.randomUUID().slice(0, 8)}`;
}

export function treeExists(slug: string): boolean {
  if (slug === DEFAULT_TREE_SLUG) return true;
  if (!VALID_SLUG.test(slug)) return false;
  return readRegistry().trees.some((entry) => entry.slug === slug);
}

export function getTreeInfo(slug: string): TreeInfo | null {
  if (!treeExists(slug)) return null;
  const registry = readRegistry();
  const is_default = slug === DEFAULT_TREE_SLUG;
  const name = is_default
    ? (registry.defaultName ?? DEFAULT_TREE_NAME)
    : (registry.trees.find((entry) => entry.slug === slug)?.name ?? slug);
  const count =
    getDb(slug)
      .query<{ count: number }, []>("SELECT COUNT(*) AS count FROM people")
      .get()?.count ?? 0;
  return { slug, name, is_default, person_count: count };
}

export function listTrees(): TreeInfo[] {
  const registry = readRegistry();
  const slugs = [DEFAULT_TREE_SLUG, ...registry.trees.map((t) => t.slug)];
  return slugs
    .map((slug) => getTreeInfo(slug))
    .filter((tree): tree is TreeInfo => tree !== null);
}

export function createTree(rawName: string): TreeInfo {
  const name = validateTreeName(rawName);
  const registry = readRegistry();
  const taken = new Set([
    DEFAULT_TREE_SLUG,
    ...registry.trees.map((entry) => entry.slug),
  ]);
  const slug = generateTreeSlug(name, taken);
  registry.trees.push({
    slug,
    name,
    created_at: new Date().toISOString(),
  });
  writeRegistry(registry);
  getDb(slug);
  return { slug, name, is_default: false, person_count: 0 };
}

export function renameTree(slug: string, rawName: string): TreeInfo {
  const name = validateTreeName(rawName);
  const registry = readRegistry();
  if (slug === DEFAULT_TREE_SLUG) {
    registry.defaultName = name;
  } else {
    const entry = registry.trees.find((item) => item.slug === slug);
    if (!entry) throw new Error("Tree not found.");
    entry.name = name;
  }
  writeRegistry(registry);
  const info = getTreeInfo(slug);
  if (!info) throw new Error("Tree not found.");
  return info;
}

export function deleteTree(slug: string): void {
  if (slug === DEFAULT_TREE_SLUG) {
    throw new Error("The main tree cannot be deleted.");
  }
  const registry = readRegistry();
  const index = registry.trees.findIndex((item) => item.slug === slug);
  if (index === -1) throw new Error("Tree not found.");

  const db = dbInstances.get(slug);
  if (db) {
    db.close(false);
    dbInstances.delete(slug);
  }

  registry.trees.splice(index, 1);
  writeRegistry(registry);
  rmSync(getTreeDir(slug), { recursive: true, force: true });
}

export function getDb(slug = getCurrentTreeSlug()): Database {
  const existing = dbInstances.get(slug);
  if (existing) return existing;

  if (!treeExists(slug)) throw new Error(`Tree "${slug}" not found.`);

  ensureDataDirs(slug);
  const dbPath = join(getTreeDir(slug), "family.db");
  const db = new Database(dbPath, { create: true });
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = NORMAL;");
  db.exec("PRAGMA busy_timeout = 5000;");
  // Off while migrating: dropping a rebuilt table would otherwise delete the
  // evidence linked to its rows. It cannot be changed inside the transaction.
  db.exec("PRAGMA foreign_keys = OFF;");

  const schemaPath = join(import.meta.dir, "schema.sql");
  const schemaSql = readFileSync(schemaPath, "utf8");
  db.transaction(() => {
    migrate(db);
    const hadNotesIndex = db
      .query("SELECT 1 FROM sqlite_master WHERE name = 'notes_fts'")
      .get();
    const hadResearchIndex = db
      .query("SELECT 1 FROM sqlite_master WHERE name = 'research_briefs_fts'")
      .get();
    const hadHistoryIndex = db
      .query("SELECT 1 FROM sqlite_master WHERE name = 'record_history_fts'")
      .get();
    db.exec(schemaSql);
    // Older rows must be indexed before an UPDATE trigger can remove their old tokens.
    if (!hadNotesIndex)
      db.exec("INSERT INTO notes_fts(notes_fts) VALUES('rebuild')");
    if (!hadResearchIndex)
      db.exec(
        "INSERT INTO research_briefs_fts(research_briefs_fts) VALUES('rebuild')",
      );
    if (!hadHistoryIndex)
      db.exec(
        "INSERT INTO record_history_fts(record_history_fts) VALUES('rebuild')",
      );
    backfillSlugs(db);
  }).immediate();
  db.exec("PRAGMA foreign_keys = ON;");

  dbInstances.set(slug, db);
  return db;
}
