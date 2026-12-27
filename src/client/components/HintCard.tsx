import { useMutation } from "@tanstack/react-query";
import { Check, ChevronRight, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "../../shared/dates";
import type { Fact, Note, Person } from "../../shared/types";
import { api } from "../api";
import { toastInfo } from "../lib/toast";
import { cn, formatFactType } from "../lib/utils";
import { NoteBody } from "./NoteBody";
import { NoteDetails } from "./NoteDetails";
import { Button, Input } from "./ui/primitives";

type HintNote = Pick<Note, "id" | "title"> &
  Partial<Pick<Note, "body" | "source" | "status">>;

type Vitals = Pick<Person, "birth_date" | "death_date">;

/** Says how accepting a birth or death hint changes the person's own date. */
function describeDateChange(
  fact: Pick<Fact, "type" | "date">,
  vitals: Vitals,
): string | null {
  if (!fact.date || (fact.type !== "birth" && fact.type !== "death")) {
    return null;
  }
  const current = fact.type === "birth" ? vitals.birth_date : vitals.death_date;
  if (current === fact.date) return null;
  const next = formatDate(fact.date);
  return current
    ? `Accepting as likely changes the ${fact.type} date from ${formatDate(current)} to ${next}.`
    : `Accepting sets the ${fact.type} date to ${next}.`;
}

function HintEvidence({ note, boxed }: { note: HintNote; boxed: boolean }) {
  return (
    <div
      className={cn(
        "mt-4 max-w-2xl text-xs text-ink-soft",
        boxed && "rounded-xl border border-line bg-panel p-3.5",
      )}
    >
      <h3 className="font-medium text-ink [overflow-wrap:anywhere]">
        {note.title || `Note #${note.id}`}
      </h3>
      <NoteDetails note={{ ...note, source: note.source ?? null }} />
      {note.body ? (
        <div className="mt-1 leading-relaxed">
          <NoteBody text={note.body} />
        </div>
      ) : null}
    </div>
  );
}

function HintMetadata({
  fact,
  vitals,
}: {
  fact: Pick<Fact, "type" | "date" | "place">;
  vitals: Vitals;
}) {
  const dateChange = describeDateChange(fact, vitals);
  return (
    <>
      {fact.date || fact.place ? (
        <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs leading-5 text-ink-subtle [overflow-wrap:anywhere]">
          {fact.date ? <span>{formatDate(fact.date)}</span> : null}
          {fact.place ? <span>{fact.place}</span> : null}
        </div>
      ) : null}
      {dateChange ? (
        <p className="mt-1.5 text-xs text-ink-muted">{dateChange}</p>
      ) : null}
    </>
  );
}

export function HintCard({
  factId,
  fact,
  notes,
  vitals,
  person,
  flat = false,
  collapsible = false,
}: {
  factId: number;
  fact: Pick<Fact, "person_id" | "type" | "value" | "date" | "place">;
  notes: HintNote[];
  /** The dates the person has now. */
  vitals: Vitals;
  /** Shown as the heading where hints of several people are mixed. */
  person?: { slug: string; name: string };
  /** Drops the card around the hint, for pages that are plain text on white. */
  flat?: boolean;
  /** Shows a preview on the person profile, with evidence and actions on demand. */
  collapsible?: boolean;
}) {
  const approve = useMutation({
    mutationFn: (confidence: "likely" | "unverified") =>
      api.approveReview(factId, confidence),
  });
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const reject = useMutation({
    mutationFn: () => api.rejectReview(factId, reason),
    onSuccess: () => toastInfo("Hint rejected and saved in research notes"),
  });
  const busy = approve.isPending || reject.isPending;

  const factType = formatFactType(fact.type);
  const metadata = <HintMetadata fact={fact} vitals={vitals} />;
  const actions = (
    <div
      className={cn("flex flex-wrap items-center gap-2", flat && "md:shrink-0")}
    >
      <Button
        variant="primary"
        size="sm"
        disabled={busy}
        onClick={() => approve.mutate("likely")}
      >
        <Check className="h-3.5 w-3.5" />
        Accept (Likely)
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => approve.mutate("unverified")}
      >
        Accept (Unverified)
      </Button>
      <Button
        variant="danger"
        size="sm"
        disabled={busy || rejecting}
        onClick={() => setRejecting(true)}
      >
        <X className="h-3.5 w-3.5" />
        Reject
      </Button>
    </div>
  );
  const rejectForm = rejecting ? (
    <form
      className="mt-4 flex max-w-2xl flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        reject.mutate();
      }}
    >
      <Input
        autoFocus
        aria-label="Reason for rejecting (optional)"
        placeholder="Why is this wrong? (optional)"
        className="min-w-48 flex-1"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button type="submit" variant="danger" size="sm" disabled={busy}>
        Reject hint
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => setRejecting(false)}
      >
        Cancel
      </Button>
    </form>
  ) : null;
  const evidence = notes.map((note) => (
    <HintEvidence key={note.id} note={note} boxed={!flat && !collapsible} />
  ));

  if (collapsible) {
    return (
      <details className="group/hint">
        <summary className="flex cursor-pointer list-none items-center gap-4 py-2.5 text-sm hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-leaf [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:grid sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-baseline sm:gap-4 [overflow-wrap:anywhere]">
            <span className="text-xs font-medium text-ink-muted sm:text-sm">
              {factType}
            </span>
            <span className="font-medium text-ink">{fact.value}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-leaf-dark">
            <span className="group-open/hint:hidden">Review</span>
            <span className="hidden group-open/hint:inline">Close</span>
            <ChevronRight
              aria-hidden="true"
              className="h-3.5 w-3.5 transition-transform group-open/hint:rotate-90"
            />
          </span>
        </summary>
        <div className="pb-4 sm:pl-36">
          {metadata}
          {evidence.length ? (
            evidence
          ) : (
            <p className="mt-3 text-xs text-ink-subtle">No supporting notes.</p>
          )}
          <div className="mt-4">{actions}</div>
          {rejectForm}
        </div>
      </details>
    );
  }

  return (
    <article
      className={
        flat
          ? "py-6 first:pt-0"
          : "rounded-2xl border border-line bg-surface p-5 shadow-2xs"
      }
    >
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-4",
          flat && "md:flex-nowrap md:gap-8",
        )}
      >
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-baseline gap-x-2.5 text-sm">
            {person ? (
              <Link
                to={`/people/${person.slug}`}
                className="text-base font-semibold tracking-tight text-ink hover:text-leaf"
              >
                {person.name}
              </Link>
            ) : null}
            <span className={person ? "text-ink-subtle" : "font-semibold"}>
              {factType}
            </span>
          </h2>
          <p className="mt-1 text-sm text-ink [overflow-wrap:anywhere]">
            {fact.value}
          </p>
          {metadata}
        </div>
        {actions}
      </div>
      {rejectForm}
      {evidence}
    </article>
  );
}
