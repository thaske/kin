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

export async function runMcp(): Promise<void> {
  getDb();

  const server = new McpServer({
    name: "kin-genealogy",
    version: "0.1.0",
  });

  type ToolResult = {
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
  };

  function toolHandler<TArgs>(fn: (args: TArgs) => unknown) {
    return async (args: TArgs): Promise<ToolResult> => {
      try {
        const data = await fn(args);
        return {
          content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: "text", text: `Error: ${message}` }],
          isError: true,
        };
      }
    };
  }

  function registerTypedTool<T extends z.ZodType>(
    name: string,
    description: string,
    inputSchema: T,
    fn: (args: z.infer<T>) => unknown,
  ): void {
    const register = server.registerTool.bind(server) as (
      toolName: string,
      config: { description: string; inputSchema: unknown },
      cb: (args: z.infer<T>) => Promise<ToolResult>,
    ) => void;
    register(name, { description, inputSchema }, toolHandler(fn));
  }

  registerTypedTool(
    "search_notes",
    "Full-text search across genealogy research notes (title, body, source) using SQLite FTS5.",
    z.object({ query: z.string().min(1).describe("Search query text") }),
    ({ query }) => searchNotes(query),
  );

  server.registerTool(
    "get_research_inbox",
    {
      description:
        "List all open research notes (status 'inbox' or 'researching') with tagged people.",
    },
    toolHandler(() => getResearchInbox()),
  );

  registerTypedTool(
    "get_person_profile",
    "Get a person's full profile including core details, parents, children, partners, siblings, structured facts, and tagged notes.",
    z.object({
      person_id: z.number().int().positive().describe("ID of the person"),
    }),
    ({ person_id }) => {
      const profile = getPersonProfile(person_id);
      if (!profile) throw new Error(`Person #${person_id} not found.`);
      return profile;
    },
  );

  registerTypedTool(
    "list_people",
    "List people in the family tree with their fact and note counts, optionally filtered by a search string.",
    z.object({
      search: z.string().optional().describe("Optional name or bio filter"),
    }),
    ({ search }) => listPeople(search),
  );

  registerTypedTool(
    "add_note",
    "Add a new research note (hearsay, lead, or evidence) and optionally tag people.",
    z.object({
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
    }),
    ({ title, body, source, kind, person_ids }) =>
      addNote({
        title: title ?? null,
        body,
        source: source ?? null,
        kind,
        person_ids,
      }),
  );

  registerTypedTool(
    "propose_fact",
    "Propose a structured fact for a person into the human review queue (always saved with created_by='agent' and confidence='proposed').",
    z.object({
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
        .describe(
          "Optional date: YYYY, YYYY-MM or YYYY-MM-DD, or 'about 1890' when approximate",
        ),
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
    }),
    ({ person_id, type, value, date, place, note_id }) =>
      proposeFact({
        person_id,
        type,
        value,
        date: date ?? null,
        place: place ?? null,
        note_id: note_id ?? null,
      }),
  );

  registerTypedTool(
    "link_note_to_person",
    "Tag an existing note to an existing person.",
    z.object({
      note_id: z.number().int().positive().describe("ID of the note"),
      person_id: z.number().int().positive().describe("ID of the person"),
    }),
    ({ note_id, person_id }) => {
      linkNoteToPerson(note_id, person_id);
      return { ok: true, note_id, person_id };
    },
  );

  await server.connect(new StdioServerTransport());
}

if (import.meta.main) {
  await runMcp();
}
