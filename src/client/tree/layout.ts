import type {
  ParentChildType,
  PartnershipType,
  TreeData,
  TreePerson,
} from "../api";
import {
  buildTreeGraph,
  getChildrenOfGroup,
  getNodeVisibility,
  getOrderedParentIds,
  getOrderedPartnerIds,
  getSiblingIds,
  getVisibleSpouseIds,
  pairKey,
  sortByBirth,
  type TreeGraph,
  type TreeViewState,
} from "./state";

export const NODE_WIDTH = 96;
export const NODE_HEIGHT = 144;
const COUPLE_GAP = 32;
const SIBLING_GAP = 56;
const GEN_GAP = 72;

type NodeRole =
  "focus" | "parent-left" | "parent-right" | "sibling" | "child" | "spouse";

type BranchSide = "left" | "right" | "center";

interface NodeExpanders {
  parents?: { expanded: boolean; count: number };
  children?: { expanded: boolean; count: number };
  siblings?: { expanded: boolean; count: number; side: "left" | "right" };
  focusTree?: boolean;
  extraSpouses?: Array<{ person: TreePerson; visible: boolean }>;
}

export interface LayoutNode {
  key: string;
  personId: number;
  person: TreePerson;
  generation: number;
  role: NodeRole;
  x: number; // center X
  y: number; // center Y
  expanders: NodeExpanders;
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
    childKey: string;
    x: number;
    topY: number;
    type: ParentChildType;
  }>;
}

