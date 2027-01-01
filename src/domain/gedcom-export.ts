import { getDb } from "../db/database";
import { parseSingleDate } from "../shared/dates";
import type {
  Fact,
  ParentChildType,
  Partnership,
  Person,
} from "../shared/types";
import { listFactsForPerson } from "./facts";
import {
  EVENT_TAG_MAP,
  PARTNERSHIP_END_EVENT,
  PARTNERSHIP_EVENT,
} from "./gedcom";
import { listPeople } from "./people";
import { listParentChildEdges, listPartnerships } from "./relationships";

const MAX_LINE_CHARS = 180;
const MONTHS = "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ");
const FACT_TAGS = new Map(
  Object.entries(EVENT_TAG_MAP)
    .filter(([tag]) => tag !== "MARR") // a family event, not a personal one
    .map(([tag, type]) => [type, tag]),
);

interface Family {
  xref: string;
  parents: number[];
  partnership?: Partnership;
  children: Array<{ id: number; type: ParentChildType }>;
}

function gedcomDate(stored: string): string {
  const formatPart = (part: string) => {
    const iso = parseSingleDate(part);
    return iso ? gedcomDate(iso) : part.toUpperCase();
  };
  const bounds = stored.match(/^(BEF|AFT|CAL|EST) (.+)$/i);
  if (bounds) return `${bounds[1].toUpperCase()} ${formatPart(bounds[2])}`;
  const range = stored.match(/^(BET|FROM) (.+?) (AND|TO) (.+)$/i);
  if (range)
    return `${range[1].toUpperCase()} ${formatPart(range[2])} ${range[3].toUpperCase()} ${formatPart(range[4])}`;
  const [year, month, day] = stored.replace(/~$/, "").split("-");
  const parts = [
    day ? String(Number(day)) : null,
    month ? MONTHS[Number(month) - 1] : null,
    year,
  ];
  const text = parts.filter(Boolean).join(" ");
  return stored.endsWith("~") ? `ABT ${text}` : text;
}

/** Splits long lines for CONC, never next to a space (readers trim those). */
function splitLongLine(line: string): string[] {
  const chars = [...line.replaceAll("\t", " ")];
  const chunks: string[] = [];
  let start = 0;
  while (start < chars.length) {
    let end = start;
    let width = 0;
    while (end < chars.length && width < MAX_LINE_CHARS)
      width += chars[end++] === "@" ? 2 : 1;
    if (end === chars.length) break;
    const limit = end;
    while (
      end > start + 1 &&
      (/\s/.test(chars[end]) || /\s/.test(chars[end - 1]))
    ) {
      end--;
    }
    if (end === start + 1) end = limit;
    chunks.push(chars.slice(start, end).join(""));
    start = end;
  }
  chunks.push(chars.slice(start).join(""));
  return chunks;
}

class GedcomWriter {
  constructor(readonly seven: boolean) {}
  private readonly lines: string[] = [];

  add(level: number, tag: string, value?: string | null): void {
    const [first, ...rest] = (value ?? "")
      .replaceAll("\r", "")
      .split("\n")
      .map((line) => (this.seven ? [line] : splitLongLine(line)));
    this.push(level, tag, first[0]);
    for (const chunk of first.slice(1)) this.push(level + 1, "CONC", chunk);
    for (const [head, ...tail] of rest) {
      this.push(level + 1, "CONT", head);
      for (const chunk of tail) this.push(level + 1, "CONC", chunk);
    }
  }

  citation(level: number, id: number) {
    const row = this.documents.get(id);
    if (!row) return;
    if (row.category === "memory") {
      this.push(level, this.seven ? "SNOTE" : "NOTE", `@M${id}@`, true);
      return;
    }
    this.push(level, "SOUR", `@S${id}@`, true);
    this.addIf(
      level + 1,
      "PAGE",
      row.locator && row.locator.length < 170 ? row.locator : null,
    );
    this.addIf(
      level + 1,
      "NOTE",
      [row.url, row.identifier].filter(Boolean).join("\n"),
    );
  }

