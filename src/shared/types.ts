export type CreatedBy = "user" | "agent";
export type ParentChildType =
  "unspecified" | "biological" | "adoptive" | "step";
export type PartnershipType = "married" | "partner" | "divorced";
export const NOTE_CATEGORIES = ["source", "memory"] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];
export type FactConfidence = "unverified" | "likely" | "verified";
export type Gender = "male" | "female" | "other";

export interface Person {
  id: number;
  slug: string;
  first_name: string;
  last_name: string | null;
  birth_date: string | null;
  death_date: string | null;
  bio: string | null;
  photo_path: string | null;
  gender: Gender | null;
  external_id: string | null;
  created_by: CreatedBy;
  created_at?: string | null;
  updated_at?: string | null;
}

/** One stretch of a longer list, with how many the whole list holds. */
export interface Page<T> {
  items: T[];
  total: number;
}

export type PeopleSort = "name" | "surname" | "birth" | "documented" | "recent";
export type PeopleFilter = "agent" | "missing_dates" | "sparse";
export type NoteSort = "newest" | "oldest" | "title";
export type ResearchSort = "newest" | "oldest" | "title";

export interface PersonSummary extends Person {
  aliases: string[];
  fact_count: number;
  note_count: number;
}

export interface RelationshipEvidence extends Note {
  link_id: number;
  explanation: string | null;
}

export interface RelationshipNoteInput {
  person_id: number;
  relative_id: number;
  relation: RelationKind;
  note_id: number;
  explanation?: string | null;
}

export interface RelatedPerson extends Person {
  relation_type: string;
  /** Who added the link, as opposed to the person. Inferred siblings have no link. */
  link_created_by?: CreatedBy | null;
  evidence?: RelationshipEvidence[];
  partnership_id?: number;
  start_date?: string | null;
  end_date?: string | null;
}

export interface Fact {
  id: number;
  person_id: number;
  type: string;
  value: string;
  date: string | null;
  place: string | null;
  confidence: FactConfidence;
  created_by: CreatedBy;
  created_at?: string | null;
}

export interface FactWithNotes extends Fact {
  notes: Array<{
    id: number;
    title: string | null;
    category: NoteCategory | null;
  }>;
}

export interface Attachment {
  id: number;
  note_id: number;
  file_path: string;
  original_name: string;
}

export interface OriginalMessage {
  sender?: string | null;
  sent_date?: string | null;
  text: string;
}

export interface Note {
  id: number;
  title: string | null;
  body: string;
  source: string | null;
  category: NoteCategory | null;
  attachments: Attachment[];
  original_messages?: OriginalMessage[];
  created_by: CreatedBy;
  updated_by?: CreatedBy | null;
  created_at: string;
  updated_at?: string | null;
}

export interface InboxNote extends Note {
  tagged_people: string | null;
  tagged_person_ids?: string | null;
}

export interface ResearchBrief {
  status?: "active" | "history";
  id: number;
  title: string;
  body: string;
  updated_by?: CreatedBy | null;
  updated_at: string;
  tagged_people?: string | null;
  tagged_person_ids?: string | null;
}

export interface PersonProfile {
  person: Person;
  parents: RelatedPerson[];
  children: RelatedPerson[];
  partners: RelatedPerson[];
  siblings: RelatedPerson[];
  facts: FactWithNotes[];
  notes: Note[];
  research_briefs: ResearchBrief[];
}

export interface TreePerson {
  id: number;
  first_name: string;
  last_name: string | null;
  birth_date: string | null;
  death_date: string | null;
  photo_path: string | null;
  gender: Gender | null;
  fact_count: number;
  note_count: number;
}

export interface ParentChildEdge {
  parent_id: number;
  child_id: number;
  type: ParentChildType;
  created_by: CreatedBy;
  created_at?: string | null;
}

export interface Partnership {
  id: number;
  person_a_id: number;
  person_b_id: number;
  type: PartnershipType;
  start_date: string | null;
  end_date: string | null;
  created_by: CreatedBy;
  created_at?: string | null;
}

export type PartnershipDetails = Pick<
  Partnership,
  "type" | "start_date" | "end_date"
>;

export interface TreeData {
  people: TreePerson[];
  parent_child: ParentChildEdge[];
  partnerships: Partnership[];
  /** The person using Kin, once they have said "This is me". */
  self_id: number | null;
}

export type GedcomImportMode = "merge" | "replace";

export interface GedcomImportSummary {
  people_created: number;
  people_updated: number;
  partnerships: number;
  parent_child: number;
  facts_created: number;
  notes_created: number;
  unbundled_media: number;
}

export interface GedcomImportResult {
  mode: GedcomImportMode;
  dry_run: boolean;
  summary: GedcomImportSummary;
  warnings: string[];
}

export type RelationKind = "parent" | "child" | "partner" | "sibling";

export const DEFAULT_TREE_SLUG = "default";

export interface TreeInfo {
  slug: string;
  name: string;
  is_default: boolean;
  person_count: number;
}
