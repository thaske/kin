import type {
  ParentChildEdge,
  Partnership,
  TreeData,
  TreePerson,
} from "../../shared/types";

export interface NodeVisibility {
  parents: boolean;
  siblings: boolean;
  children: boolean;
}

export interface TreeViewState {
  focusId: number;
  /** Keyed by `${personId}:${generation}` */
  visibility: Map<string, NodeVisibility>;
  /** Explicit visible spouse IDs per personId */
  visibleSpouses: Map<number, number[]>;
  showAllSpouses: boolean;
}

interface FocusHistoryEntry {
  focusId: number;
  viewState: TreeViewState;
}

export interface TreeFocusHistory {
  entries: FocusHistoryEntry[];
  index: number;
}

export interface TreeGraph {
  peopleById: Map<number, TreePerson>;
  parentsOf: Map<number, ParentChildEdge[]>;
  childrenOf: Map<number, ParentChildEdge[]>;
  partnersOf: Map<number, number[]>;
  partnershipByPair: Map<string, Partnership>;
}

const DEFAULT_VISIBILITY: NodeVisibility = {
  parents: false,
  siblings: false,
  children: false,
};

export function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function visibilityKey(personId: number, generation: number): string {
  return `${personId}:${generation}`;
}

export function sortByBirth(a: TreePerson, b: TreePerson): number {
  return (
    (a.birth_date ?? "9999").localeCompare(b.birth_date ?? "9999") ||
    a.id - b.id
  );
}

