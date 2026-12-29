import { getDb } from "../db/database";
import { foldText } from "../shared/foldText";

/** Matches words that begin with each word of the search. */
export function toFtsPrefixQuery(raw: string): string | null {
  const tokens = raw
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/["'*():^]/g, "").trim())
    .filter((token) => token.length > 0);
  return tokens.length > 0
    ? tokens.map((token) => `"${token}"*`).join(" ")
    : null;
}

/**
 * Of the rows `sql` selects as `id` and `text`, those with every word somewhere
 * in them. SQLite can't ignore accents, so the comparing happens here.
 */
export function idsContaining(
  words: string[],
  sql: string,
  params: (string | number)[],
): number[] {
  return getDb()
    .query<{ id: number; text: string }, (string | number)[]>(sql)
    .all(...params)
    .filter(({ text }) => {
      const folded = foldText(text);
      return words.every((word) => folded.includes(word));
    })
    .map(({ id }) => id);
}
