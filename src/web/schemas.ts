import { z } from "zod";
import { originalMessages } from "../shared/originalMessages";
import { NOTE_CATEGORIES } from "../shared/types";

/** Shapes of API input. The domain layer still checks what the values mean. */
const text = z.string().nullish();
export const idSchema = z.coerce.number().int().positive();

const parentType = z.enum(["unspecified", "biological", "adoptive", "step"]);
const partnershipType = z.enum(["married", "partner", "divorced"]);
const confidence = z.enum(["unverified", "likely", "verified"]);
const noteCategory = z.enum(NOTE_CATEGORIES);

/** Form fields repeat per value, so a single value arrives as a bare string. */
const idList = z.preprocess(
  (v) => (v === undefined || Array.isArray(v) ? v : [v]),
  z.array(idSchema).optional(),
);

export const createPersonSchema = z.object({
  first_name: z.string(),
  last_name: text,
  birth_date: text,
  death_date: text,
  bio: text,
  gender: text,
});
export const updatePersonSchema = createPersonSchema.partial();

export const selfSchema = z.object({ person_id: idSchema.nullable() });

export const addRelativeSchema = z.object({
  relation: z.enum(["parent", "child", "partner", "sibling"]),
  person_id: idSchema.optional(),
  person: createPersonSchema.optional(),
  parent_type: parentType.optional(),
  partnership_type: partnershipType.optional(),
  start_date: text,
  end_date: text,
  other_parent_id: idSchema.nullish(),
  same_parents: z.boolean().optional(),
  created_by: z.enum(["user", "agent"]).optional(),
});

export const relationshipNoteSchema = z.object({
  person_id: idSchema,
  relative_id: idSchema,
  relation: z.enum(["parent", "child", "partner", "sibling"]),
  note_id: idSchema,
  explanation: text,
});

export const changeParentTypeSchema = z.object({
  expected: parentType,
  type: parentType,
});

const partnershipDetails = z.object({
  type: partnershipType,
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
});
export const updatePartnershipSchema = partnershipDetails.extend({
  expected: partnershipDetails,
});

export const addFactSchema = z.object({
  type: z.string(),
  value: z.string(),
  date: text,
  place: text,
  confidence: confidence.optional(),
  created_by: z.enum(["user", "agent"]).optional(),
  note_ids: idList,
});
export const updateFactSchema = z
  .object({
    type: z.string(),
    value: z.string(),
    date: z.string().nullable(),
    place: z.string().nullable(),
    confidence,
  })
  .partial();
export const linkNoteSchema = z.object({ note_id: idSchema });

/** Ids in one query parameter, as "1,2,3". */
const idsParam = z
  .string()
  .transform((value) => value.split(",").filter(Boolean))
  .pipe(z.array(idSchema))
  .optional();

export const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().nonnegative().default(0),
});

export const peopleQuerySchema = pageSchema.extend({
  q: z.string().optional(),
  sort: z.enum(["name", "surname", "birth", "documented", "recent"]).optional(),
  filter: z.enum(["agent", "missing_dates", "sparse"]).optional(),
  ids: idsParam,
  exclude: idsParam,
});

const boolParam = z
  .enum(["true", "false"])
  .transform((value) => value === "true")
  .optional();

const listSort = z.enum(["newest", "oldest", "title"]).optional();

export const noteFilterSchema = z.object({
  category: noteCategory.optional(),
  person_id: idSchema.optional(),
  has_attachment: boolParam,
  untagged: boolParam,
  cited: boolParam,
  created_by: z.enum(["user", "agent"]).optional(),
  sort: listSort,
  contains: z.string().optional(),
  exclude: idsParam,
});
const citationObject = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the citation a work or collection title."),
  author: text,
  publication: text,
  locator: text,
  url: text,
  accessed: text,
  identifier: text,
  kind: text,
});
const citation = z
  .preprocess(
    (v) => (typeof v === "string" ? JSON.parse(v) : v),
    citationObject,
  )
  .optional();
const updateCitation = z
  .preprocess(
    (v) => (typeof v === "string" ? JSON.parse(v) : v),
    citationObject.nullable(),
  )
  .optional();

const messageList = z.preprocess(
  (v) => (typeof v === "string" ? JSON.parse(v) : v),
  originalMessages,
);

export const addNoteSchema = z.object({
  original_messages: messageList.optional(),
  citation,
  title: text,
  body: z.string(),
  source: text,
  category: noteCategory.nullish(),
  person_ids: idList,
});
export const updateNoteSchema = z
  .object({
    original_messages: messageList,
    expected_original_messages: messageList,
    citation: updateCitation,
    title: z.string().nullable(),
    body: z.string(),
    source: z.string().nullable(),
    category: z
      .union([noteCategory, z.literal("").transform(() => null)])
      .nullable(),
  })
  .partial();
export const tagPersonSchema = z.object({ person_id: idSchema });

export const researchBriefFilterSchema = z.object({
  status: z.enum(["active", "history"]).optional(),
  person_id: idSchema.optional(),
  untagged: boolParam,
  sort: listSort,
  contains: z.string().optional(),
});
export const saveResearchBriefSchema = z.object({
  status: z.enum(["active", "history"]).optional(),
  title: z.string(),
  body: z.string(),
  person_ids: idList,
});

export const importSchema = z.object({
  mode: z.enum(["merge", "replace"]).default("merge"),
  dry_run: z.enum(["true", "false"]).default("false"),
});

export const treeNameSchema = z.object({
  name: z.string(),
});
