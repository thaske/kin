import { useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import { useState } from "react";
import type { Note, ResearchBrief } from "../../shared/types";
import { api } from "../api";
import { Button } from "./ui/primitives";
import { VersionHistory } from "./VersionHistory";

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
      <p role="alert">Could not load record history.</p>
    ) : (
      c && (
        <details className="text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
          <summary className="cursor-pointer font-medium text-ink-muted hover:text-leaf">
            Source citation
          </summary>
          <p className="mt-2">
            {[
              c.author,
              c.title,
              c.publication,
              c.locator,
              c.identifier && !c.locator?.includes(c.identifier)
                ? c.identifier
                : null,
              c.accessed && `Accessed ${c.accessed}`,
            ]
              .filter(Boolean)
              .join(". ")}
          </p>
          {c.url && /^https?:\/\//i.test(c.url) && (
            <a
              className="text-leaf underline"
              href={c.url}
              target="_blank"
              rel="noreferrer"
            >
              View original
            </a>
          )}
        </details>
      )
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
