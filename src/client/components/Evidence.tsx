import { useQuery } from "@tanstack/react-query";
import { BookOpen, History } from "lucide-react";
import { type ReactNode, useState } from "react";
import { formatDate } from "../../shared/dates";
import type { Note, ResearchBrief } from "../../shared/types";
import { api } from "../api";
import { SourceText } from "./NoteDetails";
import { Button, LinkedText, LinkPill } from "./ui/primitives";
import { VersionHistory } from "./VersionHistory";

type CitationRecord = Record<string, string | null>;

function joinBibParts(parts: (string | null | undefined)[]): string | null {
  const joined = parts
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p))
    .reduce(
      (acc, part) =>
        acc
          ? /[.!?]$/.test(acc)
            ? `${acc} ${part}`
            : `${acc}. ${part}`
          : part,
      "",
    );
  return joined || null;
}

function parseCitation(c: CitationRecord) {
  const originalUrl = c.url && /^https?:\/\//i.test(c.url) ? c.url : null;
  return {
    title: c.title?.trim() || null,
    kind: c.kind?.trim() || null,
    publicationLine: joinBibParts([c.author, c.publication]),
    locator: c.locator?.trim() || null,
    identifier:
      c.identifier?.trim() && !c.locator?.includes(c.identifier)
        ? c.identifier.trim()
        : null,
    accessed: c.accessed ? formatDate(c.accessed) : null,
    originalUrl,
  };
}

function CitationBlock({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-1">
      <h4 className="text-xs font-semibold text-ink-subtle">{label}</h4>
      <div className="[overflow-wrap:anywhere]">{children}</div>
    </section>
  );
}

function SourceIdentity({
  title,
  kind,
  publicationLine,
  accessed,
  originalUrl,
}: {
  title: string | null;
  kind: string | null;
  publicationLine: string | null;
  accessed: string | null;
  originalUrl: string | null;
}) {
  return (
    <div className="px-4 py-3.5">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-0.5 text-[11px] text-ink-subtle">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <BookOpen className="h-3.5 w-3.5 shrink-0 text-status-inbox" />
          <span>{kind ?? "Source"}</span>
        </span>
        {accessed ? (
          <span className="tabular-nums text-ink-faint">
            Accessed {accessed}
          </span>
        ) : null}
      </div>
      {title ? (
        <h3 className="text-[15px] font-semibold leading-snug text-ink">
          {title}
        </h3>
      ) : null}
      {publicationLine ? (
        <p className="mt-1 text-[13px] leading-relaxed text-ink-muted">
          {publicationLine}
        </p>
      ) : null}
      {originalUrl ? (
        <div className="mt-3">
          <LinkPill url={originalUrl} prominent />
        </div>
      ) : null}
    </div>
  );
}

function buildCitationSections(
  parsed: ReturnType<typeof parseCitation>,
  extraSource?: string | null,
): { label: string; body: ReactNode }[] {
  const sections: { label: string; body: ReactNode }[] = [];
  if (parsed.locator) {
    sections.push({
      label: "Location",
      body: (
        <p className="text-sm leading-relaxed text-ink">
          <LinkedText text={parsed.locator} variant="pill" />
        </p>
      ),
    });
  }
  if (parsed.identifier) {
    sections.push({
      label: "Archive reference",
      body: (
        <p className="text-[13px] leading-relaxed text-ink-soft">
          {parsed.identifier}
        </p>
      ),
    });
  }
  if (extraSource) {
    sections.push({
      label: "Notes",
      body: (
        <p className="text-[13px] leading-relaxed text-ink-muted">
          <SourceText source={extraSource} pills />
        </p>
      ),
    });
  }
  return sections;
}

function SourceCitation({
  citation,
  extraSource,
}: {
  citation: CitationRecord;
  extraSource?: string | null;
}) {
  const parsed = parseCitation(citation);
  const hasIdentity = Boolean(
    parsed.title ||
      parsed.kind ||
      parsed.publicationLine ||
      parsed.accessed ||
      parsed.originalUrl,
  );
  const sections = buildCitationSections(parsed, extraSource);

  if (!hasIdentity && sections.length === 0) return null;

  return (
    <div className="rounded-xl border border-line-soft bg-panel/60 [overflow-wrap:anywhere]">
      {hasIdentity ? (
        <SourceIdentity
          title={parsed.title}
          kind={parsed.kind}
          publicationLine={parsed.publicationLine}
          accessed={parsed.accessed}
          originalUrl={parsed.originalUrl}
        />
      ) : null}

      {sections.length > 0 ? (
        <div
          className={
            hasIdentity
              ? "space-y-4 border-t border-line-soft px-4 py-3.5"
              : "space-y-4 px-4 py-3.5"
          }
        >
          {sections.map((section) => (
            <CitationBlock key={section.label} label={section.label}>
              {section.body}
            </CitationBlock>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function useEvidence(
  kind: "note" | "brief",
  record: Note | ResearchBrief,
  extraSource?: string | null,
) {
  const { id } = record;
  const [showHistory, setShowHistory] = useState(false);
  const { data, error } = useQuery({
    queryKey: ["evidence", kind, id],
    queryFn: () => api.evidence(kind, id),
  });
  const c = data?.citation;
  const history = data?.history ?? [];
  return {
    historyButton: history.length > 0 && (
      <Button
        variant="ghost"
        size="icon"
        title="Version history"
        aria-label="Version history"
        onClick={() => setShowHistory(true)}
      >
        <History className="h-3.5 w-3.5" />
      </Button>
    ),
    citation: error ? (
      <p role="alert" className="text-xs text-danger">
        Could not load citation and history.
      </p>
    ) : (
      c && <SourceCitation citation={c} extraSource={extraSource} />
    ),
    historyPane: showHistory && history.length > 0 && (
      <VersionHistory
        kind={kind}
        record={record}
        history={history}
        onBack={() => setShowHistory(false)}
      />
    ),
  };
}
