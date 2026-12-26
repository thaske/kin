import { basename, join } from "node:path";
import { ensureDataDirs, UPLOADS_DIR } from "../db/database";

export async function saveUpload(file: File): Promise<string> {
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
