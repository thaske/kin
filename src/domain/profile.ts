import type { PersonProfile } from "../shared/types";
import { listFactsForPerson } from "./facts";
import { listNotesForPerson } from "./notes";
import { getPersonById } from "./people";
import { getRelativesWithEvidence } from "./relationships";
import { listResearchBriefsForPerson } from "./research";

export function getPersonProfile(personId: number): PersonProfile | null {
  const person = getPersonById(personId);
  if (!person) return null;

  return {
    person,
    parents: getRelativesWithEvidence(personId, "parent"),
    children: getRelativesWithEvidence(personId, "child"),
    partners: getRelativesWithEvidence(personId, "partner"),
    siblings: getRelativesWithEvidence(personId, "sibling"),
    facts: listFactsForPerson(personId),
    notes: listNotesForPerson(personId),
    research_briefs: listResearchBriefsForPerson(personId),
  };
}
