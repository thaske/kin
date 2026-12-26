import { getDb } from "../db/database";
import type { TreeData, TreePerson } from "../shared/types";
import { getSelfId } from "./people";
import { listParentChildEdges, listPartnerships } from "./relationships";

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
    self_id: getSelfId(),
  };
}
