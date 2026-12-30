import type { Gender, Partnership, TreePerson } from "../../shared/types";
import type { TreeGraph } from "./treeGraph";

/** Steps up to the nearest shared ancestor, then down to the relative. */
interface BloodLine {
  up: number;
  down: number;
  half: boolean;
}

/** Two bloodlines joined by one couple: mine to `near`, `far`'s to the person. */
interface MarriageLink {
  near: BloodLine;
  far: BloodLine;
  relative: TreePerson;
  spouse: TreePerson;
  partnership: Partnership;
}

type Names = readonly [male: string, female: string, neutral: string];

const PARENT: Names = ["father", "mother", "parent"];
const CHILD: Names = ["son", "daughter", "child"];
const SIBLING: Names = ["brother", "sister", "sibling"];
const GRANDPARENT: Names = ["grandfather", "grandmother", "grandparent"];
const GRANDCHILD: Names = ["grandson", "granddaughter", "grandchild"];
const UNCLE: Names = ["uncle", "aunt", "aunt or uncle"];
const NEPHEW: Names = ["nephew", "niece", "niece or nephew"];
const HUSBAND: Names = ["husband", "wife", "spouse"];
const COUSIN_DEGREES = ["first", "second", "third", "fourth", "fifth"];

function pickName(names: Names, gender: Gender | null): string {
  if (gender === "male") return names[0];
  if (gender === "female") return names[1];
  return names[2];
}

function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? undefined : ["th", "st", "nd", "rd"][n % 10];
  return `${n}${suffix ?? "th"}`;
}

/** "great-", "great-great-", then "3rd great-" as genealogists write it. */
function greats(count: number): string {
  return count > 2 ? `${ordinal(count)} great-` : "great-".repeat(count);
}

function cousinName({ up, down }: BloodLine): string {
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  const cousin = `${COUSIN_DEGREES[degree - 1] ?? ordinal(degree)} cousin`;
  if (removed === 0) return cousin;
  const times = ["once", "twice"][removed - 1] ?? `${removed} times`;
  return `${cousin} ${times} removed`;
}

function bloodName(line: BloodLine, gender: Gender | null): string {
  const { up, down, half } = line;
  const name = (names: Names) => pickName(names, gender);

  if (down === 0) {
    return up === 1 ? name(PARENT) : greats(up - 2) + name(GRANDPARENT);
  }
  if (up === 0) {
    return down === 1 ? name(CHILD) : greats(down - 2) + name(GRANDCHILD);
  }
  if (up === 1 && down === 1) return (half ? "half-" : "") + name(SIBLING);
  if (down === 1) return greats(up - 2) + name(UNCLE);
  if (up === 1) return greats(down - 2) + name(NEPHEW);
  return cousinName(line);
}

/** Adoptive parents count in full; step-parents are not part of the bloodline. */
function lineParents(graph: TreeGraph, personId: number): number[] {
  return (graph.parentsOf.get(personId) ?? [])
    .filter((e) => e.type !== "step" && graph.peopleById.has(e.parent_id))
    .map((e) => e.parent_id);
}

/** Generations up to every ancestor, counting the person as 0. */
function ancestorsOf(graph: TreeGraph, personId: number): Map<number, number> {
  const distance = new Map([[personId, 0]]);
  // A Map visits entries added while iterating, which makes this breadth-first.
  for (const [id, generations] of distance) {
    for (const parentId of lineParents(graph, id)) {
      if (!distance.has(parentId)) distance.set(parentId, generations + 1);
    }
  }
  return distance;
}

/** Half only when both sides have two known parents; otherwise we can't tell. */
function areHalfSiblings(graph: TreeGraph, a: number, b: number): boolean {
  const parentsA = lineParents(graph, a);
  const parentsB = lineParents(graph, b);
  return (
    parentsA.length === 2 &&
    parentsB.length === 2 &&
    parentsA.filter((id) => parentsB.includes(id)).length === 1
  );
}

function createBloodLineFinder(graph: TreeGraph) {
  const cache = new Map<number, Map<number, number>>();
  const ancestors = (id: number) => {
    const found = cache.get(id) ?? ancestorsOf(graph, id);
    cache.set(id, found);
    return found;
  };

  return (from: number, to: number): BloodLine | null => {
    const theirs = ancestors(to);
    let best: { up: number; down: number } | null = null;
    for (const [id, up] of ancestors(from)) {
      const down = theirs.get(id);
      if (down === undefined) continue;
      if (!best || up + down < best.up + best.down) best = { up, down };
    }
    if (!best) return null;
    const siblings = best.up === 1 && best.down === 1;
    return { ...best, half: siblings && areHalfSiblings(graph, from, to) };
  };
}

