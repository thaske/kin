import { useMutation, useQuery } from "@tanstack/react-query";
import { Camera, GitFork, Pencil, Trash2 } from "lucide-react";
import {
  type ChangeEvent,
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";
import { formatDate } from "../../shared/dates";
import type {
  FactWithNotes,
  Note,
  Person,
  PersonProfile,
  RelationKind,
} from "../../shared/types";
import { api, isNotFound } from "../api";
import { AddRelativeDialog } from "../components/AddRelativeDialog";
import { FactDialog } from "../components/FactDialog";
import { HintCard } from "../components/HintCard";
import { NoteDialog } from "../components/NoteDialog";
import { PersonFormDialog } from "../components/PersonForm";
import { LoadMore } from "../components/ui/LoadMore";
import {
  Avatar,
  Button,
  LinkedText,
  LoadError,
} from "../components/ui/primitives";
import { useLazyItems } from "../lib/lazyList";
import { cn, fullName, isPendingHint } from "../lib/utils";
import { describeRelationship } from "../tree/relationship";
import { buildTreeGraph } from "../tree/state";
import { ProfileFamilyColumn } from "./profile/ProfileFamilyColumn";
import { ProfileSourcesColumn } from "./profile/ProfileSourcesColumn";
import { ProfileTimelineColumn } from "./profile/ProfileTimelineColumn";

/** What this person is to the user; nothing when that is unknown. */
function HeroRelationship({ personId }: { personId: number }) {
  const { data: tree } = useQuery({
    queryKey: ["tree"],
    queryFn: api.getTree,
  });
  const label = useMemo(() => {
    if (!tree || tree.self_id === null) return null;
    if (tree.self_id === personId) return "This is you";
    const relationship = describeRelationship(
      buildTreeGraph(tree),
      tree.self_id,
      personId,
    );
    return relationship && `Your ${relationship}`;
  }, [tree, personId]);

  return label ? (
    <span className="font-medium text-leaf-dark">{label}</span>
  ) : null;
}

function ProfileBio({ bio }: { bio: string }) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = textRef.current;
    if (!el || expanded) return;
    const check = () => setTruncated(el.scrollHeight > el.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);

  return (
    <div className="mt-4 max-w-3xl">
      <p
        ref={textRef}
        className={cn(
          "text-sm leading-relaxed text-ink-soft whitespace-pre-wrap [overflow-wrap:anywhere]",
          !expanded && "line-clamp-3",
        )}
      >
        <LinkedText text={bio} />
      </p>
      {truncated || expanded ? (
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
          className="mt-1 cursor-pointer text-xs font-medium text-leaf hover:underline"
        >
          {expanded ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}

function ProfileHero({
  person,
  onPhotoUpload,
  onEdit,
}: {
  person: Person;
  onPhotoUpload: (file: File) => void;
  onEdit: () => void;
}) {
  const photoInputRef = useRef<HTMLInputElement>(null);

  function handlePhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) onPhotoUpload(file);
    e.target.value = "";
  }

  return (
    <div className="border-b border-line bg-page">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-7">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="flex items-center gap-5">
            <div className="relative shrink-0">
              <Avatar person={person} size="xl" />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink-muted hover:text-leaf cursor-pointer"
                title="Upload portrait photo"
              >
                <Camera className="h-4 w-4" />
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoPick}
                className="hidden"
              />
            </div>

            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight">
                {fullName(person)}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                <HeroRelationship personId={person.id} />
                <span>
                  Born{" "}
                  {person.birth_date
                    ? formatDate(person.birth_date)
                    : "Unknown"}
                </span>
                {person.death_date ? (
                  <span>Died {formatDate(person.death_date)}</span>
                ) : null}
                {person.created_by === "agent" ? (
                  <span className="text-ink-subtle">Added by agent</span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={`/?focus=${person.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 text-sm font-medium text-leaf-dark hover:bg-leaf-wash transition-colors shadow-2xs"
            >
              <GitFork className="h-4 w-4" />
              View in Tree
            </Link>
            <Button variant="outline" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
          </div>
        </div>

        {person.bio ? <ProfileBio key={person.bio} bio={person.bio} /> : null}
      </div>
    </div>
  );
}

function HintList({
  hints,
  notes,
  person,
}: {
  hints: FactWithNotes[];
  notes: Note[];
  person: Person;
}) {
  const { items, more } = useLazyItems(hints);
  const notesById = new Map(notes.map((note) => [note.id, note]));
  return (
    <section className="mb-7" aria-labelledby="profile-hints">
      <h2
        id="profile-hints"
        className="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink"
      >
        Hints
        <span className="text-xs font-normal tabular-nums text-ink-subtle">
          {hints.length}
        </span>
      </h2>
      <div className="divide-y divide-line-soft border-y border-line-soft">
        {items.map((hint) => (
          <HintCard
            key={hint.id}
            factId={hint.id}
            fact={hint}
            notes={hint.notes.map((note) => notesById.get(note.id) ?? note)}
            vitals={person}
            collapsible
          />
        ))}
        <LoadMore more={more} />
      </div>
    </section>
  );
}

/** Shown in place of a profile that is loading, missing or failed to load. */
function ProfilePlaceholder({
  isLoading,
  error,
  onRetry,
}: {
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-6 py-16 text-center text-sm text-ink-subtle">
        Loading profile...
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-7xl px-6 py-16 text-center">
      {error ? (
        <LoadError error={error} onRetry={onRetry} />
      ) : (
        <h1 className="text-2xl font-bold tracking-tight text-ink">
          Person not found
        </h1>
      )}
      <Link
        to="/people"
        className="mt-4 inline-block text-sm font-medium text-leaf hover:underline"
      >
        Back to People
      </Link>
    </div>
  );
}

export function PersonProfilePage() {
  const { slug = "" } = useParams();
  const { search, hash } = useLocation();
  const key = /^\d+$/.test(slug) ? Number(slug) : slug;

  const {
    data: profile,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["person", key],
    queryFn: () => api.getPerson(key),
  });

  if (!profile) {
    return (
      <ProfilePlaceholder
        isLoading={isLoading}
        error={isNotFound(error) ? null : error}
        onRetry={refetch}
      />
    );
  }

  if (slug !== profile.person.slug) {
    return (
      <Navigate replace to={`/people/${profile.person.slug}${search}${hash}`} />
    );
  }

  return <ProfileContent key={profile.person.id} profile={profile} />;
}

function ProfileContent({ profile }: { profile: PersonProfile }) {
  const navigate = useNavigate();
  const [selectedFactId, setSelectedFactId] = useState<number | null>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const [heldHeight, setHeldHeight] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [factDialog, setFactDialog] = useState<FactWithNotes | "new" | null>(
    null,
  );
  const [noteDialog, setNoteDialog] = useState<Note | "new" | null>(null);
  const [relation, setRelation] = useState<RelationKind | null>(null);
  const uploadPhotoMutation = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.set("photo", file);
      return api.updatePerson(profile.person.id, form);
    },
  });
  const deletePersonMutation = useMutation({
    mutationFn: () => api.deletePerson(profile.person.id),
    onSuccess: () => navigate("/people"),
  });

  /** Selecting shortens the sources, so hold the page's height or it would jump. */
  function selectFact(factId: number | null) {
    if (selectedFactId === null) {
      setHeldHeight(columnsRef.current?.offsetHeight ?? 0);
    }
    setSelectedFactId(factId);
  }

  const pendingHints = profile.facts.filter(isPendingHint);
  const confirmedFacts = profile.facts.filter((f) => !isPendingHint(f));
  const selectedFact =
    confirmedFacts.find((f) => f.id === selectedFactId) ?? null;

  return (
    <>
      <ProfileHero
        person={profile.person}
        onPhotoUpload={(file) => uploadPhotoMutation.mutate(file)}
        onEdit={() => setEditOpen(true)}
      />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-8 pb-12">
        {pendingHints.length > 0 ? (
          <HintList
            hints={pendingHints}
            notes={profile.notes}
            person={profile.person}
          />
        ) : null}

        <div
          ref={columnsRef}
          style={{ "--held-height": `${heldHeight}px` } as CSSProperties}
          className={cn(
            "grid grid-cols-1 lg:grid-cols-12 gap-x-12 gap-y-10 items-start",
            selectedFact && "lg:min-h-(--held-height)",
          )}
        >
          <div className="lg:col-span-5">
            <ProfileTimelineColumn
              person={profile.person}
              facts={confirmedFacts}
              selectedFactId={selectedFactId}
              sources={
                <ProfileSourcesColumn
                  inline
                  notes={profile.notes}
                  selectedFact={selectedFact}
                  onAddNote={() => setNoteDialog("new")}
                  onEditNote={setNoteDialog}
                />
              }
              onSelectFact={selectFact}
              onAddFact={() => setFactDialog("new")}
              onEditFact={setFactDialog}
            />
          </div>
          {/* Follows the reader down the timeline while a fact is selected;
              the key puts each fact's sources back at the top.
              The right padding holds the add button's overhang, which would
              otherwise make the panel scroll sideways. */}
          <div
            key={selectedFact?.id ?? "all"}
            className={cn(
              "lg:col-span-4",
              selectedFact &&
                "max-lg:hidden lg:sticky lg:top-20 lg:-mr-2 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto lg:pr-2",
            )}
          >
            <ProfileSourcesColumn
              notes={profile.notes}
              selectedFact={selectedFact}
              onAddNote={() => setNoteDialog("new")}
              onEditNote={setNoteDialog}
            />
          </div>
          <div className="lg:col-span-3">
            <ProfileFamilyColumn
              profile={profile}
              onAddRelative={setRelation}
            />
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-line-soft flex items-center justify-between gap-4">
          <span className="text-xs text-ink-subtle">
            Deleting removes this person and their facts.
          </span>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              if (
                window.confirm(
                  `Delete ${fullName(profile.person)} permanently?`,
                )
              ) {
                deletePersonMutation.mutate();
              }
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Person
          </Button>
        </div>
      </main>

      <PersonFormDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        person={profile.person}
      />
      <FactDialog
        open={factDialog !== null}
        onClose={() => setFactDialog(null)}
        personId={profile.person.id}
        fact={factDialog === "new" ? undefined : (factDialog ?? undefined)}
      />
      <NoteDialog
        open={noteDialog !== null}
        onClose={() => setNoteDialog(null)}
        defaultPersonId={profile.person.id}
        note={noteDialog === "new" ? undefined : (noteDialog ?? undefined)}
      />
      {relation ? (
        <AddRelativeDialog
          profile={profile}
          relation={relation}
          onClose={() => setRelation(null)}
        />
      ) : null}
    </>
  );
}