  readonly documents = new Map(
    getDb()
      .query<
        {
          id: number;
          category: string;
          title: string;
          source: string;
          body: string;
          work: string;
          author: string;
          publication: string;
          locator: string;
          url: string;
          identifier: string;
          accessed: string;
          kind: string;
        },
        []
      >(
        `SELECT n.*,s.title AS work,s.author,s.publication,c.locator,c.url,c.identifier,c.accessed,c.kind FROM notes n LEFT JOIN citations c ON n.id=c.note_id LEFT JOIN sources s ON s.id=c.source_id ORDER BY n.id`,
      )
      .all()
      .map((row) => [row.id, row]),
  );
  writeDocuments() {
    for (const row of this.documents.values()) {
      if (row.category === "memory") {
        this.add(0, `@M${row.id}@ ${this.seven ? "SNOTE" : "NOTE"}`, row.body);
        this.addIf(1, "_WORK", row.work);
        this.addIf(1, "_AUTHOR", row.author);
        this.addIf(1, "_PUBLICATION", row.publication);
      } else {
        this.add(0, `@S${row.id}@`, "SOUR");
        this.add(
          1,
          "TITL",
          row.work || row.title || row.source || "Untitled record",
        );
        this.addIf(1, "AUTH", row.author);
        this.addIf(1, "PUBL", row.publication);
        this.add(1, "TEXT", row.body);
        this.addIf(
          1,
          "NOTE",
          [row.locator, row.url, row.identifier, row.accessed]
            .filter(Boolean)
            .join("\n"),
        );
      }
      this.addIf(1, "_LOC", row.locator);
      this.addIf(1, "_URL", row.url);
      this.addIf(1, "_ID", row.identifier);
      this.addIf(1, "_ACCESS", row.accessed);
      this.addIf(1, "_KIND", row.kind);
      this.addIf(1, "_TITLE", row.title);
      this.addIf(1, "_SOURCE", row.source);
    }
  }

  fact(fact: Fact) {
    this.add(2, "_VALUE", fact.value);
    this.add(2, "_CONF", fact.confidence);
    for (const row of getDb()
      .query<{ note_id: number }, [number]>(
        "SELECT note_id FROM fact_notes WHERE fact_id=?",
      )
      .all(fact.id))
      this.citation(2, row.note_id);
  }
  addIf(level: number, tag: string, value?: string | null): void {
    if (value) this.add(level, tag, value);
  }

  addDate(level: number, stored?: string | null): void {
    if (stored) this.add(level, "DATE", gedcomDate(stored));
  }

  toString(): string {
    return `${this.lines.join("\n")}\n`;
  }

  private push(
    level: number,
    tag: string,
    value: string,
    isPointer = false,
  ): void {
    const pointer =
      isPointer ||
      (/^(FAMS|FAMC|SUBM|HUSB|WIFE|CHIL|SOUR|SNOTE|ASSO|_PARENT|_CHILD)$/.test(
        tag,
      ) &&
        /^@[^@]+@$/.test(value));
    if (!pointer)
      value = this.seven
        ? value.replace(/^@/, "@@")
        : value.replaceAll("@", "@@");
    this.lines.push(value ? `${level} ${tag} ${value}` : `${level} ${tag}`);
  }
}

function assignXrefs(people: Person[]): Map<number, string> {
  const xrefs = new Map<number, string>();
  const used = new Set<string>();
  for (const { id, external_id } of people) {
    if (
      external_id &&
      /^@[A-Z0-9_]{1,19}@$/.test(external_id) &&
      !/^@(?:[FSM]\d+|SUBMIT|VOID)@$/.test(external_id)
    ) {
      xrefs.set(id, external_id);
      used.add(external_id);
    }
  }
  for (const { id } of people) {
    if (xrefs.has(id)) continue;
    let xref = `@KIN${id}@`;
    while (used.has(xref)) xref = xref.replace("@KIN", "@KINX");
    xrefs.set(id, xref);
    used.add(xref);
  }
  return xrefs;
}

/** GEDCOM families hold at most two parents, who share one link type per child. */
function buildFamilies(): Family[] {
  const families: Family[] = [];
  const byParents = new Map<string, Family>();

  const familyFor = (parents: number[]): Family => {
    const key = [...parents].sort((a, b) => a - b).join("-");
    let family = byParents.get(key);
    if (!family) {
      family = { xref: `@F${families.length + 1}@`, parents, children: [] };
      byParents.set(key, family);
      families.push(family);
    }
    return family;
  };

  for (const partnership of listPartnerships()) {
    familyFor([partnership.person_a_id, partnership.person_b_id]).partnership =
      partnership;
  }

  const edgesByChild = Map.groupBy(listParentChildEdges(), (e) => e.child_id);
  for (const [childId, edges] of edgesByChild) {
    const remaining = [...edges];
    while (remaining.length > 0) {
      const edge = remaining.shift();
      if (!edge) break;
      // A two-parent FAM would imply a partnership on reimport. Keep separate
      // parent links separate unless Kin actually records the couple.
      const mate = remaining.find(
        (e) =>
          e.type === edge.type &&
          byParents.has(
            [edge.parent_id, e.parent_id].sort((a, b) => a - b).join("-"),
          ),
      );
      if (mate) remaining.splice(remaining.indexOf(mate), 1);
      const parents = mate
        ? [edge.parent_id, mate.parent_id]
        : [edge.parent_id];
      familyFor(parents).children.push({ id: childId, type: edge.type });
    }
  }
  return families;
}

