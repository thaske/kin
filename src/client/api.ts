import type {
  Fact,
  FactConfidence,
  GedcomImportResult,
  InboxNote,
  Note,
  NoteCategory,
  NoteKind,
  NoteStatus,
  ParentChildType,
  Partnership,
  PartnershipType,
  PendingReviewItem,
  Person,
  PersonProfile,
  PersonSummary,
  RelationKind,
  RelationshipNoteInput,
  TreeData,
} from "../shared/types";

/** Plain links: the browser downloads the response. */
export const BACKUP_URL = "/api/backup";
export const GEDCOM_EXPORT_URL = "/api/export/gedcom";

type Ok = { ok: boolean };

export interface FactInput {
  type: string;
  value: string;
  date: string | null;
  place: string | null;
  confidence: FactConfidence;
}

export interface NoteInput {
  title: string;
  body: string;
  source: string | null;
  kind: NoteKind;
  category: NoteCategory | null;
  status: NoteStatus;
}

/** Either an existing person (`person_id`) or details for a new one. */
export interface RelativeInput {
  relation: RelationKind;
  person_id?: number;
  person?: {
    first_name: string;
    last_name?: string;
    birth_date?: string;
    death_date?: string;
    gender?: string;
  };
  parent_type?: ParentChildType;
  partnership_type?: PartnershipType;
  start_date?: string;
  end_date?: string;
  other_parent_id?: number;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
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
    throw new ApiError(message, res.status);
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

  listPeople: () => request<PersonSummary[]>("/api/people"),

  getPerson: (key: string | number) =>
    request<PersonProfile>(`/api/people/${encodeURIComponent(key)}`),

  createPerson: (data: FormData) =>
    request<Person>("/api/people", { method: "POST", body: data }),

  updatePerson: (id: number, data: FormData) =>
    request<Person>(`/api/people/${id}`, { method: "PATCH", body: data }),

  setSelf: (personId: number | null) =>
    jsonRequest<Ok>("/api/self", "PUT", { person_id: personId }),

  addRelative: (personId: number, data: RelativeInput) =>
    jsonRequest<Person>(`/api/people/${personId}/relatives`, "POST", data),

  deletePerson: (id: number) => jsonRequest<Ok>(`/api/people/${id}`, "DELETE"),

  removeSibling: (personId: number, siblingId: number) =>
    jsonRequest<Ok>(`/api/people/${personId}/siblings/${siblingId}`, "DELETE"),

  linkNoteToRelationship: (input: RelationshipNoteInput) =>
    jsonRequest<Ok>("/api/relationship-notes", "POST", input),

  unlinkRelationshipNote: (linkId: number) =>
    jsonRequest<Ok>(`/api/relationship-notes/${linkId}`, "DELETE"),

  addParent: (childId: number, parentId: number, type: ParentChildType) =>
    jsonRequest<Ok>(`/api/people/${childId}/parents`, "POST", {
      parent_id: parentId,
      type,
    }),

  removeParent: (childId: number, parentId: number) =>
    jsonRequest<Ok>(`/api/people/${childId}/parents/${parentId}`, "DELETE"),

  addChild: (parentId: number, childId: number, type: ParentChildType) =>
    jsonRequest<Ok>(`/api/people/${parentId}/children`, "POST", {
      child_id: childId,
      type,
    }),

  removeChild: (parentId: number, childId: number) =>
    jsonRequest<Ok>(`/api/people/${parentId}/children/${childId}`, "DELETE"),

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
    jsonRequest<Ok>(
      `/api/people/${personId}/partners/${partnershipId}`,
      "DELETE",
    ),

  addFact: (
    personId: number,
    data: FactInput & { note_ids?: number[]; created_by?: string },
  ) => jsonRequest<Fact>(`/api/people/${personId}/facts`, "POST", data),

  updateFact: (factId: number, data: Partial<FactInput>) =>
    jsonRequest<Fact>(`/api/facts/${factId}`, "PATCH", data),

  deleteFact: (factId: number) =>
    jsonRequest<Ok>(`/api/facts/${factId}`, "DELETE"),

  linkFactToNote: (factId: number, noteId: number) =>
    jsonRequest<Ok>(`/api/facts/${factId}/notes`, "POST", {
      note_id: noteId,
    }),

  listNotes: () => request<InboxNote[]>("/api/notes"),
  noteDestination: (id: number) =>
    request<{ path: string | null }>(`/api/notes/${id}/destination`),

  createNote: (data: FormData) =>
    request<Note>("/api/notes", { method: "POST", body: data }),

  updateNote: (noteId: number, data: Partial<NoteInput> | FormData) =>
    data instanceof FormData
      ? request<InboxNote>(`/api/notes/${noteId}`, {
          method: "PATCH",
          body: data,
        })
      : jsonRequest<InboxNote>(`/api/notes/${noteId}`, "PATCH", data),

  deleteAttachment: (noteId: number, attachmentId: number) =>
    jsonRequest<Ok>(
      `/api/notes/${noteId}/attachments/${attachmentId}`,
      "DELETE",
    ),

  tagNotePerson: (noteId: number, personId: number) =>
    jsonRequest<Ok>(`/api/notes/${noteId}/people`, "POST", {
      person_id: personId,
    }),

  untagNotePerson: (noteId: number, personId: number) =>
    jsonRequest<Ok>(`/api/notes/${noteId}/people/${personId}`, "DELETE"),

  deleteNote: (noteId: number) =>
    jsonRequest<Ok>(`/api/notes/${noteId}`, "DELETE"),

  getReview: () =>
    request<{ items: PendingReviewItem[]; count: number }>("/api/review"),

  getReviewCount: () => request<{ count: number }>("/api/review/count"),

  approveReview: (factId: number, confidence: "likely" | "unverified") =>
    jsonRequest(`/api/review/${factId}/approve`, "POST", { confidence }),

  rejectReview: (factId: number) =>
    jsonRequest<Ok>(`/api/review/${factId}/reject`, "POST"),

  restoreReview: (factId: number) =>
    jsonRequest<Fact>(`/api/review/${factId}/restore`, "POST"),

  importGedcom: (form: FormData) =>
    request<GedcomImportResult>("/api/import/gedcom", {
      method: "POST",
      body: form,
    }),
};
