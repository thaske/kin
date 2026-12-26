import { useMutation } from "@tanstack/react-query";
import { Calendar, Check, Leaf, MapPin, X } from "lucide-react";
import { Link } from "react-router-dom";
import { formatDate } from "../../shared/dates";
import type { Fact, Person } from "../../shared/types";
import { api } from "../api";
import { useUndoableRemoval } from "../lib/useUndoableRemoval";
import { cn, formatFactType } from "../lib/utils";
import { Button, LinkedText } from "./ui/primitives";

interface HintNote {
  id: number;
  title: string | null;
  body?: string;
  source?: string | null;
}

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

export function HintCard({
  factId,
  fact,
  notes,
  vitals,
  person,
  flat = false,
}: {
  factId: number;
  fact: Pick<Fact, "person_id" | "type" | "value" | "date" | "place">;
  notes: HintNote[];
  /** The dates the person has now. */
  vitals: Vitals;
  /** Shown as the heading where hints of several people are mixed. */
  person?: { id: number; name: string };
  /** Drops the card around the hint, for pages that are plain text on white. */
  flat?: boolean;
}) {
  const approve = useMutation({
    mutationFn: (confidence: "likely" | "unverified") =>
      api.approveReview(factId, confidence),
  });
  const removal = useUndoableRemoval();
  const reject = () =>
    removal.mutate({
      message: "Hint rejected",
      remove: () => api.rejectReview(factId),
      restore: () =>
        api.addFact(fact.person_id, {
          type: fact.type,
          value: fact.value,
          date: fact.date,
          place: fact.place,
          confidence: "proposed",
          created_by: "agent",
          note_ids: notes.map((note) => note.id),
        }),
    });
  const dateChange = describeDateChange(fact, vitals);
  const busy = approve.isPending || removal.isPending;

  return (
    <article
      className={
        flat
          ? "py-5 first:pt-0"
          : "rounded-2xl border border-line bg-white p-5 shadow-2xs"
      }
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Leaf className="h-4 w-4 text-leaf" />
            {person ? (
              <Link
                to={`/people/${person.id}`}
                className="text-base font-bold tracking-tight text-ink hover:text-leaf"
              >
                {person.name}
              </Link>
            ) : null}
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              {formatFactType(fact.type)}
            </span>
          </div>
          <p className="mt-2 text-base font-medium text-ink [overflow-wrap:anywhere]">
            {fact.value}
          </p>
          <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-ink-subtle">
            {fact.date ? (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {formatDate(fact.date)}
              </span>
            ) : null}
            {fact.place ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {fact.place}
              </span>
            ) : null}
          </div>
          {dateChange ? (
            <p className="mt-1.5 text-xs text-ink-muted">{dateChange}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <Button variant="danger" size="sm" disabled={busy} onClick={reject}>
            <X className="h-3.5 w-3.5" />
            Reject
          </Button>
        </div>
      </div>

      {notes.map((note) => (
        <div
          key={note.id}
          className={cn(
            "mt-4 text-xs text-ink-soft",
            !flat && "rounded-xl border border-line bg-panel p-3.5",
          )}
        >
          <div className="font-semibold text-ink [overflow-wrap:anywhere]">
            {note.title || `Note #${note.id}`}
            {note.source ? (
              <span className="font-normal text-ink-subtle">
                {" "}
                — <LinkedText text={note.source} />
              </span>
            ) : null}
          </div>
          {note.body ? (
            <p className="mt-1 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">
              <LinkedText text={note.body} />
            </p>
          ) : null}
        </div>
      ))}
    </article>
  );
}

export function NoHints() {
  return (
    <div className="rounded-2xl border border-line bg-white p-14 text-center">
      <Leaf className="mx-auto h-9 w-9 text-leaf-line" />
      <p className="mt-3 text-sm font-medium text-ink-muted">
        No pending hints.
      </p>
    </div>
  );
}
