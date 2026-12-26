import { type FactWithNotes, listFactsForPerson } from "./facts";
import { listNotesForPerson, type Note } from "./notes";
import { getPersonById, type Person } from "./people";
import {
  getChildrenOf,
  getParentsOf,
  getPartnersOf,
  getSiblingsOf,
  type RelatedPerson,
} from "./relationships";

export interface PersonProfile {
  person: Person;
  parents: RelatedPerson[];
  children: RelatedPerson[];
  partners: RelatedPerson[];
  siblings: RelatedPerson[];
  facts: FactWithNotes[];
  notes: Note[];
}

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
