import type {
  ParentChildEdge,
  ParentChildType,
  Partnership,
  PartnershipType,
  TreeData,
  TreePerson,
} from "../api";

export const NODE_WIDTH = 216;
export const NODE_HEIGHT = 82;
const COUPLE_GAP = 34;
const SIBLING_GAP = 42;
const TREE_GAP = 88;
const GEN_GAP = 104;

interface NodePosition {
  x: number; // center X
  y: number; // center Y
}

interface CoupleBar {
  id: string;
  x1: number;
  x2: number;
  y: number;
  midX: number;
  type: PartnershipType;
  personAId: number;
  personBId: number;
}

interface FamilyBus {
  id: string;
  originX: number;
  originY: number;
  railY: number;
  railMinX: number;
  railMaxX: number;
  parentIds: number[];
  drops: Array<{
    childId: number;
    x: number;
    topY: number;
    type: ParentChildType;
  }>;
}

export interface TreeLayout {
  positions: Map<number, NodePosition>;
  coupleBars: CoupleBar[];
  familyBuses: FamilyBus[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

interface LayoutUnit {
  id: string;
  members: TreePerson[];
  children: LayoutUnit[];
  selfWidth: number;
  subtreeWidth: number;
}

interface GraphMaps {
  peopleById: Map<number, TreePerson>;
  parentsOf: Map<number, ParentChildEdge[]>;
  childrenOf: Map<number, ParentChildEdge[]>;
  partnersOf: Map<number, number[]>;
  partnershipByPair: Map<string, Partnership>;
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function buildGraphMaps(data: TreeData): GraphMaps {
  const peopleById = new Map(data.people.map((p) => [p.id, p]));
  const parentsOf = new Map<number, ParentChildEdge[]>();
  const childrenOf = new Map<number, ParentChildEdge[]>();
  const partnersOf = new Map<number, number[]>();
  const partnershipByPair = new Map<string, Partnership>();

  for (const p of data.people) {
    parentsOf.set(p.id, []);
    childrenOf.set(p.id, []);
    partnersOf.set(p.id, []);
  }

  for (const edge of data.parent_child) {
    parentsOf.get(edge.child_id)?.push(edge);
    childrenOf.get(edge.parent_id)?.push(edge);
  }

  for (const pr of data.partnerships) {
    partnersOf.get(pr.person_a_id)?.push(pr.person_b_id);
    partnersOf.get(pr.person_b_id)?.push(pr.person_a_id);
    partnershipByPair.set(pairKey(pr.person_a_id, pr.person_b_id), pr);
  }

  return { peopleById, parentsOf, childrenOf, partnersOf, partnershipByPair };
}

function sortByBirth(a: TreePerson, b: TreePerson): number {
  return (
    (a.birth_date ?? "9999").localeCompare(b.birth_date ?? "9999") ||
    a.id - b.id
  );
}

function collectUnitMembers(
  primaryId: number,
  maps: GraphMaps,
  assigned: Set<number>,
): TreePerson[] {
  const primary = maps.peopleById.get(primaryId);
  if (!primary) return [];
  assigned.add(primaryId);
  const members: TreePerson[] = [primary];

  const partners = maps.partnersOf.get(primaryId) ?? [];
  for (const pid of partners) {
    if (assigned.has(pid)) continue;
    const partner = maps.peopleById.get(pid);
    if (!partner) continue;
    assigned.add(pid);
    members.push(partner);
  }
  return members;
}

function buildSubtreeUnit(
  primaryId: number,
  maps: GraphMaps,
  assigned: Set<number>,
): LayoutUnit {
  const members = collectUnitMembers(primaryId, maps, assigned);
  const memberIds = new Set(members.map((m) => m.id));

  const childIds = new Set<number>();
  for (const m of members) {
    for (const edge of maps.childrenOf.get(m.id) ?? []) {
      if (!memberIds.has(edge.child_id) && !assigned.has(edge.child_id)) {
        childIds.add(edge.child_id);
      }
    }
  }

  const sortedChildren = Array.from(childIds)
    .map((id) => maps.peopleById.get(id))
    .filter((p): p is TreePerson => Boolean(p))
    .sort(sortByBirth);

  const childUnits: LayoutUnit[] = [];
  for (const child of sortedChildren) {
    if (assigned.has(child.id)) continue;
    childUnits.push(buildSubtreeUnit(child.id, maps, assigned));
  }

  const selfWidth =
    members.length * NODE_WIDTH + Math.max(0, members.length - 1) * COUPLE_GAP;
  const childrenWidth =
    childUnits.reduce((sum, u) => sum + u.subtreeWidth, 0) +
    Math.max(0, childUnits.length - 1) * SIBLING_GAP;

  return {
    id: members.map((m) => m.id).join("-"),
    members,
    children: childUnits,
    selfWidth,
    subtreeWidth: Math.max(selfWidth, childrenWidth),
  };
}

function placeUnit(
  unit: LayoutUnit,
  centerX: number,
  depth: number,
  positions: Map<number, NodePosition>,
): void {
  const y = depth * (NODE_HEIGHT + GEN_GAP) + NODE_HEIGHT / 2;
  const startX = centerX - unit.selfWidth / 2;

  unit.members.forEach((member, idx) => {
    positions.set(member.id, {
      x: startX + idx * (NODE_WIDTH + COUPLE_GAP) + NODE_WIDTH / 2,
      y,
    });
  });

  if (unit.children.length === 0) return;

  const totalChildWidth =
    unit.children.reduce((sum, c) => sum + c.subtreeWidth, 0) +
    (unit.children.length - 1) * SIBLING_GAP;
  let cursorX = centerX - totalChildWidth / 2;

  for (const child of unit.children) {
    const childCenter = cursorX + child.subtreeWidth / 2;
    placeUnit(child, childCenter, depth + 1, positions);
    cursorX += child.subtreeWidth + SIBLING_GAP;
  }
}

function buildCoupleBars(
  partnerships: Partnership[],
  positions: Map<number, NodePosition>,
): CoupleBar[] {
  const bars: CoupleBar[] = [];
  for (const pr of partnerships) {
    const posA = positions.get(pr.person_a_id);
    const posB = positions.get(pr.person_b_id);
    if (!posA || !posB) continue;
    const left = posA.x <= posB.x ? posA : posB;
    const right = posA.x <= posB.x ? posB : posA;
    const x1 = left.x + NODE_WIDTH / 2;
    const x2 = right.x - NODE_WIDTH / 2;
    bars.push({
      id: `pr-${pr.id}`,
      x1,
      x2,
      y: (left.y + right.y) / 2,
      midX: (x1 + x2) / 2,
      type: pr.type,
      personAId: pr.person_a_id,
      personBId: pr.person_b_id,
    });
  }
  return bars;
}

interface ParentChildGroup {
  parentIds: number[];
  children: Array<{ childId: number; type: ParentChildType }>;
}

function groupChildrenByParents(
  data: TreeData,
  maps: GraphMaps,
  positions: Map<number, NodePosition>,
): Map<string, ParentChildGroup> {
  const groups = new Map<string, ParentChildGroup>();
  for (const person of data.people) {
    const parentEdges = maps.parentsOf.get(person.id) ?? [];
    const parentIds = parentEdges
      .map((e) => e.parent_id)
      .filter((id) => positions.has(id))
      .sort((a, b) => a - b);
    if (parentIds.length === 0) continue;

    const key = parentIds.join(",");
    const group = groups.get(key) ?? { parentIds, children: [] };
    groups.set(key, group);
    const edgeType = parentEdges.some((e) => e.type === "biological")
      ? "biological"
      : parentEdges[0].type;
    group.children.push({ childId: person.id, type: edgeType });
  }
  return groups;
}

function buildBusForGroup(
  key: string,
  group: ParentChildGroup,
  maps: GraphMaps,
  positions: Map<number, NodePosition>,
): FamilyBus | null {
  const parentPos = group.parentIds
    .map((id) => positions.get(id))
    .filter((p): p is NodePosition => Boolean(p));
  if (parentPos.length === 0) return null;

  const isCouple =
    group.parentIds.length === 2 &&
    maps.partnershipByPair.has(pairKey(group.parentIds[0], group.parentIds[1]));

  const originX = parentPos.reduce((sum, p) => sum + p.x, 0) / parentPos.length;
  const originY = isCouple
    ? (parentPos[0].y + parentPos[1].y) / 2
    : Math.max(...parentPos.map((p) => p.y)) + NODE_HEIGHT / 2;

  const drops = group.children.flatMap((c) => {
    const pos = positions.get(c.childId);
    return pos
      ? [
          {
            childId: c.childId,
            x: pos.x,
            topY: pos.y - NODE_HEIGHT / 2,
            type: c.type,
          },
        ]
      : [];
  });
  if (drops.length === 0) return null;

  const minChildTop = Math.min(...drops.map((d) => d.topY));
  const railY = originY + (minChildTop - originY) * 0.52;
  const allXs = [originX, ...drops.map((d) => d.x)];

  return {
    id: `bus-${key}`,
    originX,
    originY,
    railY,
    railMinX: Math.min(...allXs),
    railMaxX: Math.max(...allXs),
    parentIds: group.parentIds,
    drops,
  };
}

function buildFamilyBuses(
  data: TreeData,
  maps: GraphMaps,
  positions: Map<number, NodePosition>,
): FamilyBus[] {
  const groups = groupChildrenByParents(data, maps, positions);
  const buses: FamilyBus[] = [];
  for (const [key, group] of groups) {
    const bus = buildBusForGroup(key, group, maps, positions);
    if (bus) buses.push(bus);
  }
  return buses;
}

export function computeTreeLayout(data: TreeData): TreeLayout {
  if (data.people.length === 0) {
    return {
      positions: new Map(),
      coupleBars: [],
      familyBuses: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    };
  }

  const maps = buildGraphMaps(data);
  const assigned = new Set<number>();

  // Roots: people with no parents (prefer those whose partner also has no parents)
  const rootCandidates = [...data.people]
    .filter((p) => (maps.parentsOf.get(p.id)?.length ?? 0) === 0)
    .sort((a, b) => {
      const aHasPartnerWithParents = (maps.partnersOf.get(a.id) ?? []).some(
        (pid) => (maps.parentsOf.get(pid)?.length ?? 0) > 0,
      );
      const bHasPartnerWithParents = (maps.partnersOf.get(b.id) ?? []).some(
        (pid) => (maps.parentsOf.get(pid)?.length ?? 0) > 0,
      );
      if (aHasPartnerWithParents !== bHasPartnerWithParents) {
        return aHasPartnerWithParents ? 1 : -1;
      }
      return sortByBirth(a, b);
    });

  const roots: LayoutUnit[] = [];
  for (const person of rootCandidates) {
    if (assigned.has(person.id)) continue;
    roots.push(buildSubtreeUnit(person.id, maps, assigned));
  }

  // Fallback for any people in cycles or remaining unassigned
  for (const person of [...data.people].sort(sortByBirth)) {
    if (assigned.has(person.id)) continue;
    roots.push(buildSubtreeUnit(person.id, maps, assigned));
  }

  const positions = new Map<number, NodePosition>();
  const totalWidth =
    roots.reduce((sum, u) => sum + u.subtreeWidth, 0) +
    Math.max(0, roots.length - 1) * TREE_GAP;

  let cursorX = -totalWidth / 2;
  for (const root of roots) {
    placeUnit(root, cursorX + root.subtreeWidth / 2, 0, positions);
    cursorX += root.subtreeWidth + TREE_GAP;
  }

  const coupleBars = buildCoupleBars(data.partnerships, positions);
  const familyBuses = buildFamilyBuses(data, maps, positions);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const pos of positions.values()) {
    minX = Math.min(minX, pos.x - NODE_WIDTH / 2);
    maxX = Math.max(maxX, pos.x + NODE_WIDTH / 2);
    minY = Math.min(minY, pos.y - NODE_HEIGHT / 2);
    maxY = Math.max(maxY, pos.y + NODE_HEIGHT / 2);
  }

  return {
    positions,
    coupleBars,
    familyBuses,
    bounds: { minX, minY, maxX, maxY },
  };
}

function walkRelated(
  startId: number,
  related: Set<number>,
  nextIds: (id: number) => number[],
): void {
  const queue = [startId];
  while (queue.length > 0) {
    const curr = queue.shift();
    if (curr === undefined) break;
    for (const next of nextIds(curr)) {
      if (!related.has(next)) {
        related.add(next);
        queue.push(next);
      }
    }
  }
}

export function getLineageIds(data: TreeData, focusId: number): Set<number> {
  const maps = buildGraphMaps(data);
  const related = new Set<number>([focusId]);

  for (const pid of maps.partnersOf.get(focusId) ?? []) {
    related.add(pid);
  }

  walkRelated(focusId, related, (id) =>
    (maps.parentsOf.get(id) ?? []).map((e) => e.parent_id),
  );
  walkRelated(focusId, related, (id) =>
    (maps.childrenOf.get(id) ?? []).map((e) => e.child_id),
  );

  return related;
}
