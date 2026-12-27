export const ALIAS_TYPES = ["aka", "nickname"];

/** Match every word in any order, e.g. a nickname and a family name. */
export function matchesPerson(
  person: {
    first_name: string;
    last_name?: string | null;
    bio?: string | null;
    aliases?: string[];
  },
  query: string,
): boolean {
  const text = [
    person.first_name,
    person.last_name,
    person.bio,
    ...(person.aliases ?? []),
  ]
    .join(" ")
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
