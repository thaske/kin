import { createHash } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { getDb } from "../db/database";
import {
  type ParsedGedcomDate,
  parseDateInput,
  parseGedcomDate,
} from "../shared/dates";
import type {
  FactConfidence,
  GedcomImportMode,
  GedcomImportResult,
  GedcomImportSummary,
  NoteCategory,
  ParentChildType,
  PartnershipType,
} from "../shared/types";
import { cite } from "./evidence";
import { addFact, linkFactToNote } from "./facts";
import { addNote, linkNoteToPerson } from "./notes";
import { createPerson, getPersonByExternalId } from "./people";
import {
  addParentChild,
  addPartnership,
  addSibling,
  isAncestorOf,
  linkNoteToRelationship,
} from "./relationships";
import { saveResearchBrief } from "./research";

export interface GedcomImportOptions {
  mode?: GedcomImportMode;
  dryRun?: boolean;
}

interface GedNode {
  level: number;
  xref: string | null;
  tag: string;
  value: string;
  children: GedNode[];
}

interface SourceInfo {
  title: string;
  author: string | null;
}

/** EVEN types Kin writes on export for details GEDCOM has no tag for. */
export const PARTNERSHIP_EVENT = "Partnership";
export const PARTNERSHIP_END_EVENT = "Partnership ended";

export const EVENT_TAG_MAP: Record<string, string> = {
  RESI: "residence",
  BURI: "burial",
  _MILT: "military",
  OCCU: "occupation",
  IMMI: "immigration",
  BAPM: "baptism",
  MARR: "marriage",
};

function isZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function findZipEocd(bytes: Uint8Array, view: DataView): number {
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) return i;
  }
  throw new Error("Invalid ZIP archive: missing central directory.");
}

function inflateZipEntry(
  bytes: Uint8Array,
  view: DataView,
  localHeaderOffset: number,
  compressedSize: number,
  method: number,
): Uint8Array {
  if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
    throw new Error("Invalid ZIP archive: corrupted local header.");
  }
  const localNameLen = view.getUint16(localHeaderOffset + 26, true);
  const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
  const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
  const compressed = bytes.subarray(dataStart, dataStart + compressedSize);

  if (method === 0) return compressed;
  if (method === 8) return inflateRawSync(compressed);
  throw new Error(`Unsupported ZIP compression method (${method}).`);
}

/**
 * Extracts GEDCOM UTF-8 text from either a raw `.ged` buffer or a `.zip` archive
 * containing a `.ged` entry. Uses built-in zlib without shelling out.
 */
export function extractGedcomFromBuffer(
  bytes: Uint8Array,
  fileName?: string,
): string {
  const decoder = new TextDecoder("utf-8", { fatal: true });
  if (!isZipSignature(bytes)) {
    if (fileName?.toLowerCase().endsWith(".zip")) {
      throw new Error("Invalid ZIP archive.");
    }
    return decoder.decode(bytes).replace(/^\uFEFF/, "");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findZipEocd(bytes, view);
  const cdCount = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < cdCount; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const entryName = decoder.decode(
      bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen),
    );
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (
      entryName.toLowerCase().endsWith(".ged") &&
      !entryName.startsWith("__MACOSX/")
    ) {
      const uncompressed = inflateZipEntry(
        bytes,
        view,
        localHeaderOffset,
        compressedSize,
        method,
      );
      return decoder.decode(uncompressed).replace(/^\uFEFF/, "");
    }
  }

  throw new Error("ZIP archive does not contain a .ged file.");
}

function parseLine(line: string, seen: Set<string>, seven: boolean) {
  const match = line.match(/^(\d+)\s+(?:(@[^@]+@)\s+)?(\S+)(?: (.*))?$/);
  if (!match) {
    throw new Error(`Invalid GEDCOM line: ${line.slice(0, 80)}`);
  }
  const level = Number(match[1]);
  if (match[2] && seen.has(match[2]))
    throw new Error(`Duplicate GEDCOM identifier ${match[2]}`);
  if (match[2]) seen.add(match[2]);

  const node: GedNode = {
    level,
    xref: match[2] ?? null,
    tag: match[3],
    value: (match[4] ?? "").replace(seven ? /^@@/ : /@@/g, "@"),
    children: [],
  };
  return node;
}
function parseGedcomTree(text: string): GedNode[] {
  const roots: GedNode[] = [];
  const seen = new Set<string>();
  const seven = /^2 VERS 7(?:\.|$)/m.test(text);
  const stack: GedNode[] = [];

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\r$/, "");
    if (!line.trim()) continue;
    const node = parseLine(line, seen, seven);
    const { level } = node;
    if (level > stack.length) throw new Error("Skipped GEDCOM level.");
    while (stack.length > 0 && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }
  return roots;
}

