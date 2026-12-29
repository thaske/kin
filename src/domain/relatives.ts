import { getDb } from "../db/database";
import type {
  CreatedBy,
  ParentChildType,
  PartnershipType,
  Person,
  RelationKind,
} from "../shared/types";
import { type CreatePersonInput, createPerson, requirePerson } from "./people";
import {
  addParentChild,
  addPartnership,
  addSibling,
  getParentsOf,
} from "./relationships";

export interface AddRelativeInput {
  relation: RelationKind;
  /** Link this existing person, or create `person` when it is not given. */
  person_id?: number;
  person?: CreatePersonInput;
  parent_type?: ParentChildType;
  partnership_type?: PartnershipType;
  start_date?: string | null;
  end_date?: string | null;
  /** For a new child: the second parent to link as well. */
  other_parent_id?: number | null;
  /** For a sibling: link them to this person's parents, not directly. */
  same_parents?: boolean;
}

/** Creates (if needed) and links a relative; nothing is saved if either fails. */
export function addRelative(
  personId: number,
  input: AddRelativeInput,
  createdBy: CreatedBy = "user",
): Person {
  return getDb().transaction(() => {
    requirePerson(personId);
    const relative =
      input.person_id !== undefined
        ? requirePerson(input.person_id)
        : createPerson({
            ...(input.person ?? { first_name: "" }),
            created_by: createdBy,
          });

    switch (input.relation) {
      case "parent":
        addParentChild(relative.id, personId, input.parent_type, createdBy);
        break;
      case "child":
        addParentChild(personId, relative.id, input.parent_type, createdBy);
        // Someone already their parent may be related in a different way.
        if (
          input.other_parent_id &&
          !getParentsOf(relative.id).some((p) => p.id === input.other_parent_id)
        ) {
          addParentChild(
            input.other_parent_id,
            relative.id,
            input.parent_type,
            createdBy,
          );
        }
        break;
      case "partner":
        addPartnership(
          personId,
          relative.id,
          input.partnership_type,
          input.start_date,
          input.end_date,
          createdBy,
        );
        break;
      case "sibling":
        if (input.same_parents) {
          shareParents(personId, relative.id, createdBy);
        } else {
          addSibling(personId, relative.id, createdBy);
        }
        break;
    }
    return relative;
  })();
}

function shareParents(
  personId: number,
  siblingId: number,
  createdBy: CreatedBy,
): void {
  const parents = getParentsOf(personId);
  if (!parents.length)
    throw new Error("Add a parent first, so the siblings can share them.");
  const known = new Set(getParentsOf(siblingId).map((p) => p.id));
  for (const parent of parents) {
    // A parent they already share may be related to each in a different way.
    if (known.has(parent.id)) continue;
    addParentChild(
      parent.id,
      siblingId,
      parent.relation_type as ParentChildType,
      createdBy,
    );
  }
}
