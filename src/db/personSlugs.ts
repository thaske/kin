import type { Database } from "bun:sqlite";

type Name = {
  first_name: string;
  last_name: string | null;
  birth_date: string | null;
};

function slugBase(person: Name): string {
  const name = `${person.first_name} ${person.last_name ?? ""}`
    .normalize("NFKC")
    .toLowerCase()
    .replace(/['’]/gu, "");
  // Keep letters and their combining marks together, including non-Latin scripts.
  const words = name.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu);
  const slug = words?.join("-") || "person";
  return /^\d+$/.test(slug) ? `person-${slug}` : slug;
}

/** Allocate inside the same write transaction as the insert. Never derive a URL on edit. */
export function allocateSlug(db: Database, person: Name): string {
  const taken = db.query(
    "SELECT 1 FROM people WHERE slug = ?1 UNION ALL SELECT 1 FROM person_aliases WHERE slug=?1",
  );
  const base = slugBase(person);
  if (!taken.get(base)) return base;
  const year = person.birth_date?.match(/^\d{4}/)?.[0];
  const stem = year ? `${base}-${year}` : base;
  if (year && !taken.get(stem)) return stem;
  let suffix = 2;
  while (taken.get(`${stem}-${suffix}`)) suffix++;
  return `${stem}-${suffix}`;
}

export function backfillSlugs(db: Database): void {
  const missing = db
    .query<Name & { id: number }, []>(
      "SELECT id, first_name, last_name, birth_date FROM people WHERE slug IS NULL ORDER BY id",
    )
    .all();
  if (!missing.length) return;
  const assign = db.query("UPDATE people SET slug = ? WHERE id = ?");
  for (const person of missing) assign.run(allocateSlug(db, person), person.id);

  // Only rewrite Kin's relative Markdown destinations, never source URLs or prose.
  const lookup = db.query<{ slug: string }, [number]>(
    "SELECT slug FROM people WHERE id = ?",
  );
  const save = db.query("UPDATE notes SET body = ? WHERE id = ?");
  const notes = db
    .query<{ id: number; body: string }, []>(
      "SELECT id, body FROM notes WHERE body LIKE '%](/people/%'",
    )
    .all();
  for (const note of notes) {
    const body = note.body.replace(/\]\(\/people\/(\d+)\)/g, (original, id) => {
      const person = lookup.get(Number(id));
      return person ? `](/people/${person.slug})` : original;
    });
    if (body !== note.body) save.run(body, note.id);
  }
}
