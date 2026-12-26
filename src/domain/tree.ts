import { listPeople, type PersonSummary } from "./people";
import {
  listParentChildEdges,
  listPartnerships,
  type ParentChildEdge,
  type Partnership,
} from "./relationships";

export interface TreeData {
  people: PersonSummary[];
  parent_child: ParentChildEdge[];
  partnerships: Partnership[];
}

export function getTreeData(): TreeData {
  return {
    people: listPeople(),
    parent_child: listParentChildEdges(),
    partnerships: listPartnerships(),
  };
}
