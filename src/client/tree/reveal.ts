import type { Hypothesis } from "../../shared/hypotheses";
import type { TreeData } from "../../shared/types";
import { computeTreeLayout, type LayoutNode } from "./layout";
import {
  buildTreeGraph,
  getSiblingIds,
  type TreeGraph,
  type TreeViewState,
  toggleExtraSpouses,
  toggleNodeChildren,
  toggleNodeParents,
  toggleNodeSiblings,
} from "./state";

/** How many family links each connected person is from the nearest target. */
function distancesTo(graph: TreeGraph, targets: number[]) {
  const distances = new Map(targets.map((id) => [id, 0]));
  // A Map also visits the entries added while it is being walked.
  for (const [id, distance] of distances) {
    const relatives = [
      ...(graph.parentsOf.get(id) ?? []).map((edge) => edge.parent_id),
      ...(graph.childrenOf.get(id) ?? []).map((edge) => edge.child_id),
      ...(graph.partnersOf.get(id) ?? []),
      ...getSiblingIds(graph, id),
    ];
    for (const relative of relatives) {
      if (!distances.has(relative)) distances.set(relative, distance + 1);
    }
  }
  return distances;
}

/** The view after pressing each button on a card that would show more people. */
function expansionsOf(
  view: TreeViewState,
  { personId, generation, expanders }: LayoutNode,
): TreeViewState[] {
  const { parents, siblings, children, extraSpouses } = expanders;
  const views: TreeViewState[] = [];
  if (siblings && !siblings.expanded)
    views.push(toggleNodeSiblings(view, personId, generation));
  if (parents && !parents.expanded && parents.count > 0)
    views.push(toggleNodeParents(view, personId, generation));
  if (children && !children.expanded)
    views.push(toggleNodeChildren(view, personId, generation));
  if (extraSpouses?.some((spouse) => !spouse.visible))
    views.push(toggleExtraSpouses(view, personId, extraSpouses));
  return views;
}

/**
 * Opens collapsed branches until any one of `targets` is showing, leaving the
 * rest of the view alone. Null when no branch of this tree leads to them.
 */
export function revealInView(
  data: TreeData,
  view: TreeViewState,
  targets: number[],
): TreeViewState | null {
  const distances = distancesTo(buildTreeGraph(data), targets);
  const distanceOf = (node: LayoutNode) =>
    distances.get(node.personId) ?? Number.POSITIVE_INFINITY;
  const measure = (state: TreeViewState) => {
    const { nodes } = computeTreeLayout(data, state);
    return { state, nodes, nearest: Math.min(...nodes.map(distanceOf)) };
  };

  let current = measure(view);
  while (current.nearest > 0) {
    const { state, nodes, nearest } = current;
    // Every step has to get closer, so this always ends.
    const closer = nodes
      .filter((node) => distanceOf(node) <= nearest + 1)
      .sort((a, b) => distanceOf(a) - distanceOf(b))
      .values()
      .flatMap((node) => expansionsOf(state, node))
      .map(measure)
      .find((next) => next.nearest < nearest);
    if (!closer) return null;
    current = closer;
  }
  return current.state;
}

interface Reveal {
  view: TreeViewState;
  /** Open hypotheses leading from the tree to the one asked for, in order. */
  chain: number[];
}

const sharesPerson = (a: Hypothesis, b: Hypothesis) =>
  [a.person_id, a.relative_id].some(
    (id) => id === b.person_id || id === b.relative_id,
  );

/**
 * Finds a way to show a hypothesis in the current tree, through other open
 * hypotheses when no family link leads there. Null when nothing does.
 */
export function revealHypothesis(
  data: TreeData,
  view: TreeViewState,
  item: Hypothesis,
  items: Hypothesis[],
): Reveal | null {
  const people = [item.person_id, item.relative_id];
  if (item.status !== "open") {
    const next = revealInView(data, view, people);
    // It is not drawn itself, so each of its people needs a branch.
    return (
      next && {
        view: people.reduce(
          (state, id) => revealInView(data, state, [id]) ?? state,
          next,
        ),
        chain: [],
      }
    );
  }
  const open = items.filter((other) => other.status === "open");
  const seen = new Set([item.id]);
  const chains = [[item]];
  // Chains grow from the wanted end, so the first to reach the tree is shortest.
  for (const chain of chains) {
    const [first] = chain;
    const next = revealInView(data, view, [first.person_id, first.relative_id]);
    if (next) return { view: next, chain: chain.map(({ id }) => id) };
    for (const other of open) {
      if (seen.has(other.id) || !sharesPerson(first, other)) continue;
      seen.add(other.id);
      chains.push([other, ...chain]);
    }
  }
  return null;
}

/** The hypotheses that family links or open hypotheses join to this tree. */
export function connectedHypotheses(
  data: TreeData,
  focusId: number,
  items: Hypothesis[],
): Set<number> {
  const family = distancesTo(buildTreeGraph(data), [focusId]);
  const touches = (item: Hypothesis, people: { has(id: number): boolean }) =>
    people.has(item.person_id) || people.has(item.relative_id);
  const connected = new Set(
    items.filter((item) => touches(item, family)).map((item) => item.id),
  );
  const open = items.filter((item) => item.status === "open");
  const joined = open.filter((item) => connected.has(item.id));
  for (const item of joined) {
    for (const other of open) {
      if (connected.has(other.id) || !sharesPerson(item, other)) continue;
      connected.add(other.id);
      joined.push(other);
    }
  }
  return connected;
}