function getText(node: GedNode | undefined): string {
  if (!node) return "";
  let out = node.value;
  for (const child of node.children) {
    if (child.tag === "CONT") out += `\n${child.value}`;
    else if (child.tag === "CONC") out += child.value;
  }
  return out.trim();
}

function firstChild(
  node: GedNode | undefined,
  tag: string,
): GedNode | undefined {
  return node?.children.find((c) => c.tag === tag);
}

function allChildren(node: GedNode, tag: string): GedNode[] {
  return node.children.filter((c) => c.tag === tag);
}

function parseNameNode(node: GedNode): {
  first_name: string;
  last_name: string | null;
  full: string;
} {
  let first = firstChild(node, "GIVN")?.value.trim() ?? "";
  let last = firstChild(node, "SURN")?.value.trim() ?? "";

  if (!first && !last) {
    const val = node.value.trim();
    const slashMatch = val.match(/^([^/]*)\/([^/]*)\/(.*)$/);
    if (slashMatch) {
      first = [slashMatch[1].trim(), slashMatch[3].trim()]
        .filter(Boolean)
        .join(" ");
      last = slashMatch[2].trim();
    } else {
      first = val;
    }
  }

  if (!first) first = "Unknown";
  const full = [first, last].filter(Boolean).join(" ");
  return { first_name: first, last_name: last || null, full };
}

/** Keeps "about 1890" as approximate; other qualifiers live on in the vital fact. */
function personDate(parsed: ParsedGedcomDate): string | null {
  const value = parsed.raw.replace(/^(BEF|AFT)\. /i, "$1 ");
  return parseDateInput(value) ?? (parsed.isRangeOrApprox ? null : parsed.iso);
}

/** Date of a Kin-exported family event, or undefined when it is absent. */
function familyEventDate(
  fam: GedNode,
  type: string,
): string | null | undefined {
  const event = allChildren(fam, "EVEN").find(
    (e) => getText(firstChild(e, "TYPE")) === type,
  );
  if (!event) return undefined;
  return personDate(parseGedcomDate(firstChild(event, "DATE")?.value));
}

function clearDatabaseTables(): void {
  getDb().exec(`
    DELETE FROM fact_notes;
    DELETE FROM note_people;
    DELETE FROM research_brief_people;
    DELETE FROM facts;
    DELETE FROM notes;
    DELETE FROM research_briefs;
    DELETE FROM partnerships;
    DELETE FROM parent_child;
    DELETE FROM people;
    DELETE FROM sources;
    DELETE FROM imports;
  `);
}

class GedcomImporter {
  digest = "";
  fromKin = false;
  readonly mode: GedcomImportMode;
  readonly dryRun: boolean;
  readonly records = new Map<string, number>();
  readonly sourceNodes = new Map<string, GedNode>();
  readonly sources = new Map<string, SourceInfo>();
  readonly noteCache = new Map<string, number>();
  readonly factCache = new Map<string, number>();
  readonly indiToId = new Map<string, number>();
  /** Explicit links from FAMC/PEDI, keyed by "child xref|family xref". */
  readonly pedigrees = new Map<string, ParentChildType>();
  readonly warnings: string[] = [];
  readonly summary: GedcomImportSummary;
  private nextVirtualId = -1;

  constructor(
    roots: GedNode[],
    mode: GedcomImportMode,
    dryRun: boolean,
    unbundledMedia: number,
  ) {
    this.fromKin =
      firstChild(
        roots.find((n) => n.tag === "HEAD"),
        "SOUR",
      )?.value === "KIN";
    this.mode = mode;
    this.dryRun = dryRun;
    this.summary = {
      people_created: 0,
      people_updated: 0,
      partnerships: 0,
      parent_child: 0,
      facts_created: 0,
      notes_created: 0,
      unbundled_media: unbundledMedia,
    };

    if (unbundledMedia > 0) {
      this.warnings.push(
        `${unbundledMedia} media reference${unbundledMedia === 1 ? "" : "s"} (OBJE) skipped because GEDCOM exports do not include image files.`,
      );
    }

    for (const node of roots) {
      if (node.tag === "SOUR" && node.xref) {
        this.sourceNodes.set(node.xref, node);
        this.sources.set(node.xref, {
          title: getText(firstChild(node, "TITL")) || node.xref,
          author: getText(firstChild(node, "AUTH")) || null,
        });
      }
    }
  }

