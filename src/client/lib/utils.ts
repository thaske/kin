import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Fact, Note } from "../../shared/types";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function noteLabel({
  category,
  kind,
}: Partial<Pick<Note, "category" | "kind">>): string {
  if (kind === "lead" && category === "research") return "Research lead";
  if (kind === "hearsay" && category === "memory") return "Family memory";
  if (category === "source" && kind === "lead") return "Potential source";
  if (category) return category[0].toUpperCase() + category.slice(1);
  if (kind === "lead") return "Lead";
  if (kind === "hearsay") return "Hearsay";
  return "";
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
  const first = person.first_name.trim()[0] ?? "";
  const last = (person.last_name ?? "").trim()[0] ?? "";
  return (first + last).toUpperCase() || "?";
}

function extractYear(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const match = /^(\d{4})/.exec(dateStr.trim());
  return match ? Number(match[1]) : null;
}

/** "c." marks approximate dates, which are stored with a trailing "~". */
function formatYear(dateStr?: string | null): string | null {
  const year = extractYear(dateStr);
  if (year === null) return null;
  return dateStr?.endsWith("~") ? `c. ${year}` : String(year);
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

export { matchesPerson } from "../../shared/peopleSearch";

export function isImageFile(filename?: string | null): boolean {
  if (!filename) return false;
  return /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(filename);
}

export function formatFactType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/** Facts an agent suggested that nobody has accepted or rejected yet. */
export function isPendingHint(fact: Fact): boolean {
  return fact.created_by === "agent" && fact.confidence === "proposed";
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
