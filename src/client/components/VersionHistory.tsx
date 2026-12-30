import { diffWords } from "diff";
import { Bot, ChevronLeft, User } from "lucide-react";
import { useState } from "react";
import type { Note, ResearchBrief } from "../../shared/types";
import type { api } from "../api";
import { noteText } from "../lib/notePreview";
import { NoteBody } from "./NoteBody";
import { SourceText } from "./NoteDetails";

type Revision = Awaited<ReturnType<typeof api.evidence>>["history"][number];
const historyDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const historyTime = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
const words = new Intl.Segmenter(undefined, { granularity: "word" });

function WordDiff({
  before,
  after,
  markdown = false,
}: {
  before: string;
  after: string;
  markdown?: boolean;
}) {
  if (markdown) {
    const oldText = noteText(before);
    const newText = noteText(after);
    // If only the markup changed, show it rather than hiding the edit.
    if (oldText !== newText) {
      before = oldText;
      after = newText;
    }
  }
  // Bound the work for long, unrelated documents.
  const changes = diffWords(before, after, {
    intlSegmenter: words,
    maxEditLength: 1000,
  }) ?? [
    { removed: true, added: false, value: before },
    { removed: false, added: true, value: after },
  ];
  let offset = 0;
  return changes.map(({ added, removed, value }) => {
    offset += value.length;
    if (removed)
      return (
        <del key={offset} className="bg-danger-wash-strong text-danger">
          {value}
        </del>
      );
    if (added)
      return (
        <ins
          key={offset}
          className="bg-leaf-wash text-leaf-dark font-medium no-underline [del+&]:ml-1"
        >
          {value}
        </ins>
      );
    return value;
  });
}

function VersionText({
  entry,
  previous,
  title,
}: {
  entry: Revision;
  previous?: Revision;
  title: string | null;
}) {
  function diff(field: "title" | "body" | "source") {
    if (!previous || previous[field] === entry[field]) return null;
    return (
      <WordDiff
        before={previous[field] ?? ""}
        after={entry[field] ?? ""}
        markdown={field === "body"}
      />
    );
  }

  const heading = diff("title") ?? (entry.title !== title ? entry.title : null);
  const body = diff("body");
  const source =
    diff("source") ?? (entry.source && <SourceText source={entry.source} />);

  return (
    <div className="min-w-0">
      {heading && <h3 className="mb-1 font-semibold text-ink">{heading}</h3>}
      {body ? (
        <div className="whitespace-pre-wrap">{body}</div>
      ) : (
        <NoteBody text={entry.body} />
      )}
      {source && <p className="mt-2 text-xs text-ink-subtle">{source}</p>}
    </div>
  );
}

export function VersionHistory({
  kind,
  record,
  history,
  onBack,
}: {
  kind: "note" | "brief";
  record: Note | ResearchBrief;
  history: Revision[];
  onBack: () => void;
}) {
  const [mode, setMode] = useState<"Changes" | "Full text">("Changes");
  const { title, body } = record;
  const current: Revision = {
    id: 0,
    title,
    body,
    source: "source" in record ? record.source : null,
    recorded:
      record.updated_at ?? ("created_at" in record ? record.created_at : null),
    updated_by: record.updated_by ?? null,
  };
  const versions = [current, ...history];
  // Citation snapshots share the timeline, but aren't drafts of the note.
  const isCitation = (entry: Revision) =>
    kind === "note" && entry !== current && entry.title === "Previous citation";
  return (
    <article className="lg:flex lg:h-full lg:flex-col [overflow-wrap:anywhere]">
      <header className="border-b border-line pb-3">
        <button
          type="button"
          className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-sm font-medium text-leaf-dark hover:underline"
          onClick={onBack}
        >
          <ChevronLeft className="h-4 w-4" />
          {kind === "note" ? "Back to note" : "Back to brief"}
        </button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-bold tracking-tight text-ink">
            Version history
          </h2>
          <fieldset
            aria-label="Version display"
            className="inline-flex rounded-lg bg-hover p-0.5"
          >
            {(["Changes", "Full text"] as const).map((label) => (
              <button
                key={label}
                type="button"
                aria-pressed={mode === label}
                onClick={() => setMode(label)}
                className="cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium text-ink-muted hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
              >
                {label}
              </button>
            ))}
          </fieldset>
        </div>
        {title && <p className="mt-1 text-sm text-ink-muted">{title}</p>}
      </header>
      <div className="@container divide-y divide-line-soft text-sm leading-relaxed text-ink-soft lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
        {versions.map((entry, index) => {
          const previous =
            mode === "Changes" && !isCitation(entry)
              ? versions
                  .slice(index + 1)
                  .find((version) => !isCitation(version))
              : undefined;
          const date =
            entry.recorded && new Date(`${entry.recorded.replace(" ", "T")}Z`);
          return (
            <section
              key={entry.id}
              className="grid gap-y-1.5 py-4 @lg:grid-cols-[6.25rem_minmax(0,1fr)] @lg:gap-x-4"
            >
              <div className="text-xs leading-5 text-ink-subtle @lg:pt-0.5 tabular-nums">
                {index === 0 && (
                  <span className="mr-2 font-semibold text-leaf @lg:block">
                    Current
                  </span>
                )}
                {date && Number.isFinite(date.getTime()) ? (
                  <time
                    dateTime={date.toISOString()}
                    title={date.toLocaleString()}
                    className="inline-flex flex-wrap gap-x-2 @lg:flex-col"
                  >
                    <span className="font-medium text-ink-muted">
                      {historyDate.format(date)}
                    </span>
                    <span>{historyTime.format(date)}</span>
                  </time>
                ) : (
                  "Earlier version"
                )}
                {!isCitation(entry) && entry.updated_by && (
                  <span className="ml-2 inline-flex items-center gap-1 text-[11px] text-ink-subtle @lg:ml-0 @lg:mt-1 @lg:flex">
                    {entry.updated_by === "agent" ? (
                      <>
                        <Bot className="h-3 w-3 shrink-0" />
                        <span>Agent</span>
                      </>
                    ) : (
                      <>
                        <User className="h-3 w-3 shrink-0" />
                        <span>You</span>
                      </>
                    )}
                  </span>
                )}
              </div>
              <VersionText entry={entry} previous={previous} title={title} />
            </section>
          );
        })}
      </div>
    </article>
  );
}
