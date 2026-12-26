type CreatedBy = "user" | "agent";
export type ParentChildType = "biological" | "adoptive" | "step";
export type PartnershipType = "married" | "partner";
export type NoteKind = "hearsay" | "lead" | "evidence";
export type NoteStatus = "inbox" | "researching" | "processed" | "disproved";
export type FactConfidence = "proposed" | "unverified" | "likely" | "verified";
export type Gender = "male" | "female" | "other";

export interface Person {
  id: number;
  first_name: string;
  last_name: string | null;
  birth_date: string | null;
  death_date: string | null;
  bio: string | null;
  photo_path: string | null;
  gender: Gender | null;
  created_by: CreatedBy;
}

export interface PersonSummary extends Person {
  fact_count: number;
  note_count: number;
}

export interface RelatedPerson extends Person {
  relation_type: string;
  partnership_id?: number;
  start_date?: string | null;
  end_date?: string | null;
}

export interface FactWithNotes {
  id: number;
  person_id: number;
  type: string;
  value: string;
  date: string | null;
  place: string | null;
  confidence: FactConfidence;
  created_by: CreatedBy;
  notes: Array<{ id: number; title: string | null; kind: NoteKind }>;
}

export interface Note {
  id: number;
  title: string | null;
  body: string;
  source: string | null;
  kind: NoteKind;
  status: NoteStatus;
  file_path: string | null;
  created_at: string;
}

export interface InboxNote extends Note {
  tagged_people: string | null;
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
  pending_hint_count: number;
}

export interface ParentChildEdge {
  parent_id: number;
  child_id: number;
  type: ParentChildType;
  created_by: CreatedBy;
}

export interface Partnership {
  id: number;
  person_a_id: number;
  person_b_id: number;
  type: PartnershipType;
  start_date: string | null;
  end_date: string | null;
}

export interface TreeData {
  people: TreePerson[];
  parent_child: ParentChildEdge[];
  partnerships: Partnership[];
}

interface GedcomImportSummary {
  people_created: number;
  people_updated: number;
  partnerships: number;
  parent_child: number;
  facts_created: number;
  notes_created: number;
  unbundled_media: number;
}

export interface GedcomImportResult {
  mode: "merge" | "replace";
  dry_run: boolean;
  summary: GedcomImportSummary;
  warnings: string[];
}

export interface PendingReviewItem {
  fact_id: number;
  person_id: number;
  person_name: string;
  type: string;
  value: string;
  date: string | null;
  place: string | null;
  confidence: FactConfidence;
  created_by: CreatedBy;
  note_id: number | null;
  note_title: string | null;
  note_body: string | null;
  note_source: string | null;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // ignore non-json error body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

function jsonRequest<T>(
  url: string,
  method: string,
  body?: unknown,
): Promise<T> {
  return request<T>(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export const api = {
  getTree: () => request<TreeData>("/api/tree"),

  listPeople: (q?: string) =>
    request<PersonSummary[]>(
      q ? `/api/people?q=${encodeURIComponent(q)}` : "/api/people",
    ),

  getPerson: (id: number) => request<PersonProfile>(`/api/people/${id}`),

  createPerson: (data: FormData | Record<string, unknown>) =>
    data instanceof FormData
      ? request<Person>("/api/people", { method: "POST", body: data })
      : jsonRequest<Person>("/api/people", "POST", data),

  updatePerson: (id: number, data: FormData | Record<string, unknown>) =>
    data instanceof FormData
      ? request<Person>(`/api/people/${id}`, { method: "PATCH", body: data })
      : jsonRequest<Person>(`/api/people/${id}`, "PATCH", data),

  deletePerson: (id: number) =>
    jsonRequest<{ ok: boolean }>(`/api/people/${id}`, "DELETE"),

  addParent: (childId: number, parentId: number, type: ParentChildType) =>
    jsonRequest<{ ok: boolean }>(`/api/people/${childId}/parents`, "POST", {
      parent_id: parentId,
      type,
    }),

  removeParent: (childId: number, parentId: number) =>
    jsonRequest<{ ok: boolean }>(
      `/api/people/${childId}/parents/${parentId}`,
      "DELETE",
    ),

  addChild: (parentId: number, childId: number, type: ParentChildType) =>
    jsonRequest<{ ok: boolean }>(`/api/people/${parentId}/children`, "POST", {
      child_id: childId,
      type,
    }),

  removeChild: (parentId: number, childId: number) =>
    jsonRequest<{ ok: boolean }>(
      `/api/people/${parentId}/children/${childId}`,
      "DELETE",
    ),

  addPartner: (
    personId: number,
    partnerId: number,
    type: PartnershipType,
    startDate?: string | null,
    endDate?: string | null,
  ) =>
    jsonRequest<Partnership>(`/api/people/${personId}/partners`, "POST", {
      partner_id: partnerId,
      type,
      start_date: startDate || null,
      end_date: endDate || null,
    }),

  removePartner: (personId: number, partnershipId: number) =>
    jsonRequest<{ ok: boolean }>(
      `/api/people/${personId}/partners/${partnershipId}`,
      "DELETE",
    ),

  addFact: (
    personId: number,
    data: {
      type: string;
      value: string;
      date?: string | null;
      place?: string | null;
      confidence?: FactConfidence;
      note_ids?: number[];
    },
  ) => jsonRequest(`/api/people/${personId}/facts`, "POST", data),

  deleteFact: (factId: number) =>
    jsonRequest<{ ok: boolean }>(`/api/facts/${factId}`, "DELETE"),

  linkFactToNote: (factId: number, noteId: number) =>
    jsonRequest<{ ok: boolean }>(`/api/facts/${factId}/notes`, "POST", {
      note_id: noteId,
    }),

  listNotes: (params?: { status?: string; kind?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.kind) qs.set("kind", params.kind);
    if (params?.q) qs.set("q", params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<InboxNote[]>(`/api/notes${suffix}`);
  },

  createNote: (data: FormData | Record<string, unknown>) =>
    data instanceof FormData
      ? request<Note>("/api/notes", { method: "POST", body: data })
      : jsonRequest<Note>("/api/notes", "POST", data),

  updateNoteStatus: (noteId: number, status: NoteStatus) =>
    jsonRequest<InboxNote>(`/api/notes/${noteId}/status`, "PATCH", { status }),

  tagNotePerson: (noteId: number, personId: number) =>
    jsonRequest<{ ok: boolean }>(`/api/notes/${noteId}/people`, "POST", {
      person_id: personId,
    }),

  untagNotePerson: (noteId: number, personId: number) =>
    jsonRequest<{ ok: boolean }>(
      `/api/notes/${noteId}/people/${personId}`,
      "DELETE",
    ),

  deleteNote: (noteId: number) =>
    jsonRequest<{ ok: boolean }>(`/api/notes/${noteId}`, "DELETE"),

  getReview: () =>
    request<{ items: PendingReviewItem[]; count: number }>("/api/review"),

  approveReview: (factId: number, confidence: "likely" | "unverified") =>
    jsonRequest(`/api/review/${factId}/approve`, "POST", { confidence }),

  rejectReview: (factId: number) =>
    jsonRequest<{ ok: boolean }>(`/api/review/${factId}/reject`, "POST"),

  importGedcom: (form: FormData) =>
    request<GedcomImportResult>("/api/import/gedcom", {
      method: "POST",
      body: form,
    }),
};