const lineLength = (line: BloodLine) => line.up + line.down;

/**
 * Divorced, or ended by its date. An end date in the year one of them died is
 * widowhood, not a separation.
 */
function hasSeparated(graph: TreeGraph, partnership: Partnership): boolean {
  if (partnership.type === "divorced") return true;
  const year = partnership.end_date?.slice(0, 4);
  if (!year) return false;
  return ![partnership.person_a_id, partnership.person_b_id].some((id) =>
    graph.peopleById.get(id)?.death_date?.startsWith(year),
  );
}

/**
 * Everyday words for a marriage link, where one fits. Keyed by the steps up and
 * down to my side of the couple, then from their side to the person.
 */
const IN_LAW_NAMES: Record<string, [prefix: string, Names, suffix: string]> = {
  "0,0 1,0": ["", PARENT, "-in-law"],
  "0,0 1,1": ["", SIBLING, "-in-law"],
  "0,0 0,1": ["step", CHILD, ""],
  "1,0 0,0": ["step", PARENT, ""],
  "1,1 0,0": ["", SIBLING, "-in-law"],
  "0,1 0,0": ["", CHILD, "-in-law"],
  "1,0 0,1": ["step", SIBLING, ""],
};

function inLawName(
  { near, far }: MarriageLink,
  gender: Gender | null,
): string | null {
  const key = `${near.up},${near.down} ${far.up},${far.down}`;
  const entry = IN_LAW_NAMES[key];
  if (!entry) return null;
  const [prefix, names, suffix] = entry;
  return prefix + pickName(names, gender) + suffix;
}

function marriageName(
  graph: TreeGraph,
  link: MarriageLink,
  person: TreePerson,
): string {
  const separated = hasSeparated(graph, link.partnership);
  const everyday = separated ? null : inLawName(link, person.gender);
  if (everyday) return everyday;

  const spouse =
    link.partnership.type === "partner"
      ? "partner"
      : pickName(HUSBAND, link.spouse.gender);
  const chain = [separated ? `former ${spouse}` : spouse];
  if (lineLength(link.near) > 0) {
    chain.unshift(bloodName(link.near, link.relative.gender));
  }
  if (lineLength(link.far) > 0) chain.push(bloodName(link.far, person.gender));
  return chain.join("'s ");
}

function findMarriageName(
  graph: TreeGraph,
  selfId: number,
  person: TreePerson,
  bloodLine: ReturnType<typeof createBloodLineFinder>,
): string | null {
  let best: MarriageLink | null = null;
  let bestLength = Number.POSITIVE_INFINITY;

  for (const partnership of graph.partnershipByPair.values()) {
    const { person_a_id: a, person_b_id: b } = partnership;
    for (const [relativeId, spouseId] of [
      [a, b],
      [b, a],
    ]) {
      const relative = graph.peopleById.get(relativeId);
      const spouse = graph.peopleById.get(spouseId);
      const near = bloodLine(selfId, relativeId);
      const far = near && bloodLine(spouseId, person.id);
      if (!relative || !spouse || !near || !far) continue;
      const length = lineLength(near) + lineLength(far);
      if (length >= bestLength) continue;
      bestLength = length;
      best = { near, far, relative, spouse, partnership };
    }
  }
  return best && marriageName(graph, best, person);
}

function stepName(
  graph: TreeGraph,
  selfId: number,
  person: TreePerson,
): string | null {
  const isStepParent = graph.parentsOf
    .get(selfId)
    ?.some((e) => e.parent_id === person.id && e.type === "step");
  if (isStepParent) return `step${pickName(PARENT, person.gender)}`;
  const isStepChild = graph.childrenOf
    .get(selfId)
    ?.some((e) => e.child_id === person.id && e.type === "step");
  return isStepChild ? `step${pickName(CHILD, person.gender)}` : null;
}

/**
 * What `personId` is to `selfId`: "great-grandfather", "uncle's wife".
 * Looks along bloodlines first, then across a single marriage; null when
 * neither connects them.
 */
export function describeRelationship(
  graph: TreeGraph,
  selfId: number,
  personId: number,
): string | null {
  const person = graph.peopleById.get(personId);
  if (!person || selfId === personId) return null;

  const bloodLine = createBloodLineFinder(graph);
  const line = bloodLine(selfId, personId);
  if (line) return bloodName(line, person.gender);
  return (
    stepName(graph, selfId, person) ??
    findMarriageName(graph, selfId, person, bloodLine)
  );
}