  seedMergeCaches(): void {
    const db = getDb();
    const existingNotes = db
      .query<
        {
          id: number;
          title: string | null;
          body: string;
          source: string | null;
          category: string | null;
        },
        []
      >(`SELECT id, title, body, source,category FROM notes`)
      .all();
    for (const n of existingNotes) {
      this.noteCache.set(
        JSON.stringify([n.title, n.body, n.source, n.category]),
        n.id,
      );
    }

    const existingFacts = db
      .query<
        {
          id: number;
          person_id: number;
          type: string;
          value: string;
          date: string | null;
          place: string | null;
        },
        []
      >(`SELECT id, person_id, type, value, date, place FROM facts`)
      .all();
    for (const f of existingFacts) {
      this.factCache.set(
        `${f.person_id}|${f.type}|${f.value}|${f.date ?? ""}|${f.place ?? ""}`,
        f.id,
      );
    }
  }

  parseDate(raw: string | undefined, context: string): ParsedGedcomDate {
    const parsed = parseGedcomDate(raw);
    if (parsed.raw && !parsed.iso) {
      this.warnings.push(`Unparsed date "${parsed.raw}" (${context}).`);
    }
    return parsed;
  }

  ensureNote(input: {
    title: string | null;
    body: string;
    source: string | null;
    category: NoteCategory | null;
    personIds: number[];
  }): number {
    const key = JSON.stringify([
      input.title,
      input.body,
      input.source,
      input.category,
    ]);
    const existingId = this.noteCache.get(key);
    if (existingId !== undefined) {
      this.linkExistingNote(existingId, input.personIds);
      return existingId;
    }

    this.summary.notes_created++;
    if (this.dryRun) {
      const vid = this.nextVirtualId--;
      this.noteCache.set(key, vid);
      return vid;
    }

    const note = addNote({
      title: input.title,
      body: input.body,
      source: input.source,
      category: input.category,
      person_ids: input.personIds.filter((id) => id > 0),
    });
    this.noteCache.set(key, note.id);
    return note.id;
  }

  private linkExistingNote(noteId: number, personIds: number[]): void {
    if (this.dryRun || noteId <= 0) return;
    for (const pid of personIds) {
      if (pid > 0) linkNoteToPerson(noteId, pid);
    }
  }

  ensureFact(input: {
    personId: number;
    type: string;
    value: string;
    date?: string | null;
    place?: string | null;
    confidence: FactConfidence;
    noteIds?: number[];
  }): void {
    const key = `${input.personId}|${input.type}|${input.value}|${input.date ?? ""}|${input.place ?? ""}`;
    const existingId = this.factCache.get(key);
    if (existingId !== undefined) {
      this.linkExistingFact(existingId, input.noteIds);
      return;
    }

    this.summary.facts_created++;
    if (this.dryRun) {
      this.factCache.set(key, this.nextVirtualId--);
      return;
    }

    const fact = addFact({
      person_id: input.personId,
      type: input.type,
      value: input.value,
      date: input.date ?? null,
      place: input.place ?? null,
      confidence: input.confidence,
      created_by: "user",
      note_ids: input.noteIds?.filter((id) => id > 0),
    });
    this.factCache.set(key, fact.id);
  }

  private linkExistingFact(factId: number, noteIds?: number[]): void {
    if (this.dryRun || factId <= 0 || !noteIds?.length) return;
    for (const nid of noteIds) {
      if (nid > 0) linkFactToNote(factId, nid);
    }
  }

  loadDocuments(roots: GedNode[]) {
    for (const node of roots) {
      if (!node.xref) continue;
      const memory = node.tag === "NOTE" || node.tag === "SNOTE";
      if (memory || node.tag === "SOUR")
        this.loadDocument(node, node.xref, memory);
    }
  }
  private loadDocument(node: GedNode, xref: string, memory: boolean) {
    const work = getText(firstChild(node, "TITL"));
    const field = (tag: string) => getText(firstChild(node, tag)) || null;
    if (!memory && !this.fromKin && !field("_TITLE") && !field("_SOURCE"))
      return;
    const body = memory ? getText(node) : field("TEXT");
    if (!body) return;
    const id = this.ensureNote({
      title: field("_TITLE") ?? (work || null),
      body,
      source: field("_SOURCE"),
      category: memory ? "memory" : "source",
      personIds: [],
    });
    this.records.set(xref, id);
    if (this.dryRun || (memory && !this.fromKin)) return;
    const citationTitle = memory ? field("_WORK") : work;
    if (citationTitle === null) return;
    cite(id, {
      title: citationTitle,
      author: field(memory ? "_AUTHOR" : "AUTH"),
      publication: field(memory ? "_PUBLICATION" : "PUBL"),
      url: field("_URL"),
      locator: field("_LOC"),
      identifier: field("_ID"),
      kind: field("_KIND"),
      accessed: field("_ACCESS"),
    });
  }

