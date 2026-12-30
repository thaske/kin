import type {
  ParentChildType,
  PartnershipType,
  TreeData,
  TreePerson,
} from "../../../shared/types";
import { buildTreeGraph, pairKey, type TreeGraph } from "../../lib/treeGraph";
import {
  type ExtraSpouse,
  getChildrenOfGroup,
  getNodeVisibility,
  getOrderedParentIds,
  getOrderedPartnerIds,
  getSiblingIds,
  getVisibleSpouseIds,
  sortByBirth,
  type TreeViewState,
} from "./state";

export const NODE_WIDTH = 88;
export const NODE_HEIGHT = 136;
const COUPLE_GAP = 32;
const SIBLING_GAP = 56;
const GEN_GAP = 72;
const EXPANDER_CLEARANCE = 11;
const BUS_LANE_STEP = 14;
const BUS_BAND_PADDING = 26;

type NodeRole =
  | "focus"
  | "parent-left"
  | "parent-right"
  | "sibling"
  | "child"
  | "spouse";

type BranchSide = "left" | "right" | "center";

interface NodeExpanders {
  /** With a count of 0 this shows or hides the empty slot for both parents. */
  parents?: { expanded: boolean; count: number };
  children?: { expanded: boolean; count: number };
  siblings?: { expanded: boolean; count: number; side: "left" | "right" };
  focusTree?: boolean;
  extraSpouses?: ExtraSpouse[];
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

export interface FamilyBus {
  id: string;
  /** Leads up to an empty slot rather than to a known parent. */
  missing: boolean;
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

type MissingParent = "father" | "mother" | "parent";

/**
 * An empty place in the tree where someone's unrecorded parents would go:
 * beside the parent who is known, or on its own when neither is.
 */
export interface ParentSlot {
  key: string;
  childId: number;
  childKey: string;
  missing: MissingParent[];
  x: number; // center X
  y: number; // center Y
  /** Horizontal line joining the slot to the known parent, if there is one. */
  bar: { x1: number; x2: number } | null;
}

export interface TreeLayout {
  nodes: LayoutNode[];
  parentSlots: ParentSlot[];
  nodeByKey: Map<string, LayoutNode>;
  positions: Map<number, { x: number; y: number }>;
  coupleBars: CoupleBar[];
  familyBuses: FamilyBus[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

/** Anything that takes up a card's worth of room in a generation. */
interface MutableBox {
  key: string;
  generation: number;
  siblingExpanderSide: "left" | "right" | null;
  x: number;
  y: number;
}

interface MutableNode extends MutableBox {
  personId: number;
  person: TreePerson;
  role: NodeRole;
  branchSide: BranchSide;
  parentNodeKeys: string[];
  spouseNodeKeys: string[];
}

interface MutableSlot extends MutableBox {
  child: MutableNode;
  knownParent: MutableNode | null;
  missing: MissingParent[];
}

interface ContourSpan {
  minX: number;
  maxX: number;
}

interface CoupleUnit {
  childNodes: MutableNode[];
  branchSide: BranchSide;
  generation: number;
  nodes: MutableBox[];
  /** The only parent when `rightParent` is null; null when neither is known. */
  leftParent: MutableNode | null;
  rightParent: MutableNode | null;
  slot: MutableSlot | null;
}

function genY(generation: number): number {
  return -generation * (NODE_HEIGHT + GEN_GAP);
}

function shiftNodes(nodes: MutableBox[], dx: number): void {
  if (dx === 0) return;
  for (const n of nodes) n.x += dx;
}

function nodeHorizontalBounds(n: MutableBox): {
  left: number;
  right: number;
} {
  return {
    left:
      n.x -
      NODE_WIDTH / 2 -
      (n.siblingExpanderSide === "left" ? EXPANDER_CLEARANCE : 0),
    right:
      n.x +
      NODE_WIDTH / 2 +
      (n.siblingExpanderSide === "right" ? EXPANDER_CLEARANCE : 0),
  };
}

function computeContour(nodes: MutableBox[]): Map<number, ContourSpan> {
  const contour = new Map<number, ContourSpan>();
  for (const n of nodes) {
    const { left, right } = nodeHorizontalBounds(n);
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
  moving: MutableBox[],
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
  moving: MutableBox[],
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
    siblingExpanderSide: null,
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
  slots: MutableSlot[];
  nodeMap: Map<string, MutableNode>;
  nodeByPersonId: Map<number, MutableNode>;
  visitedDesc: Set<number>;
  siblingsByAncKey: Map<string, MutableNode[]>;
}

function resolveSiblingExpanderSide(
  graph: TreeGraph,
  node: MutableNode,
): "left" | "right" | null {
  const isParent = node.role === "parent-left" || node.role === "parent-right";
  if (node.role !== "focus" && !isParent) return null;
  if (getSiblingIds(graph, node.personId).length === 0) return null;
  return node.role === "parent-right" ||
    (node.role === "focus" && node.person.gender === "female")
    ? "right"
    : "left";
}

function registerNode(ctx: BuildContext, node: MutableNode): MutableNode {
  node.siblingExpanderSide = resolveSiblingExpanderSide(ctx.graph, node);
  ctx.allNodes.push(node);
  ctx.nodeMap.set(node.key, node);
  if (!ctx.nodeByPersonId.has(node.personId)) {
    ctx.nodeByPersonId.set(node.personId, node);
  }
  return node;
}

function addParentNodeKey(child: MutableNode, parentKey: string): void {
  if (!child.parentNodeKeys.includes(parentKey)) {
    child.parentNodeKeys.push(parentKey);
  }
}

function attachGroupSpouses(
  ctx: BuildContext,
  primary: MutableNode,
  spouseIds: number[],
): MutableNode[] {
  const spouseNodes: MutableNode[] = [];
  for (const spId of spouseIds) {
    const existing = ctx.nodeByPersonId.get(spId);
    if (existing) {
      linkSpousePair(primary, existing);
      continue;
    }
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
      addParentNodeKey(childNode, pn.key);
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
  if (ctx.nodeByPersonId.has(personId)) return [];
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
    const existingChild = ctx.nodeByPersonId.get(cid);
    if (existingChild) {
      linkChildToParents(ctx.graph, existingChild, group);
      continue;
    }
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
    const existing = ctx.nodeByPersonId.get(spId);
    if (existing) {
      linkSpousePair(parentNode, existing);
      return;
    }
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
  nodes: MutableBox[],
): void {
  for (const n of nodes) {
    const { left, right } = nodeHorizontalBounds(n);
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
  unitNodes: MutableBox[],
  onLeft: boolean,
  extraObstacles: MutableBox[] = [],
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
    if (ctx.nodeByPersonId.has(sid)) continue;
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

function linkChildAndSiblingsToParents(
  ctx: BuildContext,
  childNode: MutableNode,
  parents: MutableNode[],
): void {
  for (const p of parents) addParentNodeKey(childNode, p.key);
  for (const sib of ctx.siblingsByAncKey.get(childNode.key) ?? []) {
    linkChildToParents(ctx.graph, sib, parents);
  }
}

function attachToExistingUnit(
  ctx: BuildContext,
  childNode: MutableNode,
  parentNodes: MutableNode[],
  unitByParentId: Map<number, CoupleUnit>,
): void {
  if (parentNodes.length === 2) {
    linkSpousePair(parentNodes[0], parentNodes[1]);
  }
  linkChildAndSiblingsToParents(ctx, childNode, parentNodes);
  const unit = parentNodes
    .map((p) => unitByParentId.get(p.personId))
    .find((u): u is CoupleUnit => Boolean(u));
  if (!unit || unit.childNodes.includes(childNode)) return;
  unit.childNodes.push(childNode);
  if (
    unit.branchSide !== "center" &&
    childNode.branchSide !== "center" &&
    unit.branchSide !== childNode.branchSide
  ) {
    unit.branchSide = "center";
  }
}

function createSingleParentUnit(
  ctx: BuildContext,
  childNode: MutableNode,
  parentId: number,
  unitByParentId: Map<number, CoupleUnit>,
): CoupleUnit | null {
  const existing = ctx.nodeByPersonId.get(parentId);
  if (existing) {
    attachToExistingUnit(ctx, childNode, [existing], unitByParentId);
    return null;
  }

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
  linkChildAndSiblingsToParents(ctx, childNode, [pNode]);

  const onLeft = role === "parent-left";
  const extras = attachExtraParentSpouses(
    ctx,
    pNode,
    undefined,
    onLeft ? -1 : 1,
  );
  const unit: CoupleUnit = {
    childNodes: [childNode],
    branchSide: side,
    generation: pNode.generation,
    nodes: [pNode, ...extras],
    leftParent: pNode,
    rightParent: null,
    slot: null,
  };
  unitByParentId.set(pNode.personId, unit);
  return unit;
}

function linkReusedParents(
  ctx: BuildContext,
  childNode: MutableNode,
  parentIds: number[],
  unitByParentId: Map<number, CoupleUnit>,
): { handled: boolean; unit: CoupleUnit | null } {
  const existingLeft = ctx.nodeByPersonId.get(parentIds[0]);
  const existingRight = ctx.nodeByPersonId.get(parentIds[1]);
  if (!existingLeft && !existingRight) {
    return { handled: false, unit: null };
  }
  if (existingLeft && existingRight) {
    attachToExistingUnit(
      ctx,
      childNode,
      [existingLeft, existingRight],
      unitByParentId,
    );
    return { handled: true, unit: null };
  }
  const kept = existingLeft ?? existingRight;
  const missingId = existingLeft ? parentIds[1] : parentIds[0];
  const extraUnit = createSingleParentUnit(
    ctx,
    childNode,
    missingId,
    unitByParentId,
  );
  if (kept) {
    const pair = extraUnit?.leftParent ? [kept, extraUnit.leftParent] : [kept];
    attachToExistingUnit(ctx, childNode, pair, unitByParentId);
  }
  return { handled: true, unit: extraUnit };
}

function registerSlot(
  ctx: BuildContext,
  child: MutableNode,
  knownParent: MutableNode | null,
  missing: MissingParent[],
  x: number,
): MutableSlot {
  const generation = child.generation + 1;
  const slot: MutableSlot = {
    key: `${child.key}?`,
    child,
    knownParent,
    missing,
    generation,
    siblingExpanderSide: null,
    x,
    y: genY(generation),
  };
  ctx.slots.push(slot);
  return slot;
}

/** Stands in for a couple when neither parent is known. */
function createEmptyUnit(
  ctx: BuildContext,
  childNode: MutableNode,
): CoupleUnit {
  const slot = registerSlot(
    ctx,
    childNode,
    null,
    ["father", "mother"],
    childNode.x,
  );
  return {
    childNodes: [childNode],
    branchSide: childNode.branchSide,
    generation: slot.generation,
    nodes: [slot],
    leftParent: null,
    rightParent: null,
    slot,
  };
}

/** Lays a lone parent out as half of a couple, leaving the other half empty. */
function addSlotBesideParent(
  ctx: BuildContext,
  childNode: MutableNode,
  unit: CoupleUnit,
  parent: MutableNode,
): void {
  const { gender } = parent.person;
  const missing: MissingParent =
    gender === "male" ? "mother" : gender === "female" ? "father" : "parent";
  const offset =
    ((NODE_WIDTH + COUPLE_GAP) / 2) * (parent.role === "parent-left" ? 1 : -1);

  shiftNodes(unit.nodes, -offset);
  unit.slot = registerSlot(
    ctx,
    childNode,
    parent,
    [missing],
    childNode.x + offset,
  );
  unit.nodes.push(unit.slot);
  unit.branchSide = childNode.branchSide;
}

function createParentCoupleUnit(
  ctx: BuildContext,
  childNode: MutableNode,
  unitByParentId: Map<number, CoupleUnit>,
): CoupleUnit | null {
  const parentIds = getOrderedParentIds(ctx.graph, childNode.personId);
  if (parentIds.length === 0) return createEmptyUnit(ctx, childNode);
  if (parentIds.length === 1) {
    const unit = createSingleParentUnit(
      ctx,
      childNode,
      parentIds[0],
      unitByParentId,
    );
    if (unit?.leftParent) {
      addSlotBesideParent(ctx, childNode, unit, unit.leftParent);
    }
    return unit;
  }

  const reused = linkReusedParents(ctx, childNode, parentIds, unitByParentId);
  if (reused.handled) return reused.unit;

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
  linkChildAndSiblingsToParents(ctx, childNode, [leftNode, rightNode]);

  const leftExtras = attachExtraParentSpouses(ctx, leftNode, pRight.id, -1);
  const rightExtras = attachExtraParentSpouses(ctx, rightNode, pLeft.id, 1);

  const unit: CoupleUnit = {
    childNodes: [childNode],
    branchSide: childNode.branchSide,
    generation: parentGen,
    nodes: [...leftExtras, leftNode, rightNode, ...rightExtras],
    leftParent: leftNode,
    rightParent: rightNode,
    slot: null,
  };
  unitByParentId.set(leftNode.personId, unit);
  unitByParentId.set(rightNode.personId, unit);
  return unit;
}

function recenterSharedUnit(unit: CoupleUnit): void {
  if (unit.childNodes.length <= 1 || !unit.leftParent) return;
  const targetX =
    unit.childNodes.reduce((sum, c) => sum + c.x, 0) / unit.childNodes.length;
  const other = unit.rightParent ?? unit.slot ?? unit.leftParent;
  const currentX = (unit.leftParent.x + other.x) / 2;
  shiftNodes(unit.nodes, targetX - currentX);
}

function attachSiblingsForUnits(
  ctx: BuildContext,
  units: CoupleUnit[],
  existingBelow: MutableBox[],
): void {
  for (const unit of units) {
    if (!unit.leftParent) continue;
    const below = unit.branchSide === "center" ? existingBelow : [];
    if (unit.rightParent) {
      attachUnitSideSiblings(ctx, unit.leftParent, unit.nodes, true, below);
      attachUnitSideSiblings(ctx, unit.rightParent, unit.nodes, false, below);
    } else {
      const onLeft = unit.leftParent.role === "parent-left";
      attachUnitSideSiblings(ctx, unit.leftParent, unit.nodes, onLeft, below);
    }
  }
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

function avgChildX(unit: CoupleUnit): number {
  return (
    unit.childNodes.reduce((sum, c) => sum + c.x, 0) / unit.childNodes.length
  );
}

function packSideUnits(
  units: CoupleUnit[],
  parentGen: number,
  belowContour: Map<number, ContourSpan>,
  centerSpan: ContourSpan | undefined,
  onLeft: boolean,
): void {
  const obstacle = new Map<number, ContourSpan>();
  for (const [g, span] of belowContour) {
    obstacle.set(g, { ...span });
  }
  obstacle.set(parentGen, {
    minX: onLeft
      ? centerSpan
        ? centerSpan.minX - SIBLING_GAP
        : -SIBLING_GAP / 2
      : Number.NEGATIVE_INFINITY,
    maxX: onLeft
      ? Number.POSITIVE_INFINITY
      : centerSpan
        ? centerSpan.maxX + SIBLING_GAP
        : SIBLING_GAP / 2,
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
  existingBelow: MutableBox[],
): void {
  if (units.length === 0) return;
  const parentGen = units[0].generation;
  const belowContour = computeContour(existingBelow);

  const centerUnits = units.filter((u) => u.branchSide === "center");
  const centerNodes = centerUnits.flatMap((u) => u.nodes);
  const centerSpan = computeContour(centerNodes).get(parentGen);
  if (centerNodes.length > 0) {
    mergeContour(belowContour, centerNodes);
  }

  const leftUnits = units
    .filter((u) => u.branchSide === "left")
    .sort((a, b) => avgChildX(b) - avgChildX(a));
  const rightUnits = units
    .filter((u) => u.branchSide === "right")
    .sort((a, b) => avgChildX(a) - avgChildX(b));

  packSideUnits(leftUnits, parentGen, belowContour, centerSpan, true);
  packSideUnits(rightUnits, parentGen, belowContour, centerSpan, false);
}

function collectFrontierUnits(
  ctx: BuildContext,
  frontier: MutableNode[],
  existingBelow: MutableBox[],
): CoupleUnit[] {
  const units: CoupleUnit[] = [];
  const unitByParentId = new Map<number, CoupleUnit>();

  // Phase A: create or reuse all primary parent couples first so siblings
  // who are already parents in this generation are never duplicated.
  for (const child of frontier) {
    const vis = getNodeVisibility(ctx.state, child.personId, child.generation);
    if (!vis.parents) continue;
    const unit = createParentCoupleUnit(ctx, child, unitByParentId);
    if (unit) units.push(unit);
  }

  for (const unit of units) recenterSharedUnit(unit);

  // Phase B: attach side siblings for each couple (skipping anyone already placed).
  attachSiblingsForUnits(ctx, units, existingBelow);
  return units;
}

function knownParents(unit: CoupleUnit): MutableNode[] {
  return [unit.leftParent, unit.rightParent].filter(
    (n): n is MutableNode => n !== null,
  );
}

function buildAncestorGenerations(
  ctx: BuildContext,
  focusNode: MutableNode,
  focusSiblings: MutableNode[],
): void {
  let frontier: MutableNode[] = [focusNode];

  while (frontier.length > 0) {
    const existingBefore = [...ctx.allNodes, ...ctx.slots];
    const nextUnits = collectFrontierUnits(ctx, frontier, existingBefore);
    if (nextUnits.length === 0) break;

    if (frontier.length === 1 && frontier[0] === focusNode) {
      const focusParents = knownParents(nextUnits[0]);
      for (const sib of focusSiblings) {
        linkChildToParents(ctx.graph, sib, focusParents);
      }
    }

    packCoupleUnits(nextUnits, existingBefore);

    frontier = nextUnits.flatMap(knownParents);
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

/** Whether this node's own button drew them, rather than someone else's. */
function drewRelative(
  ctx: BuildContext,
  node: MutableNode,
  branch: "C" | "K" | "S",
  id: number,
): boolean {
  return ctx.nodeMap.has(`${node.key}${branch}:${id}`);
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
  const spouses = allPartners
    .map((id) => ctx.graph.peopleById.get(id))
    .filter((p): p is TreePerson => Boolean(p))
    .map((person) => ({
      person,
      visible: visibleSpouses.has(person.id),
      stays: !drewRelative(ctx, node, "S", person.id),
    }));
  if (!spouses.some((spouse) => spouse.stays)) spouses[0].stays = true;
  const canToggle = spouses.some((spouse) => !spouse.visible || !spouse.stays);
  return canToggle ? spouses : undefined;
}

function computeChildrenExpander(
  ctx: BuildContext,
  node: MutableNode,
  expanded: boolean,
  visibleIds: Set<number>,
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
    ...getOrderedPartnerIds(ctx.graph, node.personId).filter((id) =>
      drewRelative(ctx, node, "S", id),
    ),
  ];
  // Those already drawn elsewhere, as when cousins marry, are not drawn twice.
  const count = getChildrenOfGroup(ctx.graph, groupIds).filter((id) =>
    expanded ? drewRelative(ctx, node, "C", id) : !visibleIds.has(id),
  ).length;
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
    expanders.parents = { expanded: vis.parents, count: parentCount };
  }

  expanders.children = computeChildrenExpander(
    ctx,
    node,
    vis.children,
    visibleIds,
  );

  if (node.role === "focus" || isParent) {
    const count = getSiblingIds(ctx.graph, node.personId).filter((id) =>
      vis.siblings ? drewRelative(ctx, node, "K", id) : !visibleIds.has(id),
    ).length;
    if (count > 0) {
      const side =
        node.role === "parent-right" ||
        (node.role === "focus" && node.person.gender === "female")
          ? "right"
          : "left";
      expanders.siblings = {
        expanded: vis.siblings,
        count,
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

interface PendingBus {
  gKey: string;
  parents: MutableNode[];
  /** What the bus hangs from: the parents and any slot for a missing one. */
  origins: MutableBox[];
  /** The origins form a couple, so the bus starts between them. */
  joined: boolean;
  children: MutableNode[];
  bandGen: number;
  originX: number;
  railMinX: number;
  railMaxX: number;
  lane: number;
}

function assignBandLanes(bandBuses: PendingBus[]): number {
  const PAD = 16;
  const withRails = bandBuses
    .filter((b) => b.railMaxX > b.railMinX)
    .sort((a, b) => a.railMinX - b.railMinX || a.originX - b.originX);
  if (withRails.length < 2) return withRails.length;

  const laneEnds: number[] = [];
  for (const bus of withRails) {
    const laneIdx = laneEnds.findIndex((endX) => endX + PAD <= bus.railMinX);
    if (laneIdx >= 0) {
      laneEnds[laneIdx] = bus.railMaxX;
      bus.lane = laneIdx;
    } else {
      bus.lane = laneEnds.length;
      laneEnds.push(bus.railMaxX);
    }
  }
  return laneEnds.length;
}

function applyDynamicGenerationY(
  nodes: MutableBox[],
  laneCountByBand: Map<number, number>,
): void {
  if (nodes.length === 0) return;

  let minGen = 0;
  let maxGen = 0;
  for (const n of nodes) {
    minGen = Math.min(minGen, n.generation);
    maxGen = Math.max(maxGen, n.generation);
  }

  const gapForBand = (bandGen: number): number => {
    const lanes = laneCountByBand.get(bandGen) ?? 0;
    if (lanes <= 1) return GEN_GAP;
    return Math.max(
      GEN_GAP,
      BUS_BAND_PADDING * 2 + (lanes - 1) * BUS_LANE_STEP,
    );
  };

  const yByGen = new Map<number, number>([[0, 0]]);
  for (let g = 1; g <= maxGen; g++) {
    const prevY = yByGen.get(g - 1) ?? 0;
    yByGen.set(g, prevY - (NODE_HEIGHT + gapForBand(g)));
  }
  for (let g = -1; g >= minGen; g--) {
    const prevY = yByGen.get(g + 1) ?? 0;
    yByGen.set(g, prevY + (NODE_HEIGHT + gapForBand(g + 1)));
  }

  for (const n of nodes) {
    n.y = yByGen.get(n.generation) ?? genY(n.generation);
  }
}

function makePendingBus(
  gKey: string,
  parents: MutableNode[],
  origins: MutableBox[],
  joined: boolean,
  children: MutableNode[],
): PendingBus {
  const originX = origins.reduce((sum, o) => sum + o.x, 0) / origins.length;
  const allXs = [originX, ...children.map((c) => c.x)];
  return {
    gKey,
    parents,
    origins,
    joined,
    children,
    bandGen: Math.min(...origins.map((o) => o.generation)),
    originX,
    railMinX: Math.min(...allXs),
    railMaxX: Math.max(...allXs),
    lane: 0,
  };
}

function makeFamilyBus(
  ctx: BuildContext,
  gKey: string,
  parents: MutableNode[],
  children: MutableNode[],
): PendingBus {
  const slot =
    parents.length === 1
      ? ctx.slots.find((s) => s.knownParent === parents[0])
      : undefined;
  const isCouple =
    parents.length === 2 && parents[0].spouseNodeKeys.includes(parents[1].key);
  return makePendingBus(
    gKey,
    parents,
    slot ? [...parents, slot] : parents,
    isCouple || slot !== undefined,
    children,
  );
}

function collectPendingBuses(ctx: BuildContext): PendingBus[] {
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

  const pending: PendingBus[] = [];
  for (const [gKey, group] of groups) {
    const parents = group.parentKeys
      .map((k) => ctx.nodeMap.get(k))
      .filter((n): n is MutableNode => Boolean(n));
    if (parents.length === 0) continue;
    pending.push(makeFamilyBus(ctx, gKey, parents, group.children));
  }
  for (const slot of ctx.slots) {
    if (slot.knownParent) continue;
    pending.push(makePendingBus(slot.key, [], [slot], false, [slot.child]));
  }
  return pending;
}

function buildFamilyBusesWithSpacing(ctx: BuildContext): FamilyBus[] {
  const pending = collectPendingBuses(ctx);

  const byBand = new Map<number, PendingBus[]>();
  for (const item of pending) {
    const list = byBand.get(item.bandGen) ?? [];
    list.push(item);
    byBand.set(item.bandGen, list);
  }

  const laneCountByBand = new Map<number, number>();
  for (const [bandGen, bandBuses] of byBand) {
    laneCountByBand.set(bandGen, assignBandLanes(bandBuses));
  }

  applyDynamicGenerationY([...ctx.allNodes, ...ctx.slots], laneCountByBand);

  return pending.map((item) => {
    const parentIds = item.parents.map((p) => p.personId);
    const parentBottom =
      Math.max(...item.origins.map((o) => o.y)) + NODE_HEIGHT / 2;
    const originY = item.joined
      ? (item.origins[0].y + item.origins[1].y) / 2
      : parentBottom;

    const drops = item.children.map((c) => ({
      childId: c.personId,
      childKey: c.key,
      x: c.x,
      topY: c.y - NODE_HEIGHT / 2,
      type: resolveEdgeType(ctx.graph, parentIds, c.personId),
    }));

    const minChildTop = Math.min(...drops.map((d) => d.topY));
    const bandCenterY = parentBottom + (minChildTop - parentBottom) * 0.5;
    const laneCount = laneCountByBand.get(item.bandGen) ?? 1;
    const centerOffset = ((Math.max(1, laneCount) - 1) * BUS_LANE_STEP) / 2;
    const railY =
      item.railMaxX > item.railMinX && laneCount > 1
        ? bandCenterY - centerOffset + item.lane * BUS_LANE_STEP
        : bandCenterY;

    return {
      id: `bus-${item.gKey}`,
      missing: item.parents.length === 0,
      originX: item.originX,
      originY,
      railY,
      railMinX: item.railMinX,
      railMaxX: item.railMaxX,
      parentIds,
      drops,
    };
  });
}

function toParentSlot(slot: MutableSlot): ParentSlot {
  const { key, child, knownParent, missing, x, y } = slot;
  return {
    key,
    childId: child.personId,
    childKey: child.key,
    missing,
    x,
    y,
    bar: knownParent && {
      x1: Math.min(x, knownParent.x) + NODE_WIDTH / 2,
      x2: Math.max(x, knownParent.x) - NODE_WIDTH / 2,
    },
  };
}

export function computeTreeLayout(
  data: TreeData,
  state: TreeViewState,
): TreeLayout {
  if (data.people.length === 0) {
    return {
      nodes: [],
      parentSlots: [],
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
    slots: [],
    nodeMap: new Map(),
    nodeByPersonId: new Map(),
    visitedDesc: new Set(),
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

  // 4. Compute family buses & dynamic generation spacing, then finalize nodes & bars
  const familyBuses = buildFamilyBusesWithSpacing(ctx);
  const coupleBars = buildCoupleBars(ctx);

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

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const n of [...layoutNodes, ...ctx.slots]) {
    minX = Math.min(minX, n.x - NODE_WIDTH / 2);
    maxX = Math.max(maxX, n.x + NODE_WIDTH / 2);
    minY = Math.min(minY, n.y - NODE_HEIGHT / 2);
    maxY = Math.max(maxY, n.y + NODE_HEIGHT / 2);
  }

  return {
    nodes: layoutNodes,
    parentSlots: ctx.slots.map(toParentSlot),
    nodeByKey,
    positions,
    coupleBars,
    familyBuses,
    bounds: { minX, minY, maxX, maxY },
  };
}
