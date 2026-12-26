import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileUp } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { api, type GedcomImportResult } from "../api";
import { cn } from "../lib/utils";
import { Button, Dialog, ErrorAlert, Field } from "./ui/primitives";

type ImportMode = "merge" | "replace";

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
    <div className="rounded-xl bg-[#FAF9F6] p-3 ring-1 ring-inset ring-[#E5E0D5] space-y-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1B4332]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>{result.dry_run ? "Preview" : "Import complete"}</span>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        {stats.map((item) => (
          <div key={item.label}>
            <div className="text-[#78716C]">{item.label}</div>
            <div className="font-semibold tabular-nums text-[#1C1917]">
              {item.value}
            </div>
          </div>
        ))}
      </div>
      {warnings.length > 0 ? (
        <div className="pt-1.5 border-t border-[#E5E0D5] space-y-1">
          {warnings.slice(0, 5).map((w) => (
            <div
              key={w}
              className="flex items-start gap-1.5 text-[11px] text-[#92400E]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
          {warnings.length > 5 ? (
            <p className="text-[11px] text-[#78716C]">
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
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<ImportMode>("merge");
  const [result, setResult] = useState<GedcomImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setMode("merge");
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [open]);

  const mutation = useMutation({
    mutationFn: async (dryRun: boolean) => {
      if (!file) throw new Error("Choose a .ged or .zip file first.");
      const form = new FormData();
      form.set("file", file);
      form.set("mode", mode);
      form.set("dry_run", dryRun ? "true" : "false");
      return api.importGedcom(form);
    },
    onSuccess: (data) => {
      setError(null);
      setResult(data);
      if (!data.dry_run) {
        qc.invalidateQueries({ queryKey: ["people"] });
        qc.invalidateQueries({ queryKey: ["tree"] });
        qc.invalidateQueries({ queryKey: ["notes"] });
        qc.invalidateQueries({ queryKey: ["review"] });
      }
    },
    onError: (err: Error) => {
      setResult(null);
      setError(err.message);
    },
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    mutation.mutate(false);
  }

  const completed = Boolean(result && !result.dry_run);
  const submitLabel = mutation.isPending
    ? "Importing..."
    : mode === "replace"
      ? "Replace & Import"
      : "Import";

  return (
    <Dialog open={open} onClose={onClose} title="Import GEDCOM">
      <form onSubmit={handleSubmit} className="space-y-3">
        <ErrorAlert message={error} />

        <Field label="GEDCOM File (.ged or .zip)">
          <input
            ref={fileInputRef}
            type="file"
            accept=".ged,.zip,application/zip,text/plain"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setResult(null);
              setError(null);
            }}
            className="sr-only"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-xl border border-dashed px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer",
              file
                ? "border-[#2D6A4F]/50 bg-[#E6F4EC]/50 text-[#1B4332]"
                : "border-[#D6CFC2] bg-[#FAF9F6] text-[#57534E] hover:border-[#A8A29E] hover:bg-[#F5F2EB]",
            )}
          >
            <FileUp className="h-4 w-4 shrink-0" />
            <span className="truncate font-medium">
              {file ? file.name : "Choose .ged or Ancestry .zip file"}
            </span>
          </button>
        </Field>

        <Field label="Mode">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#F5F2EB] p-1">
            {(["merge", "replace"] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setMode(option);
                  setResult(null);
                }}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  mode === option
                    ? "bg-white text-[#1C1917] shadow-2xs ring-1 ring-inset ring-[#E5E0D5]"
                    : "text-[#57534E] hover:text-[#1C1917]",
                )}
              >
                {option === "merge" ? "Merge with existing" : "Replace tree"}
              </button>
            ))}
          </div>
          {mode === "replace" ? (
            <p className="mt-1.5 rounded-lg bg-[#FEF2F2] px-2.5 py-1.5 text-xs text-[#991B1B] ring-1 ring-inset ring-[#FECACA]">
              Clears existing people, relationships, facts, and notes before
              importing.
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
                onClick={() => mutation.mutate(true)}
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
    </Dialog>
  );
}