  ensureCitationNote(sourNode: GedNode, personId: number): number | null {
    const ref = sourNode.value.trim();
    const known = this.records.get(ref);
    if (known !== undefined) {
      if (personId) this.linkExistingNote(known, [personId]);
      return known;
    }
    return this.createCitation(sourNode, personId, ref);
  }
  private createCitation(sourNode: GedNode, personId: number, ref: string) {
    const src = this.sources.get(ref);
    if (!src && (!ref || ref.startsWith("@"))) {
      this.warnings.push(`Unresolved source ${ref}`);
      return null;
    }
    const title = src?.title ?? getText(sourNode);
    const page = getText(firstChild(sourNode, "PAGE"));
    const data = firstChild(sourNode, "DATA");
    const url =
      getText(firstChild(data, "WWW")) || getText(firstChild(sourNode, "WWW"));
    const identifier = getText(firstChild(sourNode, "_APID"));
    const publication = getText(firstChild(this.sourceNodes.get(ref), "PUBL"));
    const body =
      [
        page,
        ...(data ? allChildren(data, "TEXT").map(getText) : []),
        ...allChildren(sourNode, "NOTE").map(getText),
        url && !page.includes(url) ? url : null,
        identifier ? `Ancestry APID: ${identifier}` : null,
      ]
        .filter(Boolean)
        .join("\n") || title;
    const id = this.ensureNote({
      title,
      body,
      source: src?.author ? [src.author, title].join(" — ") : title,
      category: "source",
      personIds: personId ? [personId] : [],
    });
    if (!this.dryRun)
      cite(id, {
        title,
        author: src?.author,
        publication,
        locator: page,
        url,
        identifier,
      });
    return id;
  }

  collectCitationNoteIds(parentNode: GedNode, personId: number): number[] {
    const ids = new Set<number>();
    for (const child of parentNode.children) {
      if (child.tag !== "SOUR" && !this.records.has(child.value)) continue;
      if (!["SOUR", "NOTE", "SNOTE", "_MEMORY"].includes(child.tag)) continue;
      const id = this.ensureCitationNote(
        child,
        this.records.has(child.value) ? 0 : personId,
      );
      if (id !== null) ids.add(id);
    }
    return [...ids];
  }

  importLinks(node: GedNode) {
    const person_id = this.indiToId.get(node.xref ?? "");
    if (!person_id) return;
    for (const link of allChildren(node, "ASSO")) {
      const relative_id = this.indiToId.get(link.value);
      if (
        !relative_id ||
        (
          getText(firstChild(link, "RELA")) ||
          getText(firstChild(firstChild(link, "ROLE"), "PHRASE"))
        ).toLowerCase() !== "sibling"
      )
        continue;
      if (!this.dryRun) addSibling(person_id, relative_id);
      this.linkSiblingSources(link, person_id, relative_id);
    }
  }

  private linkSiblingSources(
    link: GedNode,
    person_id: number,
    relative_id: number,
  ) {
    for (const source of link.children) {
      if (source.tag !== "SOUR" && !this.records.has(source.value)) continue;
      const note_id = this.ensureCitationNote(source, 0);
      if (note_id && !this.dryRun)
        linkNoteToRelationship({
          person_id,
          relative_id,
          note_id,
          relation: "sibling",
          explanation: getText(firstChild(source, "_WHY")) || null,
        });
    }
  }

  private upsertIndividual(
    xref: string,
    name: { first_name: string; last_name: string | null },
    birthIso: string | null,
    deathIso: string | null,
    gender: string | null,
  ): number {
    const existing = this.mode === "merge" ? getPersonByExternalId(xref) : null;
    if (existing) {
      const trusted = getDb()
        .query(
          "SELECT 1 FROM external_ids WHERE digest=? AND xref=? AND person_id=?",
        )
        .get(this.digest, xref, existing.id);
      if (!trusted)
        throw new Error(
          "GEDCOM identifier " +
            xref +
            " already belongs to another import. Reconcile the two files before merging.",
        );
      this.summary.people_updated++;
      return existing.id;
    }

    this.summary.people_created++;
    if (this.dryRun) return this.nextVirtualId--;

    return createPerson({
      first_name: name.first_name,
      last_name: name.last_name,
      birth_date: birthIso,
      death_date: deathIso,
      gender,
      external_id: xref,
      created_by: "user",
    }).id;
  }

