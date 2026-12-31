import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileUp } from "lucide-react";
import { useRef, useState } from "react";
import type { GedcomImportMode, GedcomImportResult } from "../../shared/types";
import { api } from "../api";
import { INLINE_ERROR } from "../lib/queryClient";
import { backupUrl } from "../lib/trees";
import { cn } from "../lib/utils";
import { Button, Dialog, ErrorAlert, Field } from "./ui/primitives";

function ImportResultPanel({ result }: { result: GedcomImportResult }) {
  const { summary, warnings } = result;
  const stats = [
    { label: "Created", value: summary.people_created },
    { label: "Updated", value: summary.people_updated },
    { label: "Links", value: summary.parent_child + summary.partnerships },
    { label: "Facts", value: summary.facts_created },
    { label: "Notes", value: summary.notes_created },
  ];

  return (
    <div className="rounded-xl bg-panel p-3 ring-1 ring-inset ring-line space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-leaf-dark">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>{result.dry_run ? "Preview" : "Import complete"}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        {stats.map((item) => (
          <div key={item.label}>
            <div className="text-ink-subtle">{item.label}</div>
            <div className="font-semibold tabular-nums text-ink">
              {item.value}
            </div>
          </div>
        ))}
      </div>
      {warnings.length > 0 ? (
        <div className="pt-1.5 border-t border-line space-y-1">
          {warnings.slice(0, 5).map((w) => (
            <div
              key={w}
              className="flex items-start gap-1.5 text-[11px] text-warning"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
          {warnings.length > 5 ? (
            <p className="text-[11px] text-ink-subtle">
              +{warnings.length - 5} more warnings
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function ImportGedcomDialog({
  open,
  treeName,
  onClose,
}: {
  open: boolean;
  treeName?: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={treeName ? `Import into ${treeName}` : "Import GEDCOM"}
    >
      <ImportForm treeName={treeName} onClose={onClose} />
    </Dialog>
  );
}

function replaceConfirmMessage(treeName?: string): string {
  return treeName
    ? `Replace "${treeName}"? Everyone in this tree, with their facts and notes, will be deleted. This can't be undone.`
    : "Replace your whole tree? Everyone in it, with their facts and notes, will be deleted. This can't be undone.";
}

function replaceWarningText(treeName?: string): string {
  const scope = treeName ? ` in "${treeName}"` : "";
  return `Clears existing people, relationships, facts, notes and original messages${scope} before importing. GEDCOM files omit original messages.`;
}

function ImportForm({
  treeName,
  onClose,
}: {
  treeName?: string;
  onClose: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<GedcomImportMode>("merge");

  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: ({ dryRun, file }: { dryRun: boolean; file: File }) => {
      const form = new FormData();
      form.set("file", file);
      form.set("mode", mode);
      form.set("dry_run", String(dryRun));
      return api.importGedcom(form);
    },
  });

  const result = mutation.data;
  const completed = result !== undefined && !result.dry_run;
  const submitLabel = mutation.isPending
    ? "Working..."
    : mode === "replace"
      ? "Replace & Import"
      : "Import";

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!file) return;
        if (
          mode === "replace" &&
          !window.confirm(replaceConfirmMessage(treeName))
        )
          return;
        mutation.mutate({ dryRun: false, file });
      }}
      className="space-y-3"
    >
      <ErrorAlert message={mutation.error?.message} />

      <Field label="GEDCOM File (.ged or .zip)" group>
        <input
          ref={fileInputRef}
          type="file"
          aria-label="GEDCOM file"
          accept=".ged,.zip,application/zip,text/plain"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            mutation.reset();
          }}
          className="sr-only"
        />
        <button
          type="button"
          disabled={mutation.isPending}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-xl border border-dashed px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer",
            file
              ? "border-leaf/50 bg-leaf-wash/50 text-leaf-dark"
              : "border-line-strong bg-panel text-ink-muted hover:border-ink-faint hover:bg-canvas",
          )}
        >
          <FileUp className="h-4 w-4 shrink-0" />
          <span className="truncate font-medium">
            {file ? file.name : "Choose .ged or Ancestry .zip file"}
          </span>
        </button>
      </Field>

      <Field label="Mode" group>
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-canvas p-1">
          {(["merge", "replace"] as const).map((option) => (
            <button
              key={option}
              type="button"
              disabled={mutation.isPending}
              onClick={() => {
                setMode(option);
                mutation.reset();
              }}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                mode === option
                  ? "bg-surface dark:bg-line text-ink shadow-2xs ring-1 ring-inset ring-line"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {option === "merge" ? "Merge with existing" : "Replace tree"}
            </button>
          ))}
        </div>
        {mode === "replace" ? (
          <p className="mt-1.5 rounded-lg bg-danger-wash px-2.5 py-1.5 text-xs text-danger ring-1 ring-inset ring-danger-line">
            {replaceWarningText(treeName)}{" "}
            <a href={backupUrl()} download className="font-semibold underline">
              Download a backup first
            </a>
          </p>
        ) : null}
      </Field>

      {result ? <ImportResultPanel result={result} /> : null}

      <div className="flex justify-end gap-1.5 pt-1">
        <Button variant="ghost" size="sm" onClick={onClose}>
          {completed ? "Done" : "Cancel"}
        </Button>
        {!completed ? (
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!file || mutation.isPending}
              onClick={() => file && mutation.mutate({ dryRun: true, file })}
            >
              Preview
            </Button>
            <Button
              type="submit"
              variant={mode === "replace" ? "danger" : "primary"}
              size="sm"
              disabled={!file || mutation.isPending}
            >
              {submitLabel}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
