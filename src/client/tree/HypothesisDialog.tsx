import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, LocateFixed, Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  HYPOTHESIS_CONFIDENCES,
  HYPOTHESIS_RELATIONS,
  type Hypothesis,
  type HypothesisInput,
} from "../../shared/hypotheses";
import type { InboxNote, TreePerson } from "../../shared/types";
import { api } from "../api";
import { FormActions } from "../components/FormActions";
import { NotePicker } from "../components/NotePicker";
import { PersonPicker } from "../components/PersonSearch";
import {
  Avatar,
  Button,
  Dialog,
  ErrorAlert,
  Field,
  LinkedText,
  Select,
  Textarea,
} from "../components/ui/primitives";
import { INLINE_ERROR } from "../lib/queryClient";
import { cn, formatFactType, formatLifespan, fullName } from "../lib/utils";

import type { HypothesisFilter } from "./hypothesisLayout";

type People = ReadonlyMap<number, TreePerson>;

function nameOf(people: People, id: number) {
  const person = people.get(id);
  return person ? fullName(person) : `Person #${id}`;
}

function lifespanOf(people: People, id: number) {
  const person = people.get(id);
  return person ? formatLifespan(person.birth_date, person.death_date) : "";
}

function question(item: Hypothesis, people: People) {
  const person = nameOf(people, item.person_id);
  const relative = nameOf(people, item.relative_id);
  if (item.relation === "same_person")
    return `Are ${relative} and ${person} the same person?`;
  return `Is ${relative} ${item.relation === "ancestor" ? "an" : "a"} ${item.relation} of ${person}?`;
}

const FILTERS: { value: HypothesisFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "high", label: "High confidence" },
  { value: "off", label: "None" },
];

