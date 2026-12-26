import type { PersonProfile } from "../shared/types";
import { listFactsForPerson } from "./facts";
import { listNotesForPerson } from "./notes";
import { getPersonById } from "./people";
import {
  getChildrenOf,
  getParentsOf,
  getPartnersOf,
  getSiblingsOf,
} from "./relationships";

export function getPersonProfile(personId: number): PersonProfile | null {
  const person = getPersonById(personId);
  if (!person) return null;

  return {
    person,
    parents: getParentsOf(personId),
    children: getChildrenOf(personId),
    partners: getPartnersOf(personId),
    siblings: getSiblingsOf(personId),
    facts: listFactsForPerson(personId),
    notes: listNotesForPerson(personId),
  };
}
