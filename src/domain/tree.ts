import { getDb } from "../db/database";
import {
  listParentChildEdges,
  listPartnerships,
  type ParentChildEdge,
  type Partnership,
} from "./relationships";
import type { Gender } from "./validation";

interface TreePerson {
  id: number;
  first_name: string;
  last_name: string | null;
  birth_date: string | null;
  death_date: string | null;
  photo_path: string | null;
  gender: Gender | null;
  fact_count: number;
  note_count: number;
  pending_hint_count: number;
}

export interface TreeData {
  people: TreePerson[];
  parent_child: ParentChildEdge[];
  partnerships: Partnership[];
}

export function getTreeData(): TreeData {
  const people = getDb()
    .query<TreePerson, []>(
      `SELECT
         p.id,
         p.first_name,
         p.last_name,
         p.birth_date,
         p.death_date,
         p.photo_path,
         p.gender,
         (SELECT COUNT(*) FROM facts f WHERE f.person_id = p.id) AS fact_count,
         (SELECT COUNT(*) FROM note_people np WHERE np.person_id = p.id) AS note_count,
         (SELECT COUNT(*) FROM facts f WHERE f.person_id = p.id AND f.created_by = 'agent' AND f.confidence = 'proposed') AS pending_hint_count
       FROM people p
       ORDER BY COALESCE(p.last_name, ''), p.first_name, p.id`,
    )
    .all();

  return {
    people,
    parent_child: listParentChildEdges(),
    partnerships: listPartnerships(),
  };
}
