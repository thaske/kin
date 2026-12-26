import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { extractGedcomFromBuffer, importGedcom } from "./domain/gedcom";
import type { GedcomImportMode } from "./shared/types";

function usage(): never {
  console.error(
    "Usage: bun run kin import-gedcom <file.ged|file.zip> [--replace] [--dry-run]",
  );
  process.exit(1);
}

function parseCliArgs(args: string[]): {
  filePath: string;
  mode: GedcomImportMode;
  dryRun: boolean;
} {
  let filePath: string | null = null;
  let mode: GedcomImportMode = "merge";
  let dryRun = false;

  for (const arg of args) {
    if (arg === "--replace") mode = "replace";
    else if (arg === "--merge") mode = "merge";
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "-h" || arg === "--help") usage();
    else if (!arg.startsWith("-") && !filePath) filePath = arg;
    else {
      console.error(`Unknown argument: ${arg}`);
      usage();
    }
  }

  if (!filePath) usage();
  return { filePath, mode, dryRun };
}

export function runImportGedcom(args: string[]): void {
  const { filePath, mode, dryRun } = parseCliArgs(args);
  const bytes = new Uint8Array(readFileSync(filePath));
  const gedcomText = extractGedcomFromBuffer(bytes, basename(filePath));
  const { summary, warnings } = importGedcom(gedcomText, { mode, dryRun });

  const prefix = dryRun ? "[dry-run] " : "";
  console.log(
    `${prefix}GEDCOM import (${mode}): ` +
      `${summary.people_created} created, ${summary.people_updated} updated, ` +
      `${summary.partnerships} partnerships, ${summary.parent_child} parent-child links, ` +
      `${summary.facts_created} facts, ${summary.notes_created} notes.`,
  );

  if (warnings.length > 0) {
    console.log(`\nWarnings (${warnings.length}):`);
    for (const w of warnings) console.log(`  - ${w}`);
  }
}

if (import.meta.main) {
  runImportGedcom(process.argv.slice(2));
}
