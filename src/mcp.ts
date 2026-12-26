import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getDb } from "./db/database";
import { proposeFact } from "./domain/facts";
import {
  addNote,
  getResearchInbox,
  linkNoteToPerson,
  searchNotes,
} from "./domain/notes";
import { listPeople } from "./domain/people";
import { getPersonProfile } from "./domain/profile";

getDb();

const server = new McpServer({
  name: "kin-genealogy",
  version: "0.1.0",
});

function toolHandler<TArgs>(fn: (args: TArgs) => unknown) {
  return async (args: TArgs) => {
    try {
      const data = await fn(args);
      return {
        content: [
          { type: "text" as const, text: JSON.stringify(data, null, 2) },
        ],
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: "text" as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  };
}

server.tool(
  "search_notes",
  "Full-text search across genealogy research notes (title, body, source) using SQLite FTS5.",
  { query: z.string().min(1).describe("Search query text") },
  toolHandler(({ query }) => searchNotes(query)),
);

server.tool(
  "get_research_inbox",
  "List all open research notes (status 'inbox' or 'researching') with tagged people.",
  {},
  toolHandler(() => getResearchInbox()),
);

server.tool(
  "get_person_profile",
  "Get a person's full profile including core details, parents, children, partners, structured facts, and tagged notes.",
  { person_id: z.number().int().positive().describe("ID of the person") },
  toolHandler(({ person_id }) => {
    const profile = getPersonProfile(person_id);
    if (!profile) throw new Error(`Person #${person_id} not found.`);
    return profile;
  }),
);

server.tool(
  "list_people",
  "List people in the family tree with their fact and note counts, optionally filtered by a search string.",
  { search: z.string().optional().describe("Optional name or bio filter") },
  toolHandler(({ search }) => listPeople(search)),
);

server.tool(
  "add_note",
  "Add a new research note (hearsay, lead, or evidence) and optionally tag people.",
  {
    title: z
      .string()
      .nullable()
      .optional()
      .describe("Short title for the note"),
    body: z.string().min(1).describe("Full body of the research note"),
    source: z
      .string()
      .nullable()
      .optional()
      .describe("Source of the note (person, document, URL)"),
    kind: z
      .enum(["hearsay", "lead", "evidence"])
      .default("hearsay")
      .describe("Kind of note"),
    person_ids: z
      .array(z.number().int().positive())
      .optional()
      .describe("Optional array of person IDs to tag on this note"),
  },
  toolHandler(({ title, body, source, kind, person_ids }) =>
    addNote({
      title: title ?? null,
      body,
      source: source ?? null,
      kind,
      person_ids,
    }),
  ),
);

server.tool(
  "propose_fact",
  "Propose a structured fact for a person into the human review queue (always saved with created_by='agent' and confidence='proposed').",
  {
    person_id: z
      .number()
      .int()
      .positive()
      .describe("ID of the person this fact belongs to"),
    type: z
      .string()
      .min(1)
      .describe(
        "Fact type (e.g. occupation, residence, birth_place, immigration)",
      ),
    value: z.string().min(1).describe("Fact value"),
    date: z
      .string()
      .nullable()
      .optional()
      .describe("Optional partial ISO date (YYYY, YYYY-MM, or YYYY-MM-DD)"),
    place: z
      .string()
      .nullable()
      .optional()
      .describe("Optional place associated with the fact"),
    note_id: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .describe("Optional source note ID to link in fact_notes"),
  },
  toolHandler(({ person_id, type, value, date, place, note_id }) =>
    proposeFact({
      person_id,
      type,
      value,
      date: date ?? null,
      place: place ?? null,
      note_id: note_id ?? null,
    }),
  ),
);

server.tool(
  "link_note_to_person",
  "Tag an existing note to an existing person.",
  {
    note_id: z.number().int().positive().describe("ID of the note"),
    person_id: z.number().int().positive().describe("ID of the person"),
  },
  toolHandler(({ note_id, person_id }) => {
    linkNoteToPerson(note_id, person_id);
    return { ok: true, note_id, person_id };
  }),
);

await server.connect(new StdioServerTransport());