  private importVitalFact(
    node: GedNode | undefined,
    type: "birth" | "death",
    parsedDate: ParsedGedcomDate,
    personId: number,
  ): void {
    if (!node) return;
    const place = getText(firstChild(node, "PLAC")) || null;
    const noteText = getText(firstChild(node, "NOTE")) || null;
    const noteIds = this.collectCitationNoteIds(node, personId);
    if (
      !place &&
      !noteText &&
      (!parsedDate.isRangeOrApprox || !!personDate(parsedDate)) &&
      !noteIds.length &&
      !firstChild(node, "_VALUE")
    ) {
      return;
    }
    const valueParts = [
      parsedDate.isRangeOrApprox ? parsedDate.raw : null,
      place,
      noteText,
    ].filter(Boolean);
    this.ensureFact({
      personId,
      type,
      value:
        getText(firstChild(node, "_VALUE")) ||
        valueParts.join(" — ") ||
        (type === "birth" ? "Birth" : "Death"),
      date: personDate(parsedDate),
      place,
      confidence: "unverified",
      noteIds,
    });
  }

  private importStandardEvent(
    child: GedNode,
    factType: string,
    personId: number,
    personName: string,
  ): void {
    const parsedDate = this.parseDate(
      firstChild(child, "DATE")?.value,
      `${personName} ${factType}`,
    );
    const place = getText(firstChild(child, "PLAC")) || null;
    const noteText = getText(firstChild(child, "NOTE")) || null;
    const rawVal = getText(child) || null;
    const noteIds = this.collectCitationNoteIds(child, personId);

    const valueParts = [
      rawVal,
      noteText,
      !rawVal && !noteText ? place : null,
      parsedDate.isRangeOrApprox && parsedDate.raw
        ? `(${parsedDate.raw})`
        : null,
    ].filter(Boolean);

    this.ensureFact({
      personId,
      type: factType,
      value:
        getText(firstChild(child, "_VALUE")) ||
        valueParts.join(" — ") ||
        factType,
      date: personDate(parsedDate),
      place,
      confidence: "unverified",
      noteIds,
    });
  }

  private importCustomFact(
    child: GedNode,
    personId: number,
    personName: string,
  ): void {
    const subType = (
      getText(firstChild(child, "TYPE")) || "fact"
    ).toLowerCase();
    const noteText = getText(firstChild(child, "NOTE")) || getText(child);
    if (!noteText) return;
    const parsedDate = this.parseDate(
      firstChild(child, "DATE")?.value,
      `${personName} ${subType}`,
    );
    this.ensureFact({
      personId,
      type: subType,
      value: getText(firstChild(child, "_VALUE")) || noteText,
      date: personDate(parsedDate),
      place: getText(firstChild(child, "PLAC")) || null,
      confidence: "unverified",
      noteIds: this.collectCitationNoteIds(child, personId),
    });
  }

  private importEvenTag(
    child: GedNode,
    personId: number,
    personName: string,
  ): void {
    const evType = getText(firstChild(child, "TYPE")) || "event";
    const noteText = getText(firstChild(child, "NOTE")) || null;
    const parsedDate = this.parseDate(
      firstChild(child, "DATE")?.value,
      `${personName} ${evType}`,
    );
    const place = getText(firstChild(child, "PLAC")) || null;

    if (/^(Research lead|Possible )/i.test(evType)) {
      const bodyParts = [
        parsedDate.raw ? `Date: ${parsedDate.raw}` : null,
        place ? `Place: ${place}` : null,
        noteText || evType,
      ].filter(Boolean);
      if (!this.dryRun) {
        saveResearchBrief({
          title: evType,
          body: bodyParts.join("\n"),
          person_ids: [personId].filter((id) => id > 0),
        });
      }
      return;
    }

    const factType = evType.toLowerCase().replace(/\s+/g, "_");
    const valueParts = [
      getText(child) || null,
      noteText,
      place,
      parsedDate.isRangeOrApprox ? `(${parsedDate.raw})` : null,
    ].filter(Boolean);
    this.ensureFact({
      personId,
      type: factType,
      value: valueParts.join(" — ") || evType,
      date: personDate(parsedDate),
      place,
      confidence: "unverified",
      noteIds: this.collectCitationNoteIds(child, personId),
    });
  }