function TreeFilter({
  value,
  onChange,
}: {
  value: HypothesisFilter;
  onChange: (value: HypothesisFilter) => void;
}) {
  return (
    <fieldset
      aria-label="Show on tree"
      className="flex flex-wrap items-center gap-x-1 px-2 text-xs"
    >
      <span className="mr-1 text-ink-muted">Show on tree</span>
      {FILTERS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "cursor-pointer rounded-lg px-2 py-1",
            value === option.value
              ? "bg-line-soft font-medium text-ink"
              : "text-ink-muted hover:bg-hover hover:text-ink",
          )}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

const NOT_CONNECTED = "Not connected to this tree yet";

const RANK = { high: 0, medium: 1, low: 2 };

function HypothesisRow({
  item,
  people,
  onOpen,
  connected,
  onReveal,
}: {
  item: Hypothesis;
  people: People;
  onOpen: (id: number) => void;
  /** The ones this tree has a way to show. */
  connected: ReadonlySet<number>;
  onReveal: (item: Hypothesis) => void;
}) {
  const open = item.status === "open";
  return (
    <div className="flex items-start gap-1">
      <button
        type="button"
        onClick={() => onOpen(item.id)}
        className="flex min-w-0 flex-1 cursor-pointer items-baseline gap-3 rounded-lg px-2 py-2 text-left hover:bg-hover"
      >
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <span className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
            {nameOf(people, item.relative_id)}
            <span className="text-xs font-normal text-ink-subtle tabular-nums">
              {lifespanOf(people, item.relative_id)}
            </span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs text-ink-muted">
            {item.relation === "same_person"
              ? "Same person as"
              : `${formatFactType(item.relation)} of`}{" "}
            {nameOf(people, item.person_id)}
            <span className="text-ink-subtle tabular-nums">
              {lifespanOf(people, item.person_id)}
            </span>
          </span>
        </span>
        <span
          className={cn(
            "shrink-0 text-xs capitalize",
            open && item.confidence === "high"
              ? "font-semibold text-ink"
              : "text-ink-muted",
          )}
        >
          {open ? item.confidence : item.status}
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon"
        className="mt-1 shrink-0"
        disabled={!connected.has(item.id)}
        onClick={() => onReveal(item)}
        aria-label={`Show ${nameOf(people, item.relative_id)} on tree`}
        title={connected.has(item.id) ? "Show on tree" : NOT_CONNECTED}
      >
        <LocateFixed className="size-4" />
      </Button>
    </div>
  );
}

function HypothesisList({
  items,
  people,
  filter,
  onFilter,
  onOpen,
  connected,
  onReveal,
}: {
  items: Hypothesis[];
  people: People;
  filter: HypothesisFilter;
  onFilter: (value: HypothesisFilter) => void;
  onOpen: (id: number) => void;
  /** The ones this tree has a way to show. */
  connected: ReadonlySet<number>;
  onReveal: (item: Hypothesis) => void;
}) {
  if (items.length === 0)
    return (
      <p className="py-6 text-center text-sm text-ink-muted">
        Record a connection you suspect but cannot prove yet. It appears dotted
        on the tree until you confirm or reject it.
      </p>
    );
  const groups = [
    {
      title: "Open",
      column: "Confidence",
      group: items
        .filter((item) => item.status === "open")
        .sort((a, b) => RANK[a.confidence] - RANK[b.confidence]),
    },
    {
      title: "Reviewed",
      column: "Decision",
      group: items.filter((item) => item.status !== "open"),
    },
  ].filter(({ group }) => group.length > 0);
  return (
    <div className="space-y-4">
      {items.some((item) => item.status === "open") ? (
        <TreeFilter value={filter} onChange={onFilter} />
      ) : null}
      {groups.map(({ title, column, group }) => (
        <section key={title}>
          <div className="flex items-baseline justify-between pl-2 pr-11 pb-1 text-xs text-ink-subtle">
            <h4 className="font-semibold text-ink-soft">{title}</h4>
            <span>{column}</span>
          </div>
          <ul>
            {group.map((item) => (
              <li key={item.id}>
                <HypothesisRow
                  item={item}
                  people={people}
                  onOpen={onOpen}
                  connected={connected}
                  onReveal={onReveal}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function confirmEffect({ relation, note_ids }: Hypothesis) {
  const notes = note_ids.length ? " and cites the evidence notes on it" : "";
  switch (relation) {
    case "parent":
      return `This adds a parent link of unspecified type to the tree${notes}.`;
    case "sibling":
      return `This adds a sibling link, without adding parents${notes}.`;
    case "partner":
      return `This links them as partners, not as married${notes}.`;
    default:
      return "This only records your decision. It does not link or merge anyone.";
  }
}

// A failed edit or review may mean someone else changed the hypothesis.
function useRefreshOnError() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["hypotheses"] });
}

function ReviewActions({ item }: { item: Hypothesis }) {
  // Confirming cannot be undone here, so it takes a second step in place.
  const [confirming, setConfirming] = useState(false);
  const resolve = useMutation({
    meta: INLINE_ERROR,
    mutationFn: (status: Hypothesis["status"]) =>
      api.resolveHypothesis(item.id, { version: item.version, status }),
    onError: useRefreshOnError(),
  });
  if (item.status === "confirmed") return null;
  return (
    <fieldset
      disabled={resolve.isPending}
      className="min-w-0 border-t border-line pt-3"
    >
      <div role="alert" className="*:mb-2">
        <ErrorAlert message={resolve.error?.message} />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {item.status === "rejected" ? (
          <Button size="sm" onClick={() => resolve.mutate("open")}>
            Reopen
          </Button>
        ) : confirming ? (
          <>
            <p
              role="status"
              className="flex-1 text-xs max-sm:basis-full leading-relaxed text-ink-soft"
            >
              {confirmEffect(item)}
            </p>
            <Button
              // A new button rather than the reused "Confirm...", so it takes focus.
              key="cancel"
              variant="ghost"
              size="sm"
              autoFocus
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => resolve.mutate("confirmed")}
            >
              Confirm hypothesis
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="danger"
              size="sm"
              onClick={() => resolve.mutate("rejected")}
            >
              Reject
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => setConfirming(true)}
            >
              Confirm...
            </Button>
          </>
        )}
      </div>
    </fieldset>
  );
}

// Keep the original version with the draft, even if a refetch changes the list.
type Draft = { item?: Hypothesis; notes: InboxNote[] };

const EVIDENCE_LABELS = {
  support: "Evidence for",
  conflicts: "Evidence against",
};

function PersonLine({ id, people }: { id: number; people: People }) {
  const person = people.get(id);
  if (!person) return null;
  const lifespan = lifespanOf(people, id);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar person={person} size="sm" />
      <span className="min-w-0">
        <span className="block font-medium leading-tight">
          {fullName(person)}
        </span>
        {lifespan ? (
          <span className="block text-xs text-ink-subtle tabular-nums">
            {lifespan}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function HypothesisDetail({
  item,
  people,
  connected,
  onReveal,
  onEdit,
}: {
  item: Hypothesis;
  people: People;
  /** The ones this tree has a way to show. */
  connected: ReadonlySet<number>;
  onReveal: (item: Hypothesis) => void;
  onEdit: (draft: Draft) => void;
}) {
  const evidence = useQueries({
    queries: item.note_ids.map((id) => ({
      queryKey: ["notes", "one", id],
      queryFn: () => api.getNote(id),
    })),
  });
  const notes = evidence.flatMap(({ data }) => (data ? [data] : []));
  return (
    <article className="space-y-4 text-sm [overflow-wrap:anywhere]">
      <header className="flex items-start justify-between gap-3 max-sm:flex-col">
        <div className="min-w-0">
          {" "}
          <h4 className="text-base font-semibold leading-snug tracking-tight">
            {question(item, people)}
          </h4>
          <p
            aria-live="polite"
            className="mt-1 flex flex-wrap gap-x-3 text-xs text-ink-muted"
          >
            {item.status === "open" ? null : (
              <span className="font-semibold capitalize text-ink">
                {item.status}
              </span>
            )}
            <span>{formatFactType(item.confidence)} confidence</span>
            {connected.has(item.id) ? null : <span>{NOT_CONNECTED}</span>}
          </p>
        </div>{" "}
        <div className="flex shrink-0 gap-1.5">
          {connected.has(item.id) ? (
            <Button size="sm" onClick={() => onReveal(item)}>
              <LocateFixed className="size-3.5" />
              Show on tree
            </Button>
          ) : null}{" "}
          {item.status === "open" ? (
            <Button
              size="sm"
              className="shrink-0"
              disabled={notes.length !== item.note_ids.length}
              onClick={() => onEdit({ item, notes })}
            >
              Edit
            </Button>
          ) : null}
        </div>{" "}
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {[item.relative_id, item.person_id].map((id) => (
          <PersonLine key={id} id={id} people={people} />
        ))}
      </div>
      <dl className="space-y-3">
        {(["support", "conflicts"] as const).map((key) => (
          <div key={key}>
            <dt className="text-xs font-semibold text-ink-muted">
              {EVIDENCE_LABELS[key]}
            </dt>
            <dd
              className={cn(
                "mt-0.5 whitespace-pre-wrap leading-relaxed",
                !item[key] && "text-ink-subtle",
              )}
            >
              <LinkedText text={item[key] || "None recorded"} />
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-xs font-semibold text-ink-muted">
            Evidence notes
          </dt>
          <dd className="mt-0.5">
            {item.note_ids.length === 0 ? (
              <span className="text-ink-subtle">None linked</span>
            ) : null}
            {evidence.map(({ data, error, refetch }, index) => {
              const id = item.note_ids[index];
              return (
                <div key={id}>
                  <Link
                    className="inline-block py-0.5 text-leaf underline decoration-leaf/40 underline-offset-2 hover:decoration-leaf-dark"
                    to={`/inbox?note=${id}`}
                  >
                    {data?.title || `Note #${id}`}
                  </Link>
                  {error ? (
                    <Button size="sm" variant="ghost" onClick={() => refetch()}>
                      Retry loading note
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </dd>
        </div>
      </dl>
      <ReviewActions key={`${item.id}-${item.version}`} item={item} />
    </article>
  );
}

function HypothesisForm({
  draft,
  personId,
  people,
  onCancel,
  onSaved,
}: {
  draft: Draft;
  personId: number | null;
  people: People;
  onCancel: () => void;
  onSaved: (item: Hypothesis) => void;
}) {
  const { item } = draft;
  const first = item?.person_id ?? personId;
  const [person, setPerson] = useState<number[]>(first === null ? [] : [first]);
  const [relative, setRelative] = useState<number[]>(
    item ? [item.relative_id] : [],
  );
  const [relation, setRelation] = useState<HypothesisInput["relation"]>(
    item?.relation ?? "parent",
  );
  const [confidence, setConfidence] = useState<HypothesisInput["confidence"]>(
    item?.confidence ?? "low",
  );
  const [support, setSupport] = useState(item?.support ?? "");
  const [conflicts, setConflicts] = useState(item?.conflicts ?? "");
  const [notes, setNotes] = useState(draft.notes);
  const save = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () => {
      const input: HypothesisInput = {
        person_id: person[0],
        relative_id: relative[0],
        relation,
        confidence,
        support: support.trim(),
        conflicts: conflicts.trim(),
        note_ids: notes.map((note) => note.id),
      };
      return item
        ? api.updateHypothesis(item.id, { ...input, version: item.version })
        : api.createHypothesis(input);
    },
    onSuccess: onSaved,
    onError: useRefreshOnError(),
  });
  const ready =
    person.length &&
    relative.length &&
    person[0] !== relative[0] &&
    support.trim();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (ready && !save.isPending) save.mutate();
      }}
    >
      <fieldset
        disabled={save.isPending}
        className="min-w-0 space-y-3 [overflow-wrap:anywhere]"
      >
        <Field label="Person *" group>
          <PersonPicker
            value={person}
            onChange={setPerson}
            excludeIds={relative}
          />
        </Field>
        <Field label="Relationship">
          <Select
            value={relation}
            onChange={(e) =>
              setRelation(e.target.value as HypothesisInput["relation"])
            }
          >
            {HYPOTHESIS_RELATIONS.map((value) => (
              <option key={value} value={value}>
                {value === "same_person"
                  ? "Same person"
                  : formatFactType(value)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label={
            relation === "same_person"
              ? "Other profile *"
              : `Possible ${relation} of ${person.length ? nameOf(people, person[0]) : "the first person"} *`
          }
          group
        >
          <PersonPicker
            value={relative}
            onChange={setRelative}
            excludeIds={person}
          />
        </Field>
        <Field label={`${EVIDENCE_LABELS.support} *`}>
          <Textarea
            required
            className="block field-sizing-content min-h-16 max-h-60"
            value={support}
            onChange={(e) => setSupport(e.target.value)}
          />
        </Field>
        <Field label={EVIDENCE_LABELS.conflicts}>
          <Textarea
            className="block field-sizing-content min-h-16 max-h-60"
            value={conflicts}
            onChange={(e) => setConflicts(e.target.value)}
          />
        </Field>
        <Field label="Evidence notes" group>
          <NotePicker multiple value={notes} onChange={setNotes} />
        </Field>
        <Field label="Confidence">
          <Select
            value={confidence}
            onChange={(e) =>
              setConfidence(e.target.value as HypothesisInput["confidence"])
            }
          >
            {HYPOTHESIS_CONFIDENCES.map((value) => (
              <option key={value} value={value}>
                {formatFactType(value)}
              </option>
            ))}
          </Select>
        </Field>
        <div role="alert">
          <ErrorAlert message={save.error?.message} />
        </div>
        <FormActions
          onCancel={onCancel}
          submitLabel={item ? "Save changes" : "Add hypothesis"}
          disabled={!ready}
          pending={save.isPending}
        />
      </fieldset>
    </form>
  );
}

export function HypothesisDialog({
  items,
  initialId,
  personId,
  people,
  filter,
  onFilter,
  onClose,
  connected,
  onReveal,
}: {
  filter: HypothesisFilter;
  onFilter: (value: HypothesisFilter) => void;
  items: Hypothesis[];
  initialId: number | null;
  personId: number | null;
  people: People;
  onClose: () => void;
  /** The ones this tree has a way to show. */
  connected: ReadonlySet<number>;
  onReveal: (item: Hypothesis) => void;
}) {
  const [id, setId] = useState(initialId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const selected = items.find((item) => item.id === id);
  const title = draft
    ? draft.item
      ? "Edit hypothesis"
      : "Add hypothesis"
    : id === null
      ? "Hypotheses"
      : "Hypothesis";
  return (
    <Dialog
      key={title}
      open
      title={title}
      maxWidth="max-w-lg"
      action={
        draft || id !== null ? null : (
          <Button
            size="sm"
            className="h-7"
            onClick={() => setDraft({ notes: [] })}
          >
            <Plus className="size-3.5" />
            Add hypothesis
          </Button>
        )
      }
      onClose={onClose}
    >
      {draft ? (
        <HypothesisForm
          draft={draft}
          personId={personId}
          people={people}
          onCancel={() => setDraft(null)}
          onSaved={(saved) => {
            setId(saved.id);
            setDraft(null);
          }}
        />
      ) : id === null ? (
        <HypothesisList
          items={items}
          people={people}
          filter={filter}
          onFilter={onFilter}
          onOpen={setId}
          connected={connected}
          onReveal={onReveal}
        />
      ) : (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 mb-1 h-7 px-2"
            onClick={() => setId(null)}
          >
            <ArrowLeft className="size-3.5" />
            All hypotheses
          </Button>
          {selected ? (
            <HypothesisDetail
              item={selected}
              people={people}
              onEdit={setDraft}
              connected={connected}
              onReveal={onReveal}
            />
          ) : (
            <ErrorAlert message="This hypothesis is no longer available." />
          )}
        </>
      )}
    </Dialog>
  );
}