const gedcomName = (first: string, last?: string | null) =>
  `${first.replaceAll("/", " ")} /${(last ?? "").replaceAll("/", " ")}/`;

function writeVital(
  out: GedcomWriter,
  tag: "BIRT" | "DEAT",
  date: string | null,
  fact: Fact | undefined,
): void {
  // An observation with a different date must not become the profile conclusion.
  if (fact && fact.date !== date) {
    if (date) {
      out.add(1, tag);
      out.addDate(2, date);
    }
    writeFact(out, fact);
    return;
  }
  if (!date && !fact) return;
  out.add(1, tag);
  out.addDate(2, date ?? fact?.date);
  out.addIf(2, "PLAC", fact?.place);
  if (fact) out.fact(fact);
  if (fact && fact.value !== fact.place) out.add(2, "NOTE", fact.value);
}

function writeFact(out: GedcomWriter, fact: Fact): void {
  if (
    fact.type === "aka" &&
    !fact.place &&
    !fact.date &&
    !fact.value.includes("\n") &&
    (out.seven || fact.value.length <= 116)
  ) {
    out.add(1, "NAME", gedcomName(fact.value));
    out.fact(fact);
    return;
  }
  const tag = FACT_TAGS.get(fact.type);
  if (!tag || tag === "_MILT" || (tag === "OCCU" && fact.value.length > 90)) {
    out.add(1, "FACT", fact.value.length > 85 ? fact.type : fact.value);
    if (fact.value.length > 85) out.add(2, "NOTE", fact.value);
    out.add(2, "TYPE", fact.type);
  } else if (tag === "OCCU") {
    out.add(1, tag, fact.value);
  } else {
    out.add(1, tag);
    if (fact.value !== fact.place) out.add(2, "NOTE", fact.value);
  }
  out.fact(fact);
  out.addDate(2, fact.date);
  out.addIf(2, "PLAC", fact.place);
}

function writeFamilyLinks(
  out: GedcomWriter,
  personId: number,
  families: Family[],
): void {
  for (const family of families) {
    const link = family.children.find((c) => c.id === personId);
    if (link) {
      out.add(1, "FAMC", family.xref);
      writePedigree(out, link.type);
    }
    if (family.parents.includes(personId)) out.add(1, "FAMS", family.xref);
  }
}

function writePerson(
  out: GedcomWriter,
  person: Person,
  xref: string,
  xrefs: Map<number, string>,
  families: Family[],
): void {
  out.add(0, xref, "INDI");
  out.add(1, "NAME", gedcomName(person.first_name, person.last_name));
  out.add(2, "GIVN", person.first_name);
  out.addIf(2, "SURN", person.last_name);
  if (person.gender) {
    out.add(
      1,
      "SEX",
      { male: "M", female: "F", other: out.seven ? "X" : "U" }[person.gender],
    );
  }

  if (person.gender === "other" && !out.seven) out.add(1, "_SEX", "X");
  const facts = listFactsForPerson(person.id);
  const birth = facts.find((f) => f.type === "birth");
  const death = facts.find((f) => f.type === "death");
  writeVital(out, "BIRT", person.birth_date, birth);
  writeVital(out, "DEAT", person.death_date, death);
  for (const fact of facts) {
    if (fact !== birth && fact !== death) writeFact(out, fact);
  }

  out.addIf(1, "NOTE", person.bio);
  for (const row of getDb()
    .query<{ note_id: number }, [number]>(
      "SELECT note_id FROM note_people WHERE person_id=?",
    )
    .all(person.id))
    out.citation(1, row.note_id);
  writeSiblings(out, person, xrefs);
  writeFamilyLinks(out, person.id, families);
}
function writeSiblings(
  out: GedcomWriter,
  person: Person,
  xrefs: Map<number, string>,
) {
  for (const { sibling } of getDb()
    .query<{ sibling: number }, [number]>(
      "SELECT person_b_id AS sibling FROM siblings WHERE person_a_id=?",
    )
    .all(person.id)) {
    out.add(1, "ASSO", xrefs.get(sibling));
    out.add(2, out.seven ? "ROLE" : "RELA", out.seven ? "OTHER" : "Sibling");
    if (out.seven) out.add(3, "PHRASE", "Sibling");
    for (const row of getDb()
      .query<{ note_id: number; explanation: string | null }, [number, number]>(
        "SELECT note_id,explanation FROM relationship_notes WHERE sibling_a_id=? AND sibling_b_id=?",
      )
      .all(person.id, sibling)) {
      out.citation(2, row.note_id);
      out.addIf(3, "_WHY", row.explanation);
    }
  }
}