  private importNoteTag(
    child: GedNode,
    personId: number,
    personName: string,
  ): void {
    const ref = child.value.trim();
    if (this.records.has(ref)) {
      this.linkExistingNote(this.records.get(ref) ?? 0, [personId]);
      return;
    }
    if (ref === "@VOID@") return;
    if ((child.tag === "SNOTE" || !this.fromKin) && /^@[^@\s]+@$/.test(ref)) {
      this.warnings.push(`Note ${ref} is missing from the file.`);
      return;
    }
    const body = getText(child);
    if (!body) return;
    if (this.fromKin) {
      if (!this.dryRun)
        getDb()
          .query("UPDATE people SET bio=? WHERE id=? AND bio IS NULL")
          .run(body, personId);
      return;
    }
    if (!this.dryRun) {
      saveResearchBrief({
        title: `Research notes — ${personName}`,
        body,
        person_ids: [personId].filter((id) => id > 0),
      });
    }
  }

  private importWebLinkTag(child: GedNode, personId: number): void {
    const urlOrNote = getText(firstChild(child, "NOTE")) || child.value.trim();
    if (!urlOrNote) return;
    this.ensureNote({
      title: getText(firstChild(child, "TITL")) || "Web link",
      body: urlOrNote,
      source: "Ancestry GEDCOM web link",
      category: "source",
      personIds: [personId],
    });
  }

  private importIndiChild(
    child: GedNode,
    personId: number,
    personName: string,
  ): void {
    if (child.tag in EVENT_TAG_MAP) {
      this.importStandardEvent(
        child,
        EVENT_TAG_MAP[child.tag],
        personId,
        personName,
      );
      return;
    }
    switch (child.tag) {
      case "FACT":
        this.importCustomFact(child, personId, personName);
        break;
      case "EVEN":
        this.importEvenTag(child, personId, personName);
        break;
      case "_MEMORY":
      case "SNOTE":
      case "NOTE":
        this.importNoteTag(child, personId, personName);
        break;
      case "_WLNK":
        this.importWebLinkTag(child, personId);
        break;
      case "SOUR":
        this.ensureCitationNote(child, personId);
        break;
    }
  }

  /** Notes explicit pedigree types, applied when the family is imported. */
  private rememberPedigrees(indi: GedNode): void {
    for (const famc of allChildren(indi, "FAMC")) {
      const pedigree =
        getText(firstChild(famc, "PEDI")).toLowerCase() ||
        (getText(firstChild(famc, "NOTE")) === "Stepchild" ? "step" : "");
      if (
        pedigree === "birth" ||
        pedigree === "adopted" ||
        pedigree === "step"
      ) {
        this.pedigrees.set(
          `${indi.xref}|${famc.value.trim()}`,
          pedigree === "birth"
            ? "biological"
            : pedigree === "adopted"
              ? "adoptive"
              : "step",
        );
      }
    }
  }

  importIndividual(indi: GedNode): void {
    if (!indi.xref) return;
    const nameNodes = allChildren(indi, "NAME");
    const primaryName =
      nameNodes.length > 0
        ? parseNameNode(nameNodes[0])
        : { first_name: "Unknown", last_name: null, full: "Unknown" };

    const birt = firstChild(indi, "BIRT");
    const deat = firstChild(indi, "DEAT");
    const birtDate = this.parseDate(
      firstChild(birt, "DATE")?.value,
      `${primaryName.full} birth`,
    );
    const deatDate = this.parseDate(
      firstChild(deat, "DATE")?.value,
      `${primaryName.full} death`,
    );

    const gender = individualGender(indi);
    const personId = this.upsertIndividual(
      indi.xref,
      primaryName,
      personDate(birtDate),
      personDate(deatDate),
      gender,
    );
    this.indiToId.set(indi.xref, personId);
    if (!this.dryRun)
      getDb()
        .query(
          "INSERT OR IGNORE INTO external_ids(person_id,digest,xref) VALUES(?,?,?)",
        )
        .run(personId, this.digest, indi.xref);
    if (nameNodes[0]) this.collectCitationNoteIds(nameNodes[0], personId);
    this.rememberPedigrees(indi);

    this.importAliases(personId, nameNodes, primaryName.full);
    this.importVitalFact(birt, "birth", birtDate, personId);
    this.importVitalFact(deat, "death", deatDate, personId);

    for (const child of indi.children) {
      if (
        (child.tag === "BIRT" && child !== birt) ||
        (child.tag === "DEAT" && child !== deat)
      )
        this.importVitalFact(
          child,
          child.tag === "BIRT" ? "birth" : "death",
          this.parseDate(firstChild(child, "DATE")?.value, primaryName.full),
          personId,
        );
      else this.importIndiChild(child, personId, primaryName.full);
    }
  }

