export type FormBody = Record<string, string | File | (string | File)[]>;

export function readText(body: FormBody, key: string): string | null {
  const value = body[key];
  return typeof value === "string" ? value : null;
}

export function readId(body: FormBody, key: string): number {
  return Number(readText(body, key));
}

export function readIdList(body: FormBody, key: string): number[] {
  const raw = body[key];
  const list = Array.isArray(raw) ? raw : raw !== undefined ? [raw] : [];
  return list.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
}

export function readFile(body: FormBody, key: string): File | null {
  const value = body[key];
  return value instanceof File && value.size > 0 ? value : null;
}

export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}
