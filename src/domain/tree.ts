import { getDb } from "../db/database";
import {
  listParentChildEdges,
  listPartnerships,
  type ParentChildEdge,
  type Partnership,
} from "./relationships";

interface TreePerson {
  id: number;
  first_name: string;
  last_name: string | null;
  birth_date: string | null;
  death_date: string | null;
}

export interface TreeData {
  people: TreePerson[];
  parent_child: ParentChildEdge[];
  partnerships: Partnership[];
}

export function getTreeData(): TreeData {
  const people = getDb()
    .query<TreePerson, []>(
      `SELECT id, first_name, last_name, birth_date, death_date
       FROM people
       ORDER BY COALESCE(last_name, ''), first_name, id`,
    )
    .all();

  return {
    people,
    parent_child: listParentChildEdges(),
    partnerships: listPartnerships(),
  };
}