  private importAliases(personId: number, nameNodes: GedNode[], full: string) {
    const seenNames = new Set<string>([full.toLowerCase()]);
    for (const altNode of nameNodes.slice(1)) {
      const alt = parseNameNode(altNode);
      const key = alt.full.toLowerCase();
      if (seenNames.has(key)) continue;
      seenNames.add(key);
      this.ensureFact({
        personId,
        type: "aka",
        value: getText(firstChild(altNode, "_VALUE")) || alt.full,
        confidence: "unverified",
        noteIds: this.collectCitationNoteIds(altNode, personId),
      });
    }
  }
  private importFamilyMarriage(
    marr: GedNode | undefined,
    husbId: number,
    wifeId: number,
    marrDate: ParsedGedcomDate,
  ): void {
    if (!marr) return;
    const marrPlace = getText(firstChild(marr, "PLAC")) || null;
    const marrNote = getText(firstChild(marr, "NOTE")) || null;
    if (!marrPlace && !marrNote) return;

    const noteIds: number[] = [];
    if (marrNote) {
      noteIds.push(
        this.ensureNote({
          title: "Marriage record",
          body: marrNote,
          source: "Ancestry GEDCOM",
          category: "source",
          personIds: [husbId, wifeId],
        }),
      );
    }
    const value =
      [marrPlace, marrNote].filter(Boolean).join(" — ") || "Marriage";
    for (const personId of [husbId, wifeId]) {
      this.ensureFact({
        personId,
        type: "marriage",
        value,
        date: personDate(marrDate),
        place: marrPlace,
        confidence: "unverified",
        noteIds,
      });
    }
  }

  private linkFamilyChildren(fam: GedNode, parentIds: number[]): void {
    for (const chil of allChildren(fam, "CHIL")) {
      const childXref = chil.value.trim();
      const chilId = this.indiToId.get(childXref);
      if (chilId === undefined) continue;
      const type =
        this.pedigrees.get(`${childXref}|${fam.xref}`) ?? "unspecified";
      for (const parentId of parentIds) {
        if (parentId === chilId || isAncestorOf(chilId, parentId)) {
          this.warnings.push(
            `Skipped a parent link in family ${fam.xref ?? ""}: ${childXref} would become their own ancestor.`,
          );
          continue;
        }
        this.summary.parent_child++;
        if (!this.dryRun) {
          addParentChild(parentId, chilId, type, "user");
        }
      }
    }
  }

  private importPartnership(
    fam: GedNode,
    husbId: number,
    wifeId: number,
    marrDate: ParsedGedcomDate,
  ): void {
    const div = firstChild(fam, "DIV");
    // Some programs write "N" to say there was no divorce.
    const divorced = div !== undefined && div.value.trim() !== "N";
    const divDate = this.parseDate(
      divorced ? firstChild(div, "DATE")?.value : undefined,
      `Family ${fam.xref ?? ""} divorce`,
    );
    this.summary.partnerships++;
    if (this.dryRun) return;

    const partneredOn = familyEventDate(fam, PARTNERSHIP_EVENT);
    let type: PartnershipType =
      firstChild(fam, "MARR") && firstChild(fam, "MARR")?.value !== "N"
        ? "married"
        : "partner";
    if (divorced) type = "divorced";
    else if (!firstChild(fam, "MARR") && partneredOn !== undefined)
      type = "partner";
    addPartnership(
      husbId,
      wifeId,
      type,
      partneredOn ?? personDate(marrDate),
      personDate(divDate) ??
        familyEventDate(fam, PARTNERSHIP_END_EVENT) ??
        null,
    );
  }

