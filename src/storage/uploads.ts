import { unlink } from "node:fs/promises";
import { basename, join } from "node:path";
import { ensureDataDirs, UPLOADS_DIR } from "../db/database";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB

export async function saveUpload(file: File): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Upload exceeds the 10 MB size limit.");
  }
  ensureDataDirs();
  const safeName =
    basename(file.name).replace(/[^a-zA-Z0-9._-]/g, "_") || "upload";
  const filename = `${Date.now()}-${safeName}`;
  await Bun.write(join(UPLOADS_DIR, filename), file);
  return filename;
}

export function resolveUploadPath(filename: string): string {
  return join(UPLOADS_DIR, basename(filename));
}

/** Removes an upload; a file that is already gone is not an error. */
export async function deleteUpload(filename: string): Promise<void> {
  await unlink(resolveUploadPath(filename)).catch((err) => {
    if (err.code !== "ENOENT") {
      console.error(`Could not remove upload ${filename}:`, err);
    }
  });
}
