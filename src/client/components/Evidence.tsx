import { useQuery } from "@tanstack/react-query";
import { ExternalLink, History } from "lucide-react";
import { useState } from "react";
import { formatDate } from "../../shared/dates";
import type { Note, ResearchBrief } from "../../shared/types";
import { api } from "../api";
import { Button, LinkedText } from "./ui/primitives";
import { VersionHistory } from "./VersionHistory";

type CitationRecord = Record<string, string | null>;

function joinBibParts(parts: (string | null | undefined)[]): string {
  return parts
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
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function parseCitation(c: CitationRecord) {
  const publisher = joinBibParts([c.author, c.publication]);
  const originalUrl = c.url && /^https?:\/\//i.test(c.url) ? c.url : null;
  return {
    title: c.title,
    subtitle: [publisher, c.kind?.trim()].filter(Boolean).join(" — "),
    locator: c.locator,
    identifier:
      c.identifier && !c.locator?.includes(c.identifier) ? c.identifier : null,
    accessed: c.accessed ? formatDate(c.accessed) : null,
    originalUrl,
    host: originalUrl ? hostOf(originalUrl) : null,
  };
}

function SourceCitation({ citation }: { citation: CitationRecord }) {
  const { title, subtitle, locator, identifier, accessed, originalUrl, host } =
    parseCitation(citation);

  return (
    <div className="space-y-3 [overflow-wrap:anywhere]">
      {(title || subtitle) && (
        <div>
          {title && (
            <p className="text-[13px] font-medium leading-snug text-ink">
              {title}
            </p>
          )}
          {subtitle && (
            <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
              {subtitle}
            </p>
          )}
        </div>
      )}

      {locator && (
        <p className="text-[13px] leading-relaxed text-ink-soft">
          <LinkedText text={locator} />
        </p>
      )}

      {(identifier || originalUrl || accessed) && (
        <div className="space-y-1.5 text-xs">
          {identifier && (
            <p className="text-[11px] leading-relaxed text-ink-subtle">
              {identifier}
            </p>
          )}
          {(originalUrl || accessed) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {originalUrl && (
                <span className="inline-flex items-center gap-2">
                  <a
                    className="inline-flex items-center gap-1 font-medium text-leaf hover:text-leaf-dark hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-leaf"
                    href={originalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>View original</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                  {host && (
                    <span className="text-[11px] text-ink-subtle">{host}</span>
                  )}
                </span>
              )}
              {accessed && (
                <span className="text-[11px] text-ink-faint">
                  Accessed {accessed}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function useEvidence(
  kind: "note" | "brief",
  record: Note | ResearchBrief,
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
      c && <SourceCitation citation={c} />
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