function writePartnership(out: GedcomWriter, partnership: Partnership): void {
  if (partnership.type === "partner") {
    out.add(1, "EVEN");
    out.add(2, "TYPE", PARTNERSHIP_EVENT);
  } else {
    out.add(1, "MARR", partnership.start_date ? null : "Y");
  }
  out.addDate(2, partnership.start_date);
  if (partnership.type === "divorced") {
    out.add(1, "DIV", !partnership.end_date && out.seven ? "Y" : null);
    if (!partnership.end_date && !out.seven)
      out.add(2, "NOTE", "Divorce reported, date unknown");
    out.addDate(2, partnership.end_date);
  } else if (partnership.end_date) {
    out.add(1, "EVEN");
    out.add(2, "TYPE", PARTNERSHIP_END_EVENT);
    out.addDate(2, partnership.end_date);
  }
}

interface FamilyEvidenceRow {
  note_id: number;
  parent_id: number | null;
  child_id: number | null;
  partnership_id: number | null;
  explanation: string | null;
}

function writeFamily(
  out: GedcomWriter,
  family: Family,
  people: Map<number, Person>,
  xrefs: Map<number, string>,
  familyEvidence: FamilyEvidenceRow[],
): void {
  out.add(0, family.xref, "FAM");
  const [first, second] = family.parents;
  const firstIsWife =
    people.get(first)?.gender === "female" ||
    (second !== undefined && people.get(second)?.gender === "male");
  out.add(1, firstIsWife ? "WIFE" : "HUSB", xrefs.get(first));
  if (second !== undefined) {
    out.add(1, firstIsWife ? "HUSB" : "WIFE", xrefs.get(second));
  }
  for (const child of family.children) out.add(1, "CHIL", xrefs.get(child.id));

  if (family.partnership) writePartnership(out, family.partnership);
  writeFamilyEvidence(out, family, xrefs, familyEvidence);
}
function writeFamilyEvidence(
  out: GedcomWriter,
  family: Family,
  xrefs: Map<number, string>,
  familyEvidence: FamilyEvidenceRow[],
) {
  for (const row of familyEvidence) {
    if (
      row.partnership_id
        ? row.partnership_id !== family.partnership?.id
        : !row.parent_id ||
          !family.parents.includes(row.parent_id) ||
          !family.children.some((child) => child.id === row.child_id)
    )
      continue;
    out.citation(1, row.note_id);
    if (row.parent_id && row.child_id) {
      out.add(2, "_PARENT", xrefs.get(row.parent_id));
      out.add(2, "_CHILD", xrefs.get(row.child_id));
    }
    out.addIf(2, "_WHY", row.explanation);
  }
}

export function exportGedcom(version: "5.5.1" | "7.0" = "5.5.1"): string {
  const people = listPeople();
  const peopleById = new Map<number, Person>(people.map((p) => [p.id, p]));
  const xrefs = assignXrefs(people);
  const families = buildFamilies();

  const out = new GedcomWriter(version === "7.0");
  out.add(0, "HEAD");
  if (!out.seven) {
    out.add(1, "SOUR", "KIN");
    out.add(1, "SUBM", "@SUBMIT@");
  }
  out.add(1, "GEDC");
  out.add(2, "VERS", version);
  if (!out.seven) {
    out.add(2, "FORM", "LINEAGE-LINKED");
    out.add(1, "CHAR", "UTF-8");
    out.add(0, "@SUBMIT@", "SUBM");
    out.add(1, "NAME", "Kin");
  } else {
    out.add(1, "SOUR", "KIN");
    out.add(1, "SCHMA");
    for (const tag of [
      "_WORK",
      "_AUTHOR",
      "_PUBLICATION",
      "_LOC",
      "_URL",
      "_ID",
      "_ACCESS",
      "_KIND",
      "_TITLE",
      "_SOURCE",
      "_VALUE",
      "_CONF",
      "_PARENT",
      "_CHILD",
      "_WHY",
    ])
      out.add(2, "TAG", `${tag} https://kin.invalid/gedcom/${tag}`);
  }
  out.writeDocuments();
  for (const person of people) {
    writePerson(out, person, xrefs.get(person.id) ?? "", xrefs, families);
  }
  const familyEvidence = getDb()
    .query<FamilyEvidenceRow, []>(
      "SELECT note_id, parent_id, child_id, partnership_id, explanation FROM relationship_notes WHERE sibling_a_id IS NULL",
    )
    .all();
  for (const family of families)
    writeFamily(out, family, peopleById, xrefs, familyEvidence);
  out.add(0, "TRLR");
  return out.toString();
}

function writePedigree(out: GedcomWriter, type: ParentChildType) {
  if (type === "step") out.add(2, "NOTE", "Stepchild");
  else if (type !== "unspecified") {
    const pedigree = type === "biological" ? "birth" : "adopted";
    out.add(2, "PEDI", out.seven ? pedigree.toUpperCase() : pedigree);
  }
}
