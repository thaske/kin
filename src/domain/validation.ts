const PARTIAL_ISO_DATE_RE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

export type CreatedBy = "user" | "agent";
export type Gender = "male" | "female" | "other";

export const VALID_CREATED_BY = new Set<CreatedBy>(["user", "agent"]);

export function parseGender(value: string | null | undefined): Gender | null {
  const cleaned = cleanText(value)?.toLowerCase();
  if (!cleaned) return null;
  if (cleaned === "m" || cleaned === "male") return "male";
  if (cleaned === "f" || cleaned === "female") return "female";
  if (cleaned === "x" || cleaned === "other") return "other";
  if (cleaned === "u" || cleaned === "unknown") return null;
  throw new Error(`Invalid gender: ${value}`);
}

export function cleanText(value: string | null | undefined): string | null {
  if (value == null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function requireText(
  value: string | null | undefined,
  field: string,
): string {
  const cleaned = cleanText(value);
  if (!cleaned) throw new Error(`${field} is required.`);
  return cleaned;
}

export function assertOneOf<T extends string>(
  value: T,
  allowed: Set<T>,
  field: string,
): T {
  if (!allowed.has(value)) throw new Error(`Invalid ${field}: ${value}`);
  return value;
}

export function parsePartialDate(
  value: string | null | undefined,
  field: string,
): string | null {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  if (!PARTIAL_ISO_DATE_RE.test(cleaned)) {
    throw new Error(
      `Invalid ${field} "${cleaned}". Use ISO partial format: YYYY, YYYY-MM, or YYYY-MM-DD.`,
    );
  }
  return cleaned;
}