  importFamily(fam: GedNode): void {
    const husbXref = firstChild(fam, "HUSB")?.value.trim();
    const wifeXref = firstChild(fam, "WIFE")?.value.trim();
    const husbId = husbXref ? this.indiToId.get(husbXref) : undefined;
    const wifeId = wifeXref ? this.indiToId.get(wifeXref) : undefined;

    if (husbId !== undefined && wifeId !== undefined) {
      const marr = firstChild(fam, "MARR");
      const marrDate = this.parseDate(
        firstChild(marr, "DATE")?.value,
        `Family ${fam.xref ?? ""} marriage`,
      );
      this.importPartnership(fam, husbId, wifeId, marrDate);
      this.importFamilyMarriage(marr, husbId, wifeId, marrDate);
    }

    const parentIds = [husbId, wifeId].filter(
      (id): id is number => id !== undefined,
    );
    this.linkFamilyChildren(fam, parentIds);
    this.importFamilyEvidence(fam, parentIds, husbId, wifeId);
    this.importFamilyInlineNotes(fam, parentIds);
  }
  private importFamilyInlineNotes(fam: GedNode, parentIds: number[]) {
    for (const child of fam.children) {
      if (child.tag !== "NOTE" && child.tag !== "SNOTE") continue;
      const ref = child.value.trim();
      if (this.records.has(ref) || ref === "@VOID@") continue;
      if (/^@[^@\s]+@$/.test(ref)) {
        this.warnings.push(`Note ${ref} is missing from the file.`);
        continue;
      }
      const body = getText(child);
      if (body)
        this.ensureNote({
          title: null,
          body,
          source: null,
          category: null,
          personIds: parentIds,
        });
    }
  }
  private importFamilyEvidence(
    fam: GedNode,
    parentIds: number[],
    husbId?: number,
    wifeId?: number,
  ) {
    for (const group of [
      fam,
      firstChild(fam, "MARR"),
      firstChild(fam, "DIV"),
    ]) {
      if (!group) continue;
      for (const source of group.children.filter(
        (c) =>
          c.tag === "SOUR" ||
          (["NOTE", "SNOTE"].includes(c.tag) && this.records.has(c.value)),
      )) {
        this.importRelationshipSource(source, fam, parentIds, husbId, wifeId);
      }
    }
  }
  private importRelationshipSource(
    source: GedNode,
    fam: GedNode,
    parentIds: number[],
    husbId?: number,
    wifeId?: number,
  ) {
    const parent = this.indiToId.get(
      firstChild(source, "_PARENT")?.value ?? "",
    );
    const child = this.indiToId.get(firstChild(source, "_CHILD")?.value ?? "");
    const note_id = this.ensureCitationNote(source, 0);
    if (!note_id || this.dryRun) return;
    const explanation = getText(firstChild(source, "_WHY")) || null;
    if (
      parent &&
      child &&
      parentIds.includes(parent) &&
      allChildren(fam, "CHIL").some((c) => this.indiToId.get(c.value) === child)
    )
      linkNoteToRelationship({
        person_id: child,
        relative_id: parent,
        relation: "parent",
        note_id,
        explanation,
      });
    else if (husbId && wifeId && !firstChild(source, "_PARENT"))
      linkNoteToRelationship({
        person_id: husbId,
        relative_id: wifeId,
        relation: "partner",
        note_id,
        explanation,
      });
  }
}

export function importGedcom(
  gedcomText: string,
  options: GedcomImportOptions = {},
): GedcomImportResult {
  const mode: GedcomImportMode = options.mode ?? "merge";
  const dryRun = options.dryRun ?? false;
  const roots = parseGedcomTree(gedcomText.replace(/^\uFEFF/, ""));

  const indiNodes = roots.filter((n) => n.tag === "INDI" && n.xref);
  if (indiNodes.length === 0) {
    throw new Error("No individuals (INDI records) found in GEDCOM file.");
  }
  const famNodes = roots.filter((n) => n.tag === "FAM");
  const objeCount = roots.filter((n) => n.tag === "OBJE").length;

  const importer = new GedcomImporter(roots, mode, dryRun, objeCount);

  const run = () => {
    if (!dryRun && mode === "replace") clearDatabaseTables();
    importer.digest = createHash("sha256").update(gedcomText).digest("hex");
    if (!dryRun)
      getDb()
        .query("INSERT OR IGNORE INTO imports(digest) VALUES(?)")
        .run(importer.digest);
    if (
      mode === "merge" &&
      getDb()
        .query("SELECT 1 FROM external_ids WHERE digest=?")
        .get(importer.digest)
    ) {
      importer.summary.people_updated = indiNodes.length;
      importer.warnings.push(
        "This file has already been imported. No changes made.",
      );
      return;
    }
    if (mode === "merge") importer.seedMergeCaches();
    importer.loadDocuments(roots);
    for (const indi of indiNodes) importer.importIndividual(indi);
    indiNodes.forEach((indi) => {
      importer.importLinks(indi);
    });
    for (const fam of famNodes) importer.importFamily(fam);
  };

  if (dryRun) {
    run();
  } else {
    getDb().transaction(run)();
  }

  return {
    mode,
    dry_run: dryRun,
    summary: importer.summary,
    warnings: importer.warnings,
  };
}

function individualGender(indi: GedNode) {
  const sexRaw =
    firstChild(indi, "_SEX")?.value ??
    firstChild(indi, "SEX")?.value?.trim().toUpperCase();
  const gender =
    ({ M: "male", F: "female", X: "other" } as Record<string, string>)[
      sexRaw ?? ""
    ] ?? null;

  return gender;
}
