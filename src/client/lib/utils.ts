import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Note } from "../../shared/types";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Tells the dialog around a custom control that there is something to lose. */
export function markEdited(control: HTMLElement | null): void {
  control?.dispatchEvent(new Event("input", { bubbles: true }));
}

export function noteLabel({ category }: Partial<Pick<Note, "category">>) {
  return category ? category[0].toUpperCase() + category.slice(1) : "";
}

export function fullName(person: {
  first_name: string;
  last_name?: string | null;
}): string {
  return [person.first_name, person.last_name].filter(Boolean).join(" ").trim();
}

export function initials(person: {
  first_name: string;
  last_name?: string | null;
}): string {
  // Spread, as indexing would cut an emoji or a rarer character in half.
  const [first = ""] = person.first_name.trim();
  const [last = ""] = (person.last_name ?? "").trim();
  return (first + last).toUpperCase() || "?";
}

function extractYear(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})/.exec(dateStr.trim());
  return match ? Number(match[1]) : null;
}

/** "c." marks approximate dates, which are stored with a trailing "~". */
export function formatYear(dateStr?: string | null): string | null {
  if (!dateStr) return null;
  const s = dateStr.trim();
  const year = extractYear(s);
  if (year !== null) return s.endsWith("~") ? `c. ${year}` : String(year);
  const bounds = s.match(/^(BEF|AFT|CAL|EST) (.+)$/i);
  if (bounds) {
    const y = bounds[2].match(/\b(\d{4})\b/)?.[1];
    if (!y) return null;
    const prefix = { BEF: "bef.", AFT: "aft.", CAL: "c.", EST: "c." }[
      bounds[1].toUpperCase()
    ];
    return `${prefix} ${y}`;
  }
  const range = s.match(/^(?:BET|FROM) (.+?) (?:AND|TO) (.+)$/i);
  if (range) {
    const y1 = range[1].match(/\b(\d{4})\b/)?.[1];
    const y2 = range[2].match(/\b(\d{4})\b/)?.[1];
    if (y1 && y2) return y1 === y2 ? y1 : `${y1}–${y2}`;
    return y1 ?? y2 ?? null;
  }
  return null;
}

export function formatLifespan(
  birthDate?: string | null,
  deathDate?: string | null,
): string {
  const b = formatYear(birthDate);
  const d = formatYear(deathDate);
  if (b && d) return `${b} – ${d}`;
  if (b) return `b. ${b}`;
  if (d) return `d. ${d}`;
  return "";
}

/** The age in years, or null when unknown. Approximate dates give "about 30". */
export function ageAtEvent(
  birthDate?: string | null,
  eventDate?: string | null,
): string | null {
  const b = extractYear(birthDate);
  const e = extractYear(eventDate);
  if (!birthDate || !eventDate || b === null || e === null || e < b)
    return null;
  // Whole dates let us tell whether the birthday had passed; years alone don't.
  const [birthDay, eventDay] = [birthDate.slice(5), eventDate.slice(5)];
  const exact = birthDay.length === 5 && eventDay.length === 5;
  const age = e - b - (exact && eventDay < birthDay ? 1 : 0);
  const approximate = birthDate.endsWith("~") || eventDate.endsWith("~");
  return approximate ? `about ${Math.max(age, 0)}` : String(Math.max(age, 0));
}

export function isImageFile(filename?: string | null): boolean {
  if (!filename) return false;
  return /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(filename);
}

export function formatFactType(type: string): string {
  return type
    .replace(/_/g, " ")
    .replace(/(?<![\p{L}\p{M}\p{N}'’])\p{L}/gu, (ch) => ch.toUpperCase());
}

/** What an edit changed, so saving it keeps what an agent wrote meanwhile. */
export function changedFields<T extends object>(before: T, after: T) {
  return Object.fromEntries(
    Object.entries(after).filter(
      ([key, value]) => value !== before[key as keyof T],
    ),
  ) as Partial<T>;
}

/** The source without the note's title, which imported records repeat in it. */
export function sourceBeyondTitle({
  source,
  title,
}: Pick<Note, "source" | "title">): string | null {
  if (!source || source === title) return null;
  const repeated = ` — ${title}`;
  return title && source.endsWith(repeated)
    ? source.slice(0, -repeated.length)
    : source;
}