export function buildTreeGraph(data: TreeData): TreeGraph {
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

/**
 * Picks a sensible default focus ("home") person for the Family View:
 * prefers the youngest descendant who has parents and no children,
 * falling back to the youngest person with parents, then the first person.
 */
export function pickDefaultFocusId(data: TreeData): number | null {
  if (data.people.length === 0) return null;
  const graph = buildTreeGraph(data);

  const withParents = data.people.filter(
    (p) => (graph.parentsOf.get(p.id)?.length ?? 0) > 0,
  );
  if (withParents.length === 0) return data.people[0].id;

  const leaves = withParents.filter(
    (p) => (graph.childrenOf.get(p.id)?.length ?? 0) === 0,
  );
  const pool = leaves.length > 0 ? leaves : withParents;

  const sorted = [...pool].sort((a, b) => {
    const aBirth = a.birth_date ?? "";
    const bBirth = b.birth_date ?? "";
    if (aBirth !== bBirth) return bBirth.localeCompare(aBirth);
    return a.id - b.id;
  });

  return sorted[0].id;
}

/**
 * Returns up to 2 primary parents for a person, sorted deterministically
 * (biological first, then birth date, then id).
 */
export function getOrderedParentIds(
  graph: TreeGraph,
  personId: number,
): number[] {
  const edges = graph.parentsOf.get(personId) ?? [];
  const seen = new Set<number>();
  const unique: ParentChildEdge[] = [];
  for (const e of edges) {
    if (!seen.has(e.parent_id) && graph.peopleById.has(e.parent_id)) {
      seen.add(e.parent_id);
      unique.push(e);
    }
  }
  unique.sort((a, b) => {
    const aBio = a.type === "biological" ? 0 : 1;
    const bBio = b.type === "biological" ? 0 : 1;
    if (aBio !== bBio) return aBio - bBio;
    const pa = graph.peopleById.get(a.parent_id);
    const pb = graph.peopleById.get(b.parent_id);
    const genderRank = (g: TreePerson["gender"] | undefined) =>
      g === "male" ? 0 : g === "female" ? 2 : 1;
    const gDiff = genderRank(pa?.gender) - genderRank(pb?.gender);
    if (gDiff !== 0) return gDiff;
    if (pa && pb) return sortByBirth(pa, pb);
    return a.parent_id - b.parent_id;
  });
  return unique.slice(0, 2).map((e) => e.parent_id);
}

/**
 * Returns sorted partner IDs for a person (earliest partnership start_date first,
 * then partner birth date, then id).
 */
export function getOrderedPartnerIds(
  graph: TreeGraph,
  personId: number,
): number[] {
  const raw = graph.partnersOf.get(personId) ?? [];
  const unique = Array.from(
    new Set(raw.filter((id) => graph.peopleById.has(id))),
  );
  unique.sort((a, b) => {
    const prA = graph.partnershipByPair.get(pairKey(personId, a));
    const prB = graph.partnershipByPair.get(pairKey(personId, b));
    const dateA = prA?.start_date ?? "9999";
    const dateB = prB?.start_date ?? "9999";
    if (dateA !== dateB) return dateA.localeCompare(dateB);
    const pa = graph.peopleById.get(a);
    const pb = graph.peopleById.get(b);
    if (pa && pb) return sortByBirth(pa, pb);
    return a - b;
  });
  return unique;
}

/**
 * Returns which spouse IDs are currently visible for a person.
 * Matches Ancestry's `showSpouses` + `drawParent`:
 * - If `requiredSpouseId` is given (co-parent), it is always included.
 * - If `showAllSpouses` is true, all partners are shown.
 * - Otherwise uses explicit `visibleSpouses`, defaulting to the first partner.
 */
export function getVisibleSpouseIds(
  graph: TreeGraph,
  state: TreeViewState,
  personId: number,
  requiredSpouseId?: number,
): number[] {
  const all = getOrderedPartnerIds(graph, personId);
  if (all.length === 0) return [];
  if (state.showAllSpouses) return all;

  const explicit = state.visibleSpouses.get(personId);
  if (explicit) {
    const valid = explicit.filter((id) => all.includes(id));
    if (requiredSpouseId && all.includes(requiredSpouseId)) {
      if (!valid.includes(requiredSpouseId)) valid.unshift(requiredSpouseId);
    }
    return valid;
  }

  if (requiredSpouseId && all.includes(requiredSpouseId)) {
    return [requiredSpouseId];
  }
  return [all[0]];
}

/**
 * Returns sibling IDs (excluding `personId`), sorted by birth date.
 * Includes children of either parent (full and half siblings via the person's parents).
 */
export function getSiblingIds(graph: TreeGraph, personId: number): number[] {
  const parentIds = getOrderedParentIds(graph, personId);
  if (parentIds.length === 0) return [];
  const siblingSet = new Set<number>();
  for (const pid of parentIds) {
    for (const edge of graph.childrenOf.get(pid) ?? []) {
      if (edge.child_id !== personId && graph.peopleById.has(edge.child_id)) {
        siblingSet.add(edge.child_id);
      }
    }
  }
  return Array.from(siblingSet).sort((a, b) => {
    const pa = graph.peopleById.get(a);
    const pb = graph.peopleById.get(b);
    if (pa && pb) return sortByBirth(pa, pb);
    return a - b;
  });
}

/**
 * Returns all unique child IDs of a primary person and their visible spouses,
 * ordered by which parent pair they belong to and then birth date.
 */
export function getChildrenOfGroup(
  graph: TreeGraph,
  groupIds: number[],
): number[] {
  const childSet = new Set<number>();
  for (const id of groupIds) {
    for (const edge of graph.childrenOf.get(id) ?? []) {
      if (graph.peopleById.has(edge.child_id)) {
        childSet.add(edge.child_id);
      }
    }
  }

  return Array.from(childSet).sort((a, b) => {
    const rankOf = (childId: number): number => {
      const pIds = new Set(
        (graph.parentsOf.get(childId) ?? []).map((e) => e.parent_id),
      );
      const indices = groupIds
        .map((id, idx) => (pIds.has(id) ? idx : -1))
        .filter((idx) => idx >= 0);
      if (indices.length === 0) return 999;
      return indices.reduce((s, i) => s + i, 0) / indices.length;
    };
    const rDiff = rankOf(a) - rankOf(b);
    if (rDiff !== 0) return rDiff;
    const pa = graph.peopleById.get(a);
    const pb = graph.peopleById.get(b);
    if (pa && pb) return sortByBirth(pa, pb);
    return a - b;
  });
}

export function getNodeVisibility(
  state: TreeViewState,
  personId: number,
  generation: number,
): NodeVisibility {
  return (
    state.visibility.get(visibilityKey(personId, generation)) ??
    DEFAULT_VISIBILITY
  );
}

/**
 * Builds Ancestry's default Family View visibility around `focusId`:
 * - Gen 0 (Focus): parents = true, siblings = true, children = true
 * - Gen +1 (Parents): parents = true (shows Grandparents), siblings = true (shows Aunts/Uncles)
 * - Gen +2 (Grandparents): parents = true (shows Great-Grandparents), siblings = false
 * - Gen +3 (Great-Grandparents): parents = false, siblings = false (collapsed)
 * - Gen -1 (Focus's Children) & Siblings: children = false (collapsed)
 */
export function createInitialTreeViewState(
  data: TreeData,
  focusId: number,
): TreeViewState {
  const graph = buildTreeGraph(data);
  const visibility = new Map<string, NodeVisibility>();
  const shownParents = new Set<number>();

  visibility.set(visibilityKey(focusId, 0), {
    parents: true,
    siblings: true,
    children: true,
  });

  const walkAncestors = (childId: number, childGen: number): void => {
    if (childGen >= 2) return;
    for (const parentId of getOrderedParentIds(graph, childId)) {
      if (shownParents.has(parentId)) continue;
      shownParents.add(parentId);
      const parentGen = childGen + 1;
      visibility.set(visibilityKey(parentId, parentGen), {
        parents: true,
        siblings: childGen === 0,
        children: false,
      });
      walkAncestors(parentId, parentGen);
    }
  };

  walkAncestors(focusId, 0);

  return {
    focusId,
    visibility,
    visibleSpouses: new Map(),
    showAllSpouses: false,
  };
}

function updateVisibility(
  state: TreeViewState,
  personId: number,
  generation: number,
  updater: (prev: NodeVisibility) => NodeVisibility,
): TreeViewState {
  const next = new Map(state.visibility);
  const key = visibilityKey(personId, generation);
  const prev = next.get(key) ?? DEFAULT_VISIBILITY;
  next.set(key, updater(prev));
  return { ...state, visibility: next };
}

/**
 * Matches Ancestry's `ToggleParents(gen)`:
 * - Expanding parents also shows siblings (since they hang off the same parent bus).
 * - Collapsing parents also hides siblings.
 */
export function toggleNodeParents(
  state: TreeViewState,
  personId: number,
  generation: number,
): TreeViewState {
  return updateVisibility(state, personId, generation, (prev) => {
    const nextParents = !prev.parents;
    return {
      ...prev,
      parents: nextParents,
      siblings: nextParents,
    };
  });
}

/**
 * Matches Ancestry's `ToggleSiblings(gen)`:
 * - Expanding siblings ensures parents are visible so siblings connect to them.
 * - Collapsing siblings hides only siblings; parents remain visible.
 */
export function toggleNodeSiblings(
  state: TreeViewState,
  personId: number,
  generation: number,
): TreeViewState {
  return updateVisibility(state, personId, generation, (prev) => {
    const nextSiblings = !prev.siblings;
    return {
      ...prev,
      siblings: nextSiblings,
      parents: nextSiblings ? true : prev.parents,
    };
  });
}

/**
 * Matches Ancestry's `ToggleChildren(gen)`:
 * - Independently expands or collapses a node's descendants.
 */
export function toggleNodeChildren(
  state: TreeViewState,
  personId: number,
  generation: number,
): TreeViewState {
  return updateVisibility(state, personId, generation, (prev) => ({
    ...prev,
    children: !prev.children,
  }));
}

/**
 * Toggles visibility of an additional spouse for a person with multiple partners.
 */
export function togglePersonSpouse(
  state: TreeViewState,
  graph: TreeGraph,
  personId: number,
  spouseId: number,
  currentVisibleIds?: number[],
): TreeViewState {
  const current =
    currentVisibleIds ?? getVisibleSpouseIds(graph, state, personId);
  const nextList = current.includes(spouseId)
    ? current.filter((id) => id !== spouseId)
    : [...current, spouseId];

  const nextMap = new Map(state.visibleSpouses);
  nextMap.set(personId, nextList);
  return { ...state, visibleSpouses: nextMap };
}

/**
 * Shows every extra spouse of a person, or hides all but the first when they
 * are already showing.
 */
export function toggleExtraSpouses(
  state: TreeViewState,
  personId: number,
  spouses: Array<{ person: TreePerson; visible: boolean }>,
): TreeViewState {
  const allVisible = spouses.every((spouse) => spouse.visible);
  const shown = allVisible ? spouses.slice(0, 1) : spouses;
  return {
    ...state,
    visibleSpouses: new Map(state.visibleSpouses).set(
      personId,
      shown.map((spouse) => spouse.person.id),
    ),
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
  const graph = buildTreeGraph(data);
  const related = new Set<number>([focusId]);

  for (const pid of graph.partnersOf.get(focusId) ?? []) {
    related.add(pid);
  }

  walkRelated(focusId, related, (id) =>
    (graph.parentsOf.get(id) ?? []).map((e) => e.parent_id),
  );
  walkRelated(focusId, related, (id) =>
    (graph.childrenOf.get(id) ?? []).map((e) => e.child_id),
  );

  return related;
}

const MAX_FOCUS_HISTORY = 25;

export function createFocusHistory(
  initialState: TreeViewState,
): TreeFocusHistory {
  return {
    entries: [{ focusId: initialState.focusId, viewState: initialState }],
    index: 0,
  };
}

function snapshotHistoryEntry(
  history: TreeFocusHistory,
  currentViewState: TreeViewState,
): FocusHistoryEntry[] {
  const entries = [...history.entries];
  const current = entries[history.index];
  if (current && current.focusId === currentViewState.focusId) {
    entries[history.index] = {
      focusId: currentViewState.focusId,
      viewState: currentViewState,
    };
  }
  return entries;
}

export function pushFocusHistory(
  history: TreeFocusHistory,
  currentViewState: TreeViewState,
  nextViewState: TreeViewState,
  maxLength = MAX_FOCUS_HISTORY,
): TreeFocusHistory {
  const entries = snapshotHistoryEntry(history, currentViewState);
  const current = entries[history.index];

  if (current && current.focusId === nextViewState.focusId) {
    entries[history.index] = {
      focusId: nextViewState.focusId,
      viewState: nextViewState,
    };
    return { entries, index: history.index };
  }

  const nextEntries = [
    ...entries.slice(0, history.index + 1),
    { focusId: nextViewState.focusId, viewState: nextViewState },
  ];
  const trimmed =
    nextEntries.length > maxLength
      ? nextEntries.slice(nextEntries.length - maxLength)
      : nextEntries;

  return {
    entries: trimmed,
    index: trimmed.length - 1,
  };
}

export function jumpFocusHistory(
  history: TreeFocusHistory,
  currentViewState: TreeViewState,
  targetIndex: number,
): TreeFocusHistory {
  if (
    targetIndex < 0 ||
    targetIndex >= history.entries.length ||
    targetIndex === history.index
  ) {
    return history;
  }
  const entries = snapshotHistoryEntry(history, currentViewState);
  return { entries, index: targetIndex };
}

export function pruneFocusHistory(
  history: TreeFocusHistory,
  validPersonIds: Set<number>,
  fallbackState: TreeViewState | null,
): TreeFocusHistory | null {
  const kept: FocusHistoryEntry[] = [];
  let nextIndex = -1;

  for (let i = 0; i < history.entries.length; i++) {
    const entry = history.entries[i];
    if (!validPersonIds.has(entry.focusId)) continue;
    if (kept.length > 0 && kept[kept.length - 1].focusId === entry.focusId) {
      if (i <= history.index) nextIndex = kept.length - 1;
      continue;
    }
    if (i <= history.index) nextIndex = kept.length;
    kept.push(entry);
  }

  if (kept.length === 0) {
    return fallbackState ? createFocusHistory(fallbackState) : null;
  }
  return {
    entries: kept,
    index: Math.max(0, Math.min(nextIndex, kept.length - 1)),
  };
}
