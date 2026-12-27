import { expect, test } from "bun:test";
import { layoutHypotheses } from "./client/tree/hypothesisLayout";
import {
  computeTreeLayout,
  NODE_HEIGHT,
  NODE_WIDTH,
} from "./client/tree/layout";
import {
  connectedHypotheses,
  revealHypothesis,
  revealInView,
} from "./client/tree/reveal";
import { createInitialTreeViewState } from "./client/tree/state";
import type { Hypothesis } from "./shared/hypotheses";
import type { TreeData } from "./shared/types";

const tree: TreeData = {
  self_id: 1,
  parent_child: [],
  partnerships: [],
  people: [1, 2, 3, 4].map((id) => ({
    id,
    first_name: `Person ${id}`,
    last_name: null,
    birth_date: null,
    death_date: null,
    photo_path: null,
    gender: null,
    fact_count: 0,
    note_count: 0,
    pending_hint_count: 0,
  })),
};
const people = new Map(tree.people.map((person) => [person.id, person]));
const parent: Hypothesis = {
  id: 1,
  person_id: 1,
  relative_id: 2,
  relation: "parent",
  confidence: "high",
  status: "open",
  version: 1,
  support: "Example",
  conflicts: "",
  note_ids: [],
};
function layout(id = 1) {
  return computeTreeLayout(tree, createInitialTreeViewState(tree, id));
}

test("hypotheses preview only direct candidates and never expand the documented graph", () => {
  const base = layout();
  const original = structuredClone(base);
  const items: Hypothesis[] = [
    parent,
    { ...parent, id: 2, person_id: 2, relative_id: 3 },
    {
      ...parent,
      id: 3,
      relative_id: 4,
      confidence: "low",
      relation: "sibling",
    },
  ];
  const all = layoutHypotheses(base, people, items, "all");
  expect([...all.candidates.keys()]).toEqual([2, 4]);
  expect(all.connections.length).toBe(2);
  for (const candidate of all.candidates.values()) {
    for (const box of [...base.nodes, ...base.parentSlots]) {
      expect(
        Math.abs(box.x - candidate.x) >= NODE_WIDTH ||
          Math.abs(box.y - candidate.y) >= NODE_HEIGHT,
      ).toBe(true);
    }
  }
  expect(
    layoutHypotheses(base, people, items, "high").connections.map(
      (c) => c.item.id,
    ),
  ).toEqual([1]);
  const off = layoutHypotheses(base, people, items, "off");
  expect(off.connections).toHaveLength(0);
  expect(off.bounds).toEqual(original.bounds);
  expect(base).toEqual(original);
});

test("the reverse preview is a child; closed hypotheses do not render", () => {
  const base = layout(2);
  const overlay = layoutHypotheses(base, people, [parent], "all");
  expect(overlay.candidates.get(1)?.label).toBe("Child");
  expect(overlay.bounds.maxY).toBeGreaterThan(base.bounds.maxY);
  for (const status of ["confirmed", "rejected"] as const) {
    expect(
      layoutHypotheses(base, people, [{ ...parent, status }], "all")
        .connections,
    ).toHaveLength(0);
  }
});

test("revealing opens only the branches that lead to a hidden person", () => {
  const link = (parent_id: number, child_id: number) => ({
    id: parent_id * 10 + child_id,
    parent_id,
    child_id,
    type: "biological" as const,
    created_by: "user" as const,
  });
  // 1 is the child of 2, whose sibling 3 has the hidden child 4.
  const data: TreeData = {
    ...tree,
    people: [
      ...tree.people,
      ...[5, 6].map((id) => ({ ...tree.people[0], id })),
    ],
    parent_child: [link(2, 1), link(5, 2), link(5, 3), link(3, 4)],
  };
  const view = createInitialTreeViewState(data, 1);
  const ids = (state: typeof view) =>
    [...computeTreeLayout(data, state).positions.keys()].sort();
  expect(ids(view)).not.toContain(4);

  const revealed = revealInView(data, view, [4]);
  expect(revealed?.focusId).toBe(1);
  expect(revealed && ids(revealed)).toEqual([...ids(view), 4].sort());
  // Someone already showing changes nothing; someone unconnected has no way in.
  expect(revealInView(data, view, [2, 4])).toBe(view);
  expect(revealInView(data, view, [6])).toBeNull();
});

test("a revealed hypothesis shows even when the filter hides it", () => {
  const overlay = layoutHypotheses(layout(), people, [parent], "off", [1]);
  expect(overlay.connections).toHaveLength(1);
});

test("a hypothesis is reached through others, but never by leaving the tree", () => {
  const view = createInitialTreeViewState(tree, 1);
  const next: Hypothesis = {
    ...parent,
    id: 2,
    person_id: 2,
    relative_id: 3,
    relation: "partner",
  };
  const apart = { ...next, id: 3, person_id: 4, relative_id: 5 };
  const items = [apart, next, parent];
  expect([...connectedHypotheses(tree, 1, items)].sort()).toEqual([1, 2]);
  expect(revealHypothesis(tree, view, apart, items)).toBeNull();

  const found = revealHypothesis(tree, view, next, items);
  expect(found?.chain).toEqual([1, 2]);
  expect(found?.view.focusId).toBe(1);
  const overlay = layoutHypotheses(
    layout(),
    people,
    items,
    "off",
    found?.chain,
  );
  expect([...overlay.candidates.keys()]).toEqual([2, 3]);

  // Rejecting the link in the middle cuts the rest off.
  const cut = [next, { ...parent, status: "rejected" as const }];
  expect(revealHypothesis(tree, view, next, cut)).toBeNull();
  expect(connectedHypotheses(tree, 1, cut).has(2)).toBe(false);
});
