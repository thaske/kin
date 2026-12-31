import { lstatSync, realpathSync, statSync } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { ensureDataDirs, getUploadsDir } from "../db/database";
import type { Attachment } from "../shared/types";

export const MAX_UPLOAD_BYTES = 300 * 1024 * 1024;

function checkSize(size: number): void {
  if (size > MAX_UPLOAD_BYTES)
    throw new Error("Upload exceeds the 300 MB size limit.");
  if (!size) throw new Error("Cannot attach an empty file.");
}

/** Any type is welcome; an unusual extension is left off the stored name. */
function extension(name: string): string {
  return /\.[a-z0-9]{1,10}$/.exec(name.toLowerCase())?.[0] ?? "";
}

export async function saveUpload(file: File): Promise<string> {
  checkSize(file.size);
  const filename = `${crypto.randomUUID()}${extension(file.name)}`;
  ensureDataDirs();
  const path = resolveUploadPath(filename);
  await writeFile(path, await file.bytes(), { flag: "wx" });
  return filename;
}

/** Keep a multipart submission all-or-nothing, including its database write. */
export async function withAttachments<T>(
  files: File[],
  store: (files: Pick<Attachment, "file_path" | "original_name">[]) => T,
): Promise<T> {
  const saved = [];
  try {
    for (const file of files) {
      const original_name = basename(file.name.replaceAll("\\", "/"));
      if (!original_name || /\p{Cc}/u.test(original_name))
        throw new Error("Invalid filename.");
      saved.push({ file_path: await saveUpload(file), original_name });
    }
    return store(saved);
  } catch (error) {
    await Promise.all(saved.map((file) => deleteUpload(file.file_path)));
    throw error;
  }
}

/** The user chooses one directory to import from; nothing outside it is readable. */
export async function readImportFile(path: string): Promise<File> {
  const configured = process.env.KIN_IMPORT_DIR?.trim();
  if (!configured)
    throw new Error(
      "File import is disabled. Set KIN_IMPORT_DIR to enable it.",
    );
  // Compare real paths, so neither ".." nor a link can lead outside.
  const root = realpathSync(configured);
  const target = realpathSync(resolve(root, path));
  if (!target.startsWith(root + sep))
    throw new Error("Choose a file beneath KIN_IMPORT_DIR.");
  const stat = statSync(target);
  if (!stat.isFile()) throw new Error("Choose a regular file.");
  checkSize(stat.size);
  return new File([await Bun.file(target).bytes()], basename(target));
}

export function resolveUploadPath(filename: string): string {
  const uploadsDir = getUploadsDir();
  if (
    !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(filename) ||
    !lstatSync(uploadsDir).isDirectory()
  ) {
    throw new Error("Invalid upload path.");
  }
  const path = join(uploadsDir, filename);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error("Invalid upload file.");
  return path;
}

/** Removes an upload; a file that is already gone is not an error. */
export async function deleteUpload(filename: string): Promise<void> {
  try {
    await unlink(resolveUploadPath(filename));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error(`Could not remove upload ${filename}:`, err);
    }
  }
}
