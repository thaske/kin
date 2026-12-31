import { Database } from "bun:sqlite";
import {
  createWriteStream,
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { ensureDataDirs, getDb, getUploadsDir } from "../db/database";
import { version } from "../version";

function stageSnapshot(dir: string): void {
  const db = getDb();
  const uploadsDir = getUploadsDir();
  const uploads = join(dir, "uploads");
  mkdirSync(uploads);
  // Block other Kin writers (including MCP) only while pinning the snapshot.
  // VACUUM cannot run inside a transaction, so use a second WAL reader.
  using reader = new Database(db.filename, { readonly: true });
  db.transaction(() => {
    reader.query("VACUUM INTO ?").run(join(dir, "family.db"));
    if (!lstatSync(uploadsDir).isDirectory())
      throw new Error("Invalid uploads directory.");
    // Kin never edits uploads in place. Hard links survive later deletions
    // without copying gigabytes or holding the write lock during compression.
    const staged = new Set<string>();
    for (const entry of readdirSync(uploadsDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      linkSync(join(uploadsDir, entry.name), join(uploads, entry.name));
      staged.add(entry.name);
    }
    const references = db.query<{ path: string | null }, []>(`
      SELECT photo_path AS path FROM people
      UNION ALL SELECT file_path FROM attachments
    `);
    for (const { path } of references.iterate()) {
      if (path && !staged.has(path))
        throw new Error(`Cannot back up missing upload: ${path}`);
    }
  }).immediate();
}

/** Keep agent backups outside served uploads, with no caller-selected path. */
export async function savePrivateBackup() {
  ensureDataDirs();
  const dir = await mkdtemp(join(dirname(getUploadsDir()), "kin-backup-"));
  const path = join(dir, "kin.tar.gz");
  try {
    await pipeline(
      await createBackup(),
      createWriteStream(path, { flags: "wx", mode: 0o600 }),
    );
    return { path, bytes: Bun.file(path).size };
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}

export async function createBackup(
  signal?: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  signal?.throwIfAborted();
  ensureDataDirs();
  // Keep staging on the uploads volume so hard links work.
  const dir = await mkdtemp(join(dirname(getUploadsDir()), ".kin-backup-"));
  const cleanup = () => rm(dir, { recursive: true, force: true });
  try {
    signal?.throwIfAborted();
    stageSnapshot(dir);
    await Bun.write(
      join(dir, "metadata.json"),
      JSON.stringify({ kinVersion: version }),
    );
    const tar = Bun.spawn(
      ["tar", "-czf", "-", "family.db", "uploads", "metadata.json"],
      {
        cwd: dir,
        env: { ...process.env, COPYFILE_DISABLE: "1" },
        stdin: "ignore",
        stdout: "pipe",
        stderr: "inherit",
        signal,
      },
    );
    const output = tar.stdout.getReader();
    const finished = tar.exited.finally(cleanup);
    return new ReadableStream({
      async pull(controller) {
        try {
          const chunk = await output.read();
          if (!chunk.done) {
            controller.enqueue(chunk.value);
            return;
          }
          const status = await finished;
          if (status !== 0)
            throw new Error(`Backup tar exited with status ${status}.`);
          controller.close();
        } catch (error) {
          tar.kill();
          await finished;
          throw error;
        }
      },
      async cancel() {
        tar.kill();
        await output.cancel();
        await finished;
      },
    });
  } catch (error) {
    await cleanup();
    throw error;
  }
}
