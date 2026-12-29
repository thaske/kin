import type {
  CreatedBy,
  Fact,
  FactConfidence,
  GedcomImportResult,
  InboxNote,
  Note,
  NoteCategory,
  NoteSort,
  Page,
  ParentChildType,
  Partnership,
  PartnershipDetails,
  PartnershipType,
  PeopleFilter,
  PeopleSort,
  Person,
  PersonProfile,
  PersonSummary,
  RelationKind,
  RelationshipNoteInput,
  ResearchBrief,
  ResearchSort,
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
  category: NoteCategory | null;
}

export interface ResearchBriefInput {
  status?: "active" | "history";
  title: string;
  body: string;
  person_ids?: number[];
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
  same_parents?: boolean;
  created_by?: CreatedBy;
}

export interface PageQuery {
  limit?: number;
  offset?: number;
}

export interface PeopleQuery {
  q?: string;
  sort?: PeopleSort;
  filter?: PeopleFilter;
  ids?: number[];
  exclude?: number[];
}

/** Empty values mean no filter. */
export interface NoteQuery {
  category?: NoteCategory | "";
  person_id?: number;
  has_attachment?: boolean;
  untagged?: boolean;
  cited?: boolean;
  sort?: NoteSort;
  contains?: string;
  exclude?: number[];
}

export interface ResearchBriefQuery {
  status?: "active" | "history";
  person_id?: number;
  untagged?: boolean;
  sort?: ResearchSort;
  contains?: string;
}

function toParams(query: object): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    const text = String(value ?? "").trim();
    if (text) params.set(name, text);
  }
  return params;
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
  evidence: (kind: "note" | "brief", id: number) =>
    request<{
      files: {
        id: number;
        file_path: string;
        original_name: string;
        issue: string | null;
      }[];
      citation: Record<string, string | null> | null;
      history: {
        id: number;
        title: string | null;
        recorded: string | null;
        body: string;
        source: string | null;
      }[];
    }>(`/api/evidence/${kind}/${id}`),
  getTree: () => request<TreeData>("/api/tree"),

  listPeople: (query: PeopleQuery & PageQuery, signal?: AbortSignal) =>
    request<Page<PersonSummary> & { everyone: number }>(
      `/api/people?${toParams(query)}`,
      { signal },
    ),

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

  changeParentType: (
    childId: number,
    parentId: number,
    expected: ParentChildType,
    type: ParentChildType,
  ) =>
    jsonRequest<Ok>(`/api/people/${childId}/parents/${parentId}`, "PATCH", {
      expected,
      type,
    }),

  removeParent: (childId: number, parentId: number) =>
    jsonRequest<Ok>(`/api/people/${childId}/parents/${parentId}`, "DELETE"),

  removeChild: (parentId: number, childId: number) =>
    jsonRequest<Ok>(`/api/people/${parentId}/children/${childId}`, "DELETE"),

  updatePartner: (
    personId: number,
    partnershipId: number,
    expected: PartnershipDetails,
    next: PartnershipDetails,
  ) =>
    jsonRequest<Partnership>(
      `/api/people/${personId}/partners/${partnershipId}`,
      "PATCH",
      { expected, ...next },
    ),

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

  unlinkFactFromNote: (factId: number, noteId: number) =>
    jsonRequest<Ok>(`/api/facts/${factId}/notes/${noteId}`, "DELETE"),

  listNotes: (query: NoteQuery & PageQuery, signal?: AbortSignal) =>
    request<Page<InboxNote>>(`/api/notes?${toParams(query)}`, { signal }),

  getNote: (id: number) => request<InboxNote>(`/api/notes/${id}`),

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

  listResearchBriefs: (
    query: ResearchBriefQuery & PageQuery,
    signal?: AbortSignal,
  ) =>
    request<Page<ResearchBrief>>(`/api/research-briefs?${toParams(query)}`, {
      signal,
    }),

  getResearchBrief: (id: number) =>
    request<ResearchBrief>(`/api/research-briefs/${id}`),

  createResearchBrief: (data: ResearchBriefInput) =>
    jsonRequest<ResearchBrief>("/api/research-briefs", "POST", data),

  updateResearchBrief: (id: number, data: ResearchBriefInput) =>
    jsonRequest<ResearchBrief>(`/api/research-briefs/${id}`, "PATCH", data),

  deleteResearchBrief: (id: number) =>
    jsonRequest<Ok>(`/api/research-briefs/${id}`, "DELETE"),

  importGedcom: (form: FormData) =>
    request<GedcomImportResult>("/api/import/gedcom", {
      method: "POST",
      body: form,
    }),
};