export interface TreeLayout {
  nodes: LayoutNode[];
  nodeByKey: Map<string, LayoutNode>;
  positions: Map<number, { x: number; y: number }>;
  coupleBars: CoupleBar[];
  familyBuses: FamilyBus[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

interface MutableNode {
  key: string;
  personId: number;
  person: TreePerson;
  generation: number;
  role: NodeRole;
  branchSide: BranchSide;
  x: number;
  y: number;
  parentNodeKeys: string[];
  spouseNodeKeys: string[];
}

interface ContourSpan {
  minX: number;
  maxX: number;
}

interface CoupleUnit {
  childNode: MutableNode;
  branchSide: BranchSide;
  nodes: MutableNode[];
  leftParent: MutableNode;
  rightParent: MutableNode | null;
}

function genY(generation: number): number {
  return -generation * (NODE_HEIGHT + GEN_GAP);
}

function shiftNodes(nodes: MutableNode[], dx: number): void {
  if (dx === 0) return;
  for (const n of nodes) n.x += dx;
}

function computeContour(nodes: MutableNode[]): Map<number, ContourSpan> {
  const contour = new Map<number, ContourSpan>();
  for (const n of nodes) {
    const left = n.x - NODE_WIDTH / 2;
    const right = n.x + NODE_WIDTH / 2;
    const span = contour.get(n.generation);
    if (!span) {
      contour.set(n.generation, { minX: left, maxX: right });
    } else {
      span.minX = Math.min(span.minX, left);
      span.maxX = Math.max(span.maxX, right);
    }
  }
  return contour;
}

function shiftBlockToClearRight(
  moving: MutableNode[],
  fixedContour: Map<number, ContourSpan>,
  gap: number,
): void {
  const movingContour = computeContour(moving);
  let requiredShift = Number.NEGATIVE_INFINITY;
  for (const [gen, mSpan] of movingContour) {
    const fSpan = fixedContour.get(gen);
    if (!fSpan) continue;
    requiredShift = Math.max(requiredShift, fSpan.maxX + gap - mSpan.minX);
  }
  if (requiredShift > Number.NEGATIVE_INFINITY) {
    shiftNodes(moving, requiredShift);
  }
}

function shiftBlockToClearLeft(
  moving: MutableNode[],
  fixedContour: Map<number, ContourSpan>,
  gap: number,
): void {
  const movingContour = computeContour(moving);
  let requiredShift = Number.POSITIVE_INFINITY;
  for (const [gen, mSpan] of movingContour) {
    const fSpan = fixedContour.get(gen);
    if (!fSpan) continue;
    requiredShift = Math.min(requiredShift, fSpan.minX - gap - mSpan.maxX);
  }
  if (requiredShift < Number.POSITIVE_INFINITY) {
    shiftNodes(moving, requiredShift);
  }
}

function makeNode(
  person: TreePerson,
  key: string,
  generation: number,
  role: NodeRole,
  branchSide: BranchSide,
  x: number,
): MutableNode {
  return {
    key,
    personId: person.id,
    person,
    generation,
    role,
    branchSide,
    x,
    y: genY(generation),
    parentNodeKeys: [],
    spouseNodeKeys: [],
  };
}

function linkSpousePair(a: MutableNode, b: MutableNode): void {
  if (!a.spouseNodeKeys.includes(b.key)) a.spouseNodeKeys.push(b.key);
  if (!b.spouseNodeKeys.includes(a.key)) b.spouseNodeKeys.push(a.key);
}

interface BuildContext {
  graph: TreeGraph;
  state: TreeViewState;
  allNodes: MutableNode[];
  nodeMap: Map<string, MutableNode>;
  visitedDesc: Set<number>;
  visitedAnc: Set<number>;
  siblingsByAncKey: Map<string, MutableNode[]>;
}

function registerNode(ctx: BuildContext, node: MutableNode): MutableNode {
  ctx.allNodes.push(node);
  ctx.nodeMap.set(node.key, node);
  return node;
}

function attachGroupSpouses(
  ctx: BuildContext,
  primary: MutableNode,
  spouseIds: number[],
): MutableNode[] {
  const spouseNodes: MutableNode[] = [];
  for (const spId of spouseIds) {
    const sp = ctx.graph.peopleById.get(spId);
    if (!sp) continue;
    const spNode = registerNode(
      ctx,
      makeNode(
        sp,
        `${primary.key}S:${spId}`,
        primary.generation,
        "spouse",
        primary.branchSide,
        primary.x,
      ),
    );
    linkSpousePair(primary, spNode);
    spouseNodes.push(spNode);
  }

  // Always place fathers/husbands on the left and mothers/wives on the right
  const visualOrder =
    primary.person.gender === "female"
      ? [
          ...spouseNodes.filter((n) => n.person.gender === "male"),
          primary,
          ...spouseNodes.filter((n) => n.person.gender !== "male"),
        ]
      : [primary, ...spouseNodes];

  const totalWidth =
    visualOrder.length * NODE_WIDTH + (visualOrder.length - 1) * COUPLE_GAP;
  const startX = primary.x - totalWidth / 2 + NODE_WIDTH / 2;
  visualOrder.forEach((n, idx) => {
    n.x = startX + idx * (NODE_WIDTH + COUPLE_GAP);
  });

  // Return with primary at index 0 so callers can reliably reference block[0]
  return [primary, ...spouseNodes];
}

function linkChildToParents(
  graph: TreeGraph,
  childNode: MutableNode,
  candidateParents: MutableNode[],
): void {
  const actualParentIds = new Set(
    (graph.parentsOf.get(childNode.personId) ?? []).map((e) => e.parent_id),
  );
  for (const pn of candidateParents) {
    if (actualParentIds.has(pn.personId)) {
      childNode.parentNodeKeys.push(pn.key);
    }
  }
}

function placeDownwardBlock(
  ctx: BuildContext,
  personId: number,
  key: string,
  generation: number,
  role: NodeRole,
  branchSide: BranchSide,
  anchorX: number,
): MutableNode[] {
  const person = ctx.graph.peopleById.get(personId);
  if (!person) return [];

  const primary = registerNode(
    ctx,
    makeNode(person, key, generation, role, branchSide, anchorX),
  );
  const spouseIds = getVisibleSpouseIds(ctx.graph, ctx.state, personId);
  const group = attachGroupSpouses(ctx, primary, spouseIds);
  const block: MutableNode[] = [...group];

  const vis = getNodeVisibility(ctx.state, personId, generation);
  if (!vis.children || ctx.visitedDesc.has(personId)) return block;

  ctx.visitedDesc.add(personId);
  const childIds = getChildrenOfGroup(
    ctx.graph,
    group.map((n) => n.personId),
  );
  const childBlocks: MutableNode[][] = [];
  const placedChildren: MutableNode[] = [];

  for (const cid of childIds) {
    if (ctx.visitedDesc.has(cid)) continue;
    const cBlock = placeDownwardBlock(
      ctx,
      cid,
      `${key}C:${cid}`,
      generation - 1,
      "child",
      branchSide,
      anchorX,
    );
    if (cBlock.length === 0) continue;

    linkChildToParents(ctx.graph, cBlock[0], group);
    if (placedChildren.length > 0) {
      shiftBlockToClearRight(
        cBlock,
        computeContour(placedChildren),
        SIBLING_GAP,
      );
    }
    childBlocks.push(cBlock);
    placedChildren.push(...cBlock);
  }

  if (childBlocks.length > 0) {
    const childrenMid =
      (childBlocks[0][0].x + childBlocks[childBlocks.length - 1][0].x) / 2;
    const groupMinX = Math.min(...group.map((n) => n.x));
    const groupMaxX = Math.max(...group.map((n) => n.x));
    const groupMid = (groupMinX + groupMaxX) / 2;
    shiftNodes(placedChildren, groupMid - childrenMid);
    block.push(...placedChildren);
  }

  return block;
}

function placeFocusSiblings(
  ctx: BuildContext,
  focusNode: MutableNode,
): MutableNode[] {
  const vis = getNodeVisibility(ctx.state, focusNode.personId, 0);
  if (!vis.siblings) return [];

  const sibIds = getSiblingIds(ctx.graph, focusNode.personId);
  if (sibIds.length === 0) return [];

  const focusPerson = focusNode.person;
  const leftSibs: number[] = [];
  const rightSibs: number[] = [];
  for (const sid of sibIds) {
    const sp = ctx.graph.peopleById.get(sid);
    if (!sp) continue;
    if (sortByBirth(sp, focusPerson) < 0) {
      leftSibs.push(sid);
    } else {
      rightSibs.push(sid);
    }
  }

  const created: MutableNode[] = [];

  // Place left siblings from closest (youngest older sibling) outward
  for (let i = leftSibs.length - 1; i >= 0; i--) {
    const sid = leftSibs[i];
    const contour = computeContour(ctx.allNodes);
    const block = placeDownwardBlock(
      ctx,
      sid,
      `RK:${sid}`,
      0,
      "sibling",
      "center",
      0,
    );
    if (block.length > 0) {
      shiftBlockToClearLeft(block, contour, SIBLING_GAP);
      created.push(block[0]);
    }
  }

  // Place right siblings from closest (oldest younger sibling) outward
  for (const sid of rightSibs) {
    const contour = computeContour(ctx.allNodes);
    const block = placeDownwardBlock(
      ctx,
      sid,
      `RK:${sid}`,
      0,
      "sibling",
      "center",
      0,
    );
    if (block.length > 0) {
      shiftBlockToClearRight(block, contour, SIBLING_GAP);
      created.push(block[0]);
    }
  }

  return created;
}

function attachExtraParentSpouses(
  ctx: BuildContext,
  parentNode: MutableNode,
  coParentId: number | undefined,
  dir: -1 | 1,
): MutableNode[] {
  const visibleSpouses = getVisibleSpouseIds(
    ctx.graph,
    ctx.state,
    parentNode.personId,
    coParentId,
  ).filter((id) => id !== coParentId);

  const extras: MutableNode[] = [];
  visibleSpouses.forEach((spId, idx) => {
    const sp = ctx.graph.peopleById.get(spId);
    if (!sp) return;
    const spNode = registerNode(
      ctx,
      makeNode(
        sp,
        `${parentNode.key}S:${spId}`,
        parentNode.generation,
        "spouse",
        parentNode.branchSide,
        parentNode.x + dir * (idx + 1) * (NODE_WIDTH + COUPLE_GAP),
      ),
    );
    linkSpousePair(parentNode, spNode);
    extras.push(spNode);
  });
  return extras;
}

function mergeContour(
  target: Map<number, ContourSpan>,
  nodes: MutableNode[],
): void {
  for (const n of nodes) {
    const left = n.x - NODE_WIDTH / 2;
    const right = n.x + NODE_WIDTH / 2;
    const span = target.get(n.generation);
    if (!span) {
      target.set(n.generation, { minX: left, maxX: right });
    } else {
      span.minX = Math.min(span.minX, left);
      span.maxX = Math.max(span.maxX, right);
    }
  }
}

function attachUnitSideSiblings(
  ctx: BuildContext,
  ancNode: MutableNode,
  unitNodes: MutableNode[],
  onLeft: boolean,
  extraObstacles: MutableNode[] = [],
): void {
  const vis = getNodeVisibility(
    ctx.state,
    ancNode.personId,
    ancNode.generation,
  );
  if (!vis.parents || !vis.siblings) return;
  if (getOrderedParentIds(ctx.graph, ancNode.personId).length === 0) return;

  const sibIds = getSiblingIds(ctx.graph, ancNode.personId);
  if (sibIds.length === 0) return;

  const ordered = onLeft ? [...sibIds].reverse() : sibIds;
  const createdSibs: MutableNode[] = [];

  for (const sid of ordered) {
    const contour = computeContour([...extraObstacles, ...unitNodes]);
    const block = placeDownwardBlock(
      ctx,
      sid,
      `${ancNode.key}K:${sid}`,
      ancNode.generation,
      "sibling",
      ancNode.branchSide,
      ancNode.x,
    );
    if (block.length === 0) continue;

    if (onLeft) {
      shiftBlockToClearLeft(block, contour, SIBLING_GAP);
    } else {
      shiftBlockToClearRight(block, contour, SIBLING_GAP);
    }
    unitNodes.push(...block);
    createdSibs.push(block[0]);
  }

  if (createdSibs.length > 0) {
    ctx.siblingsByAncKey.set(ancNode.key, createdSibs);
  }
}

function createSingleParentUnit(
  ctx: BuildContext,
  childNode: MutableNode,
  parentId: number,
  existingBelow: MutableNode[],
): CoupleUnit | null {
  const person = ctx.graph.peopleById.get(parentId);
  if (!person) return null;
  const side: BranchSide =
    childNode.branchSide === "center"
      ? person.gender === "female"
        ? "right"
        : "left"
      : childNode.branchSide;
  const role: NodeRole =
    person.gender === "female"
      ? "parent-right"
      : person.gender === "male"
        ? "parent-left"
        : side === "right"
          ? "parent-right"
          : "parent-left";
  const key = `${childNode.key}${role === "parent-right" ? "M" : "F"}`;
  const pNode = registerNode(
    ctx,
    makeNode(person, key, childNode.generation + 1, role, side, childNode.x),
  );
  childNode.parentNodeKeys.push(pNode.key);
  const onLeft = role === "parent-left";
  const extras = attachExtraParentSpouses(
    ctx,
    pNode,
    undefined,
    onLeft ? -1 : 1,
  );
  const unitNodes = [pNode, ...extras];
  const below = childNode.branchSide === "center" ? existingBelow : [];
  attachUnitSideSiblings(ctx, pNode, unitNodes, onLeft, below);

  for (const sib of ctx.siblingsByAncKey.get(childNode.key) ?? []) {
    linkChildToParents(ctx.graph, sib, [pNode]);
  }

  return {
    childNode,
    branchSide: side,
    nodes: unitNodes,
    leftParent: pNode,
    rightParent: null,
  };
}

function createParentCoupleUnit(
  ctx: BuildContext,
  childNode: MutableNode,
  existingBelow: MutableNode[],
): CoupleUnit | null {
  const parentIds = getOrderedParentIds(ctx.graph, childNode.personId).filter(
    (pid) => !ctx.visitedAnc.has(pid),
  );
  if (parentIds.length === 0) return null;

  for (const pid of parentIds) ctx.visitedAnc.add(pid);
  if (parentIds.length === 1) {
    return createSingleParentUnit(ctx, childNode, parentIds[0], existingBelow);
  }

  const pLeft = ctx.graph.peopleById.get(parentIds[0]);
  const pRight = ctx.graph.peopleById.get(parentIds[1]);
  if (!pLeft || !pRight) return null;

  const leftSide: BranchSide =
    childNode.branchSide === "center" ? "left" : childNode.branchSide;
  const rightSide: BranchSide =
    childNode.branchSide === "center" ? "right" : childNode.branchSide;
  const parentGen = childNode.generation + 1;
  const offset = (NODE_WIDTH + COUPLE_GAP) / 2;

  const leftNode = registerNode(
    ctx,
    makeNode(
      pLeft,
      `${childNode.key}F`,
      parentGen,
      "parent-left",
      leftSide,
      childNode.x - offset,
    ),
  );
  const rightNode = registerNode(
    ctx,
    makeNode(
      pRight,
      `${childNode.key}M`,
      parentGen,
      "parent-right",
      rightSide,
      childNode.x + offset,
    ),
  );

  linkSpousePair(leftNode, rightNode);
  childNode.parentNodeKeys.push(leftNode.key, rightNode.key);
  for (const sib of ctx.siblingsByAncKey.get(childNode.key) ?? []) {
    linkChildToParents(ctx.graph, sib, [leftNode, rightNode]);
  }

  const leftExtras = attachExtraParentSpouses(ctx, leftNode, pRight.id, -1);
  const rightExtras = attachExtraParentSpouses(ctx, rightNode, pLeft.id, 1);
  const unitNodes = [...leftExtras, leftNode, rightNode, ...rightExtras];

  // Dad's siblings always expand to his left; Mom's siblings always expand to her right
  const below = childNode.branchSide === "center" ? existingBelow : [];
  attachUnitSideSiblings(ctx, leftNode, unitNodes, true, below);
  attachUnitSideSiblings(ctx, rightNode, unitNodes, false, below);

  return {
    childNode,
    branchSide: childNode.branchSide,
    nodes: unitNodes,
    leftParent: leftNode,
    rightParent: rightNode,
  };
}

function computeUnitShift(
  unitContour: Map<number, ContourSpan>,
  obstacle: Map<number, ContourSpan>,
  parentGen: number,
  onLeft: boolean,
): number {
  let shift = 0;
  for (const [g, uSpan] of unitContour) {
    const oSpan = obstacle.get(g);
    if (!oSpan) continue;
    const gap = g === parentGen ? 0 : SIBLING_GAP;
    shift = onLeft
      ? Math.min(shift, oSpan.minX - gap - uSpan.maxX)
      : Math.max(shift, oSpan.maxX + gap - uSpan.minX);
  }
  return shift;
}

function packSideUnits(
  units: CoupleUnit[],
  parentGen: number,
  belowContour: Map<number, ContourSpan>,
  onLeft: boolean,
): void {
  const obstacle = new Map<number, ContourSpan>();
  for (const [g, span] of belowContour) {
    obstacle.set(g, { ...span });
  }
  obstacle.set(parentGen, {
    minX: onLeft ? -SIBLING_GAP / 2 : Number.NEGATIVE_INFINITY,
    maxX: onLeft ? Number.POSITIVE_INFINITY : SIBLING_GAP / 2,
  });

  for (const unit of units) {
    const shift = computeUnitShift(
      computeContour(unit.nodes),
      obstacle,
      parentGen,
      onLeft,
    );
    shiftNodes(unit.nodes, shift);
    mergeContour(obstacle, unit.nodes);
    const parentSpan = obstacle.get(parentGen);
    if (parentSpan) {
      if (onLeft) parentSpan.minX -= SIBLING_GAP;
      else parentSpan.maxX += SIBLING_GAP;
    }
  }
}

function packCoupleUnits(
  units: CoupleUnit[],
  existingBelow: MutableNode[],
): void {
  if (units.length === 0) return;
  const parentGen = units[0].leftParent.generation;
  const belowContour = computeContour(existingBelow);

  const leftUnits = units
    .filter((u) => u.branchSide === "left")
    .sort((a, b) => b.childNode.x - a.childNode.x);
  const rightUnits = units
    .filter((u) => u.branchSide === "right")
    .sort((a, b) => a.childNode.x - b.childNode.x);

  packSideUnits(leftUnits, parentGen, belowContour, true);
  packSideUnits(rightUnits, parentGen, belowContour, false);
}

function collectFrontierUnits(
  ctx: BuildContext,
  frontier: MutableNode[],
  existingBelow: MutableNode[],
): CoupleUnit[] {
  const units: CoupleUnit[] = [];
  for (const child of frontier) {
    const vis = getNodeVisibility(ctx.state, child.personId, child.generation);
    if (!vis.parents) continue;
    const unit = createParentCoupleUnit(ctx, child, existingBelow);
    if (unit) units.push(unit);
  }
  return units;
}

function buildAncestorGenerations(
  ctx: BuildContext,
  focusNode: MutableNode,
  focusSiblings: MutableNode[],
): void {
  let frontier: MutableNode[] = [focusNode];

  while (frontier.length > 0) {
    const existingBefore = [...ctx.allNodes];
    const nextUnits = collectFrontierUnits(ctx, frontier, existingBefore);
    if (nextUnits.length === 0) break;

    if (frontier.length === 1 && frontier[0] === focusNode) {
      const focusParents = nextUnits[0].nodes.filter(
        (n) => n.role === "parent-left" || n.role === "parent-right",
      );
      for (const sib of focusSiblings) {
        linkChildToParents(ctx.graph, sib, focusParents);
      }
    }

    packCoupleUnits(nextUnits, existingBefore);

    frontier = nextUnits.flatMap((u) =>
      u.rightParent ? [u.leftParent, u.rightParent] : [u.leftParent],
    );
  }
}

function hasHiddenRelatives(
  graph: TreeGraph,
  personId: number,
  visibleIds: Set<number>,
): boolean {
  for (const e of graph.parentsOf.get(personId) ?? []) {
    if (!visibleIds.has(e.parent_id)) return true;
  }
  for (const pid of graph.partnersOf.get(personId) ?? []) {
    if (!visibleIds.has(pid)) return true;
  }
  for (const e of graph.childrenOf.get(personId) ?? []) {
    if (!visibleIds.has(e.child_id)) return true;
  }
  return false;
}

function computeExtraSpouses(
  ctx: BuildContext,
  node: MutableNode,
): NodeExpanders["extraSpouses"] {
  if (node.role === "spouse") return undefined;
  const allPartners = getOrderedPartnerIds(ctx.graph, node.personId);
  if (allPartners.length <= 1) return undefined;

  const visibleSpouses = new Set(
    node.spouseNodeKeys
      .map((k) => ctx.nodeMap.get(k)?.personId)
      .filter((id): id is number => id !== undefined),
  );
  return allPartners
    .map((id) => ctx.graph.peopleById.get(id))
    .filter((p): p is TreePerson => Boolean(p))
    .map((person) => ({ person, visible: visibleSpouses.has(person.id) }));
}

function computeChildrenExpander(
  ctx: BuildContext,
  node: MutableNode,
  expanded: boolean,
): NodeExpanders["children"] {
  if (
    node.role !== "focus" &&
    node.role !== "sibling" &&
    node.role !== "child"
  ) {
    return undefined;
  }
  const groupIds = [
    node.personId,
    ...node.spouseNodeKeys
      .map((k) => ctx.nodeMap.get(k)?.personId)
      .filter((id): id is number => id !== undefined),
  ];
  const count = getChildrenOfGroup(ctx.graph, groupIds).length;
  return count > 0 ? { expanded, count } : undefined;
}

function computeExpandersForNode(
  ctx: BuildContext,
  node: MutableNode,
  visibleIds: Set<number>,
): NodeExpanders {
  const expanders: NodeExpanders = {};
  const vis = getNodeVisibility(ctx.state, node.personId, node.generation);
  const isParent = node.role === "parent-left" || node.role === "parent-right";

  if (isParent) {
    const parentCount = getOrderedParentIds(ctx.graph, node.personId).length;
    if (parentCount > 0) {
      expanders.parents = { expanded: vis.parents, count: parentCount };
    }
  }

  expanders.children = computeChildrenExpander(ctx, node, vis.children);

  if (node.role === "focus" || isParent) {
    const sibCount = getSiblingIds(ctx.graph, node.personId).length;
    if (sibCount > 0) {
      const side =
        node.role === "parent-right" ||
        (node.role === "focus" && node.person.gender === "female")
          ? "right"
          : "left";
      expanders.siblings = {
        expanded: vis.siblings,
        count: sibCount,
        side,
      };
    }
  }

  if (
    node.role === "spouse" &&
    hasHiddenRelatives(ctx.graph, node.personId, visibleIds)
  ) {
    expanders.focusTree = true;
  }

  expanders.extraSpouses = computeExtraSpouses(ctx, node);
  return expanders;
}

function createCoupleBar(
  ctx: BuildContext,
  node: MutableNode,
  other: MutableNode,
  edgeKey: string,
): CoupleBar {
  const left = node.x <= other.x ? node : other;
  const right = node.x <= other.x ? other : node;
  const x1 = left.x + NODE_WIDTH / 2;
  const x2 = right.x - NODE_WIDTH / 2;
  const pr = ctx.graph.partnershipByPair.get(
    pairKey(node.personId, other.personId),
  );
  return {
    id: `couple-${edgeKey}`,
    x1,
    x2,
    y: (left.y + right.y) / 2,
    midX: (x1 + x2) / 2,
    type: pr?.type ?? "married",
    personAId: left.personId,
    personBId: right.personId,
  };
}

function buildCoupleBars(ctx: BuildContext): CoupleBar[] {
  const seen = new Set<string>();
  const bars: CoupleBar[] = [];

  for (const node of ctx.allNodes) {
    for (const spKey of node.spouseNodeKeys) {
      const edgeKey =
        node.key < spKey ? `${node.key}|${spKey}` : `${spKey}|${node.key}`;
      if (seen.has(edgeKey)) continue;
      seen.add(edgeKey);
      const other = ctx.nodeMap.get(spKey);
      if (other) bars.push(createCoupleBar(ctx, node, other, edgeKey));
    }
  }

  return bars;
}

function resolveEdgeType(
  graph: TreeGraph,
  parentIds: number[],
  childId: number,
): ParentChildType {
  const edges = (graph.parentsOf.get(childId) ?? []).filter((e) =>
    parentIds.includes(e.parent_id),
  );
  if (edges.some((e) => e.type === "biological")) return "biological";
  return edges[0]?.type ?? "biological";
}

function assignBandLanes(bandBuses: FamilyBus[]): void {
  const PAD = 16;
  const withRails = bandBuses
    .filter((b) => b.railMaxX > b.railMinX)
    .sort((a, b) => a.railMinX - b.railMinX || a.originX - b.originX);
  if (withRails.length < 2) return;

  const laneEnds: number[] = [];
  const assignments = new Map<FamilyBus, number>();

  for (const bus of withRails) {
    const laneIdx = laneEnds.findIndex((endX) => endX + PAD <= bus.railMinX);
    if (laneIdx >= 0) {
      laneEnds[laneIdx] = bus.railMaxX;
      assignments.set(bus, laneIdx);
    } else {
      assignments.set(bus, laneEnds.length);
      laneEnds.push(bus.railMaxX);
    }
  }

  const laneCount = laneEnds.length;
  if (laneCount < 2) return;
  const laneStep = Math.min(12, Math.floor(32 / (laneCount - 1)));
  const centerOffset = ((laneCount - 1) * laneStep) / 2;

  for (const [bus, lane] of assignments) {
    bus.railY = bus.railY - centerOffset + lane * laneStep;
  }
}

function assignBusRailLanes(buses: FamilyBus[]): void {
  const byBand = new Map<number, FamilyBus[]>();
  for (const bus of buses) {
    const bandKey = Math.round(bus.railY);
    const list = byBand.get(bandKey) ?? [];
    list.push(bus);
    byBand.set(bandKey, list);
  }
  for (const bandBuses of byBand.values()) {
    assignBandLanes(bandBuses);
  }
}

function buildFamilyBuses(ctx: BuildContext): FamilyBus[] {
  const groups = new Map<
    string,
    { parentKeys: string[]; children: MutableNode[] }
  >();

  for (const node of ctx.allNodes) {
    if (node.parentNodeKeys.length === 0) continue;
    const sortedKeys = [...node.parentNodeKeys].sort();
    const gKey = sortedKeys.join("|");
    const group = groups.get(gKey) ?? { parentKeys: sortedKeys, children: [] };
    groups.set(gKey, group);
    group.children.push(node);
  }

  const buses: FamilyBus[] = [];
  for (const [gKey, group] of groups) {
    const parents = group.parentKeys
      .map((k) => ctx.nodeMap.get(k))
      .filter((n): n is MutableNode => Boolean(n));
    if (parents.length === 0) continue;

    const parentIds = parents.map((p) => p.personId);
    const isCouple =
      parents.length === 2 &&
      parents[0].spouseNodeKeys.includes(parents[1].key);

    const originX = parents.reduce((sum, p) => sum + p.x, 0) / parents.length;
    const originY = isCouple
      ? (parents[0].y + parents[1].y) / 2
      : Math.max(...parents.map((p) => p.y)) + NODE_HEIGHT / 2;

    const drops = group.children.map((c) => ({
      childId: c.personId,
      childKey: c.key,
      x: c.x,
      topY: c.y - NODE_HEIGHT / 2,
      type: resolveEdgeType(ctx.graph, parentIds, c.personId),
    }));

    const parentBottom = Math.max(...parents.map((p) => p.y)) + NODE_HEIGHT / 2;
    const minChildTop = Math.min(...drops.map((d) => d.topY));
    const railY = parentBottom + (minChildTop - parentBottom) * 0.5;
    const allXs = [originX, ...drops.map((d) => d.x)];

    buses.push({
      id: `bus-${gKey}`,
      originX,
      originY,
      railY,
      railMinX: Math.min(...allXs),
      railMaxX: Math.max(...allXs),
      parentIds,
      drops,
    });
  }

  assignBusRailLanes(buses);
  return buses;
}

export function computeTreeLayout(
  data: TreeData,
  state: TreeViewState,
): TreeLayout {
  if (data.people.length === 0) {
    return {
      nodes: [],
      nodeByKey: new Map(),
      positions: new Map(),
      coupleBars: [],
      familyBuses: [],
      bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    };
  }

  const graph = buildTreeGraph(data);
  const focusId = graph.peopleById.has(state.focusId)
    ? state.focusId
    : data.people[0].id;

  const ctx: BuildContext = {
    graph,
    state: { ...state, focusId },
    allNodes: [],
    nodeMap: new Map(),
    visitedDesc: new Set(),
    visitedAnc: new Set([focusId]),
    siblingsByAncKey: new Map(),
  };

  // 1. Place focus person + spouse(s) + visible descendants
  const focusBlock = placeDownwardBlock(
    ctx,
    focusId,
    "R",
    0,
    "focus",
    "center",
    0,
  );
  const focusNode = focusBlock[0];

  // 2. Place focus person's visible siblings (and their spouses/descendants)
  const focusSiblings = focusNode ? placeFocusSiblings(ctx, focusNode) : [];

  // 3. Build ancestor generations upward (with dad siblings on left, mom siblings on right)
  if (focusNode) {
    buildAncestorGenerations(ctx, focusNode, focusSiblings);
  }

  // 4. Finalize nodes with expander metadata & connectors
  const visibleIds = new Set(ctx.allNodes.map((n) => n.personId));
  const layoutNodes: LayoutNode[] = ctx.allNodes.map((n) => ({
    key: n.key,
    personId: n.personId,
    person: n.person,
    generation: n.generation,
    role: n.role,
    x: n.x,
    y: n.y,
    expanders: computeExpandersForNode(ctx, n, visibleIds),
  }));

  const nodeByKey = new Map(layoutNodes.map((n) => [n.key, n]));
  const positions = new Map<number, { x: number; y: number }>();
  for (const n of layoutNodes) {
    if (!positions.has(n.personId)) {
      positions.set(n.personId, { x: n.x, y: n.y });
    }
  }

  const coupleBars = buildCoupleBars(ctx);
  const familyBuses = buildFamilyBuses(ctx);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const n of layoutNodes) {
    minX = Math.min(minX, n.x - NODE_WIDTH / 2);
    maxX = Math.max(maxX, n.x + NODE_WIDTH / 2);
    minY = Math.min(minY, n.y - NODE_HEIGHT / 2);
    maxY = Math.max(maxY, n.y + NODE_HEIGHT / 2);
  }

  return {
    nodes: layoutNodes,
    nodeByKey,
    positions,
    coupleBars,
    familyBuses,
    bounds: { minX, minY, maxX, maxY },
  };
}
