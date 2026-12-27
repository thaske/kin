import { constants, lstatSync, realpathSync } from "node:fs";
import { open, unlink, writeFile } from "node:fs/promises";
import {
  basename,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { ensureDataDirs, UPLOADS_DIR } from "../db/database";
import type { Attachment } from "../shared/types";

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function checkSize(size: number): void {
  if (size > MAX_UPLOAD_BYTES)
    throw new Error("Upload exceeds the 10 MB size limit.");
  if (!size) throw new Error("Cannot attach an empty file.");
}

function extension(name: string): string {
  const ext = extname(name).toLowerCase();
  if (!/^\.(pdf|png|jpe?g|gif|webp|avif|txt|md)$/.test(ext)) {
    throw new Error(
      "Choose a PDF, PNG, JPEG, GIF, WebP, AVIF, TXT or MD file.",
    );
  }
  return ext;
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

/** The operator opts in to a single import directory. Never follow links inside it. */
export async function readImportFile(path: string): Promise<File> {
  const configured = process.env.KIN_IMPORT_DIR;
  if (!configured?.trim())
    throw new Error(
      "File import is disabled. Set KIN_IMPORT_DIR to enable it.",
    );
  const root = resolve(configured);
  const rel = relative(root, resolve(root, path));
  if (
    !rel ||
    isAbsolute(rel) ||
    rel.split(sep)[0] === ".." ||
    path.split(/[\\/]/).includes("..")
  ) {
    throw new Error("Choose a file beneath KIN_IMPORT_DIR.");
  }
  extension(rel);
  if (!lstatSync(root).isDirectory())
    throw new Error("KIN_IMPORT_DIR must be a directory, not a link.");
  const base = realpathSync(root);
  let candidate = base;
  for (const part of rel.split(sep)) {
    candidate = join(candidate, part);
    if (lstatSync(candidate).isSymbolicLink())
      throw new Error("Cannot import through a symbolic link.");
  }
  const expected = lstatSync(candidate);
  if (!expected.isFile() || realpathSync(candidate) !== candidate)
    throw new Error("Choose a regular file.");
  checkSize(expected.size);
  const file = await open(
    candidate,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (
      stat.ino !== expected.ino ||
      stat.dev !== expected.dev ||
      !stat.isFile()
    )
      throw new Error("Import file changed.");
    checkSize(stat.size);
    const data = Buffer.alloc(stat.size);
    const { bytesRead } = await file.read(data);
    if (bytesRead !== data.length) throw new Error("Import file changed.");
    return new File([data], basename(candidate));
  } finally {
    await file.close();
  }
}

export function resolveUploadPath(filename: string): string {
  if (
    !/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(filename) ||
    !lstatSync(UPLOADS_DIR).isDirectory()
  ) {
    throw new Error("Invalid upload path.");
  }
  const path = join(UPLOADS_DIR, filename);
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
