import type { Hypothesis } from "../../shared/hypotheses";
import type { TreePerson } from "../../shared/types";
import { GEN_GAP, NODE_HEIGHT, NODE_WIDTH, type TreeLayout } from "./layout";
import type { Point } from "./viewport";

export type HypothesisFilter = "all" | "high" | "off";

interface Candidate extends Point {
  person: TreePerson;
  label: string;
  hypothesisId: number;
}

interface Connection {
  item: Hypothesis;
  path: string;
  badge: Point;
}

function labelFor(relation: Hypothesis["relation"], reverse: boolean) {
  switch (relation) {
    case "parent":
      return reverse ? "Child" : "Parent";
    case "ancestor":
      return reverse ? "Descendant" : "Ancestor";
    case "same_person":
      return "Same person";
    case "relative":
      return "Relative";
    case "sibling":
      return "Sibling";
    case "partner":
      return "Partner";
  }
}

const half = NODE_HEIGHT / 2;
const width = NODE_WIDTH / 2;
const LANE = 24;
function shown(item: Hypothesis, filter: HypothesisFilter, revealed: number[]) {
  return (
    item.status === "open" &&
    (revealed.includes(item.id) ||
      filter === "all" ||
      (filter === "high" && item.confidence === "high"))
  );
}
function place(occupied: Point[], anchor: Point, direction: number): Point {
  const rows = occupied.filter((p) => (p.y - anchor.y) * direction > 0);
  const distance = Math.min(...rows.map((p) => Math.abs(p.y - anchor.y)));
  const y =
    anchor.y +
    direction * (Number.isFinite(distance) ? distance : NODE_HEIGHT + GEN_GAP);
  // Search the preferred row in both directions, keeping expander space free.
  for (let step = 0; ; step++) {
    for (const sign of [1, -1]) {
      const x = anchor.x + sign * step * (NODE_WIDTH + 60);
      if (
        !occupied.some(
          (p) =>
            Math.abs(p.y - y) < NODE_HEIGHT + 24 &&
            Math.abs(p.x - x) < NODE_WIDTH + 40,
        )
      )
        return { x, y };
    }
  }
}

function routeConnection(
  anchor: Point,
  end: Point,
  occupied: Point[],
  badges: Point[],
  bounds: TreeLayout["bounds"],
) {
  // Route in the gutters between rows; offset ports from the expand buttons.
  const side = end.x >= anchor.x ? 1 : -1;
  const dir = end.y > anchor.y ? 1 : -1;
  const x1 = anchor.x + side * 24;
  const x2 = end.x - side * 24;
  const y1 = anchor.y + dir * half;
  const y2 = end.y + (anchor.y === end.y ? dir : -dir) * half;
  // Family lines bend halfway between rows, so keep clear of the middle, unless
  // the badge would then land on the expand button of a card in the same column.
  const stacked = Math.abs(end.x - anchor.x) < width;
  const lane = y1 + dir * (stacked ? GEN_GAP / 2 : LANE);
  const spanning = occupied.some(
    (p) => (p.y - anchor.y) * dir > 0 && (end.y - p.y) * dir > 0,
  );
  const outside = bounds.maxX + 32;
  const route = spanning ? `H${outside} V${y2 - dir * LANE}` : "";
  if (spanning) bounds.maxX = outside;
  const path = `M${x1} ${y1} V${lane} ${route} H${x2} V${y2}`;
  const badge = { x: (x1 + (spanning ? outside : x2)) / 2, y: lane };
  while (
    badges.some(
      (p) => Math.abs(p.x - badge.x) < 30 && Math.abs(p.y - badge.y) < 30,
    )
  )
    badge.x += 30;
  badges.push(badge);
  bounds.minY = Math.min(bounds.minY, lane - 15);
  bounds.maxY = Math.max(bounds.maxY, lane + 15);
  bounds.maxX = Math.max(bounds.maxX, badge.x + 15);
  return { path, badge };
}

function endpoints(
  positionOf: (id: number) => Point | undefined,
  item: Hypothesis,
) {
  const a = positionOf(item.person_id);
  const b = positionOf(item.relative_id);
  if (a)
    return { anchor: a, otherId: item.relative_id, reverse: false, target: b };
  if (b)
    return {
      anchor: b,
      otherId: item.person_id,
      reverse: true,
      target: undefined,
    };
  return null;
}

function rowDirection(item: Hypothesis, reverse: boolean) {
  if (item.relation !== "parent" && item.relation !== "ancestor") return 0;
  return reverse ? 1 : -1;
}

// Previews belong to the overlay only. Never add them to the graph, expanders,
// or positions map: focusing one must still load its own documented family.
export function layoutHypotheses(
  layout: TreeLayout,
  people: Map<number, TreePerson>,
  items: Hypothesis[],
  filter: HypothesisFilter,
  /** A chain asked for by name: drawn in order, whatever the filter says. */
  revealed: number[] = [],
) {
  const bounds = { ...layout.bounds };
  const candidates = new Map<number, Candidate>();
  const connections: Connection[] = [];
  const occupied: Point[] = [...layout.nodes, ...layout.parentSlots];
  const badges: Point[] = [];
  const drawn = new Set<number>();

  function draw(
    item: Hypothesis,
    positionOf: (id: number) => Point | undefined,
  ) {
    const pair = endpoints(positionOf, item);
    if (!pair) return;
    drawn.add(item.id);
    const { anchor, otherId, reverse, target } = pair;
    const other = people.get(otherId);
    if (!other) return;
    let end = target ?? candidates.get(other.id);
    if (!end) {
      const pos = place(occupied, anchor, rowDirection(item, reverse));
      candidates.set(other.id, {
        ...pos,
        person: other,
        label: labelFor(item.relation, reverse),
        hypothesisId: item.id,
      });
      occupied.push(pos);
      end = pos;
      bounds.minX = Math.min(bounds.minX, pos.x - width);
      bounds.maxX = Math.max(bounds.maxX, pos.x + width);
      bounds.minY = Math.min(bounds.minY, pos.y - half);
      bounds.maxY = Math.max(bounds.maxY, pos.y + half);
    }
    connections.push({
      item,
      ...routeConnection(anchor, end, occupied, badges, bounds),
    });
  }
  // Show one hop from the family, not a speculative tree of its own.
  for (const item of items) {
    if (shown(item, filter, revealed))
      draw(item, (id) => layout.positions.get(id));
  }
  // Only a chain that was asked for may continue from one preview to the next.
  for (const id of revealed) {
    const item = items.find((other) => other.id === id);
    if (item?.status === "open" && !drawn.has(id))
      draw(item, (id) => layout.positions.get(id) ?? candidates.get(id));
  }
  return { bounds, candidates, connections };
}
