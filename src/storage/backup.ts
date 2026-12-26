import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureDataDirs, getDb, UPLOADS_DIR } from "../db/database";

/**
 * Builds a .tar.gz of the database and uploads. To restore, stop Kin and
 * unpack it into the data directory.
 */
export async function createBackup(): Promise<Blob> {
  ensureDataDirs();
  const dir = await mkdtemp(join(tmpdir(), "kin-backup-"));
  try {
    const snapshot = join(dir, "family.db");
    getDb().query(`VACUUM INTO ?`).run(snapshot);

    const files: Record<string, Uint8Array> = {
      "family.db": await Bun.file(snapshot).bytes(),
    };
    for (const entry of await readdir(UPLOADS_DIR, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      files[`uploads/${entry.name}`] = await Bun.file(
        join(UPLOADS_DIR, entry.name),
      ).bytes();
    }
    return await new Bun.Archive(files, { compress: "gzip" }).blob();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
