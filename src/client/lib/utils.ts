import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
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

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 1) return parts[0];
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const monthIdx = Number(parts[1]) - 1;
  const monthName = months[monthIdx] ?? parts[1];
  if (parts.length === 2) return `${monthName} ${parts[0]}`;
  return `${Number(parts[2])} ${monthName} ${parts[0]}`;
}

export function formatLifespan(
  birthDate?: string | null,
  deathDate?: string | null,
): string {
  const b = extractYear(birthDate);
  const d = extractYear(deathDate);
  if (b && d) return `${b} – ${d}`;
  if (b) return `b. ${b}`;
  if (d) return `d. ${d}`;
  return "Dates unknown";
}

export function ageAtEvent(
  birthDate?: string | null,
  eventDate?: string | null,
): number | null {
  const b = extractYear(birthDate);
  const e = extractYear(eventDate);
  if (b === null || e === null || e < b) return null;
  return e - b;
}

export function isImageFile(filename?: string | null): boolean {
  if (!filename) return false;
  return /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(filename);
}

export function formatFactType(type: string): string {
  return type.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}
