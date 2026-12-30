import type {
  ParentChildEdge,
  Partnership,
  TreeData,
  TreePerson,
} from "../../shared/types";

export interface TreeGraph {
  peopleById: Map<number, TreePerson>;
  parentsOf: Map<number, ParentChildEdge[]>;
  childrenOf: Map<number, ParentChildEdge[]>;
  partnersOf: Map<number, number[]>;
  partnershipByPair: Map<string, Partnership>;
}

export function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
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
