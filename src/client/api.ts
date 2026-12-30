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
  TreeInfo,
} from "../shared/types";
import { apiUrl } from "./lib/trees";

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
  created_by?: CreatedBy;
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
  listTrees: () => request<{ trees: TreeInfo[] }>("/api/trees"),

  createTree: (name: string) =>
    jsonRequest<TreeInfo>("/api/trees", "POST", { name }),

  renameTree: (slug: string, name: string) =>
    jsonRequest<TreeInfo>(`/api/trees/${encodeURIComponent(slug)}`, "PATCH", {
      name,
    }),

  deleteTree: (slug: string) =>
    jsonRequest<Ok>(`/api/trees/${encodeURIComponent(slug)}`, "DELETE"),

  evidence: (kind: "note" | "brief", id: number) =>
    request<{
      citation: Record<string, string | null> | null;
      history: {
        id: number;
        title: string | null;
        recorded: string | null;
        body: string;
        source: string | null;
        updated_by: CreatedBy | null;
      }[];
    }>(apiUrl(`/api/evidence/${kind}/${id}`)),
  getTree: () => request<TreeData>(apiUrl("/api/tree")),

  listPeople: (query: PeopleQuery & PageQuery, signal?: AbortSignal) =>
    request<Page<PersonSummary> & { everyone: number }>(
      apiUrl(`/api/people?${toParams(query)}`),
      { signal },
    ),

  getPerson: (key: string | number) =>
    request<PersonProfile>(apiUrl(`/api/people/${encodeURIComponent(key)}`)),

  createPerson: (data: FormData) =>
    request<Person>(apiUrl("/api/people"), { method: "POST", body: data }),

  updatePerson: (id: number, data: FormData) =>
    request<Person>(apiUrl(`/api/people/${id}`), {
      method: "PATCH",
      body: data,
    }),

  setSelf: (personId: number | null) =>
    jsonRequest<Ok>(apiUrl("/api/self"), "PUT", { person_id: personId }),

  addRelative: (personId: number, data: RelativeInput) =>
    jsonRequest<Person>(
      apiUrl(`/api/people/${personId}/relatives`),
      "POST",
      data,
    ),

  deletePerson: (id: number) =>
    jsonRequest<Ok>(apiUrl(`/api/people/${id}`), "DELETE"),

  removeSibling: (personId: number, siblingId: number) =>
    jsonRequest<Ok>(
      apiUrl(`/api/people/${personId}/siblings/${siblingId}`),
      "DELETE",
    ),

  linkNoteToRelationship: (input: RelationshipNoteInput) =>
    jsonRequest<Ok>(apiUrl("/api/relationship-notes"), "POST", input),

  changeParentType: (
    childId: number,
    parentId: number,
    expected: ParentChildType,
    type: ParentChildType,
  ) =>
    jsonRequest<Ok>(
      apiUrl(`/api/people/${childId}/parents/${parentId}`),
      "PATCH",
      {
        expected,
        type,
      },
    ),

  removeParent: (childId: number, parentId: number) =>
    jsonRequest<Ok>(
      apiUrl(`/api/people/${childId}/parents/${parentId}`),
      "DELETE",
    ),

  removeChild: (parentId: number, childId: number) =>
    jsonRequest<Ok>(
      apiUrl(`/api/people/${parentId}/children/${childId}`),
      "DELETE",
    ),

  updatePartner: (
    personId: number,
    partnershipId: number,
    expected: PartnershipDetails,
    next: PartnershipDetails,
  ) =>
    jsonRequest<Partnership>(
      apiUrl(`/api/people/${personId}/partners/${partnershipId}`),
      "PATCH",
      { expected, ...next },
    ),

  removePartner: (personId: number, partnershipId: number) =>
    jsonRequest<Ok>(
      apiUrl(`/api/people/${personId}/partners/${partnershipId}`),
      "DELETE",
    ),

  addFact: (
    personId: number,
    data: FactInput & { note_ids?: number[]; created_by?: string },
  ) => jsonRequest<Fact>(apiUrl(`/api/people/${personId}/facts`), "POST", data),

  updateFact: (factId: number, data: Partial<FactInput>) =>
    jsonRequest<Fact>(apiUrl(`/api/facts/${factId}`), "PATCH", data),

  deleteFact: (factId: number) =>
    jsonRequest<Ok>(apiUrl(`/api/facts/${factId}`), "DELETE"),

  linkFactToNote: (factId: number, noteId: number) =>
    jsonRequest<Ok>(apiUrl(`/api/facts/${factId}/notes`), "POST", {
      note_id: noteId,
    }),

  unlinkFactFromNote: (factId: number, noteId: number) =>
    jsonRequest<Ok>(apiUrl(`/api/facts/${factId}/notes/${noteId}`), "DELETE"),

  listNotes: (query: NoteQuery & PageQuery, signal?: AbortSignal) =>
    request<Page<InboxNote>>(apiUrl(`/api/notes?${toParams(query)}`), {
      signal,
    }),

  getNote: (id: number) => request<InboxNote>(apiUrl(`/api/notes/${id}`)),

  createNote: (data: FormData) =>
    request<Note>(apiUrl("/api/notes"), { method: "POST", body: data }),

  updateNote: (noteId: number, data: Partial<NoteInput> | FormData) =>
    data instanceof FormData
      ? request<InboxNote>(apiUrl(`/api/notes/${noteId}`), {
          method: "PATCH",
          body: data,
        })
      : jsonRequest<InboxNote>(apiUrl(`/api/notes/${noteId}`), "PATCH", data),

  deleteAttachment: (noteId: number, attachmentId: number) =>
    jsonRequest<Ok>(
      apiUrl(`/api/notes/${noteId}/attachments/${attachmentId}`),
      "DELETE",
    ),

  tagNotePerson: (noteId: number, personId: number) =>
    jsonRequest<Ok>(apiUrl(`/api/notes/${noteId}/people`), "POST", {
      person_id: personId,
    }),

  untagNotePerson: (noteId: number, personId: number) =>
    jsonRequest<Ok>(
      apiUrl(`/api/notes/${noteId}/people/${personId}`),
      "DELETE",
    ),

  deleteNote: (noteId: number) =>
    jsonRequest<Ok>(apiUrl(`/api/notes/${noteId}`), "DELETE"),

  listResearchBriefs: (
    query: ResearchBriefQuery & PageQuery,
    signal?: AbortSignal,
  ) =>
    request<Page<ResearchBrief>>(
      apiUrl(`/api/research-briefs?${toParams(query)}`),
      {
        signal,
      },
    ),

  getResearchBrief: (id: number) =>
    request<ResearchBrief>(apiUrl(`/api/research-briefs/${id}`)),

  createResearchBrief: (data: ResearchBriefInput) =>
    jsonRequest<ResearchBrief>(apiUrl("/api/research-briefs"), "POST", data),

  updateResearchBrief: (id: number, data: ResearchBriefInput) =>
    jsonRequest<ResearchBrief>(
      apiUrl(`/api/research-briefs/${id}`),
      "PATCH",
      data,
    ),

  deleteResearchBrief: (id: number) =>
    jsonRequest<Ok>(apiUrl(`/api/research-briefs/${id}`), "DELETE"),

  importGedcom: (form: FormData) =>
    request<GedcomImportResult>(apiUrl("/api/import/gedcom"), {
      method: "POST",
      body: form,
    }),
};
