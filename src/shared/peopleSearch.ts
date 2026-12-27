import { foldText, searchWords } from "./foldText";

export const ALIAS_TYPES = ["aka", "nickname"];

interface SearchablePerson {
  first_name: string;
  last_name?: string | null;
  bio?: string | null;
  aliases?: string[];
}

/** More than any number of exact words can add up to, so typos rank last. */
const TYPO_COST = 1000;

function allowedTypos(word: string): number {
  // A different digit is a different year or number, not a typo.
  if (word.length < 4 || /\d/.test(word)) return 0;
  return word.length < 8 ? 1 : 2;
}

/**
 * The fewest letters to add, drop, change or swap with a neighbor to turn `word`
 * into `name`, or into the start of it. Infinity when that takes over `limit`.
 */
function countTypos(word: string, name: string, limit: number) {
  const none = { whole: Infinity, start: Infinity };
  if (word.length - name.length > limit) return none;
  // Longer beginnings of the name can't be within the limit.
  const width = Math.min(name.length, word.length + limit);
  let beforeLast: number[] = [];
  let last = Array.from({ length: width + 1 }, (_, i) => i);
  for (let i = 1; i <= word.length; i++) {
    const row = [i];
    for (let j = 1; j <= width; j++) {
      const changed = word[i - 1] === name[j - 1] ? 0 : 1;
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + changed);
      if (
        i > 1 &&
        j > 1 &&
        word[i - 1] === name[j - 2] &&
        word[i - 2] === name[j - 1]
      )
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
    }
    if (Math.min(...row) > limit) return none;
    beforeLast = last;
    last = row;
  }
  const within = (typos: number) => (typos <= limit ? typos : Infinity);
  return {
    whole: width === name.length ? within(last[width]) : Infinity,
    start: within(Math.min(...last)),
  };
}

function wordCost(word: string, names: string[], bio: string): number {
  if (names.includes(word)) return 0;
  if (names.some((name) => name.startsWith(word))) return 1;
  if (names.some((name) => name.includes(word))) return 2;
  if (bio.includes(word)) return 3;
  const limit = allowedTypos(word);
  if (limit === 0) return Infinity;
  let cost = Infinity;
  for (const name of names) {
    const { whole, start } = countTypos(word, name, limit);
    cost = Math.min(cost, whole * TYPO_COST);
    // Four letters say too little to guess the rest of a name from.
    if (word.length > 4) cost = Math.min(cost, start * TYPO_COST + 1);
  }
  return cost;
}

/**
 * Ranks the people who match every word of a search, in any order, best first.
 * Names and aliases may be a typo or two off; a bio has to match as written.
 * Equally good matches keep the order they came in.
 */
export function rankPeople<T extends SearchablePerson>(
  people: T[],
  query: string,
): T[] {
  const words = searchWords(query);
  const ranked: { person: T; cost: number }[] = [];
  for (const person of people) {
    const spaced = foldText(
      [person.first_name, person.last_name, ...(person.aliases ?? [])].join(
        " ",
      ),
    ).split(/\s+/);
    // "Smith-Jones" is found by the whole or by either half.
    const names = [
      ...new Set([
        ...spaced,
        ...spaced.flatMap((name) => name.split(/[^\p{L}\p{N}]+/u)),
      ]),
    ].filter(Boolean);
    const bio = foldText(person.bio ?? "");
    let cost = 0;
    for (const word of words) cost += wordCost(word, names, bio);
    if (cost < Infinity) ranked.push({ person, cost });
  }
  return ranked.sort((a, b) => a.cost - b.cost).map(({ person }) => person);
}
