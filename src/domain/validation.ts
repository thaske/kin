import { parseDateInput } from "../shared/dates";
import type { CreatedBy, Gender } from "../shared/types";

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

/**
 * The changes an agent may make to a record: it can fill in what is missing,
 * but not replace what is already there.
 */
export function fillBlanks<T extends object>(
  existing: T,
  input: Partial<T>,
  advice = "Use expected for owner-approved profile corrections, update_relationships for link types, or add_fact for date corrections.",
): Partial<T> {
  const changes: Partial<T> = {};
  const taken: string[] = [];
  for (const key of Object.keys(input) as Array<keyof T>) {
    const value = input[key];
    if (value == null || value === existing[key]) continue;
    if (existing[key] == null) changes[key] = value;
    else taken.push(`${String(key)} is already "${existing[key]}"`);
  }
  if (taken.length > 0) {
    throw new Error(`Nothing was saved: ${taken.join("; ")}. ${advice}`);
  }
  return changes;
}

export function parsePartialDate(
  value: string | null | undefined,
  field: string,
): string | null {
  const cleaned = cleanText(value);
  if (!cleaned) return null;
  const date = parseDateInput(cleaned);
  if (!date) {
    throw new Error(
      `Can't read ${field.replace("_", " ")} "${cleaned}". Try "1950", "June 1950", "June 12, 1950", "1950-06-12" or "about 1950".`,
    );
  }
  return date;
}
