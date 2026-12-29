/** Letters that Unicode doesn't treat as a base letter plus an accent. */
const PLAIN_LETTERS: Record<string, string> = {
  ł: "l",
  ø: "o",
  đ: "d",
  ð: "d",
  þ: "th",
  ß: "ss",
  æ: "ae",
  œ: "oe",
  ı: "i",
};

/** Text as search compares it: no capitals, accents or apostrophes. */
export function foldText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f'\u2018\u2019\u02bc]/g, "")
    .replace(/[łøđðþßæœı]/g, (letter) => PLAIN_LETTERS[letter])
    .normalize("NFC");
}

/** The separate words of a search, folded. */
export function searchWords(query: string): string[] {
  return foldText(query).split(/\s+/).filter(Boolean);
}

/** Text as duplicate checks compare it: folded, with punctuation ignored. */
export function normalizeText(text: string | null | undefined): string {
  return foldText(text ?? "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
