import { useMutation, useQuery } from "@tanstack/react-query";
import { Camera, GitFork, Leaf, Pencil, Trash2 } from "lucide-react";
import {
  type ChangeEvent,
  type CSSProperties,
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
  useSearchParams,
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

type ProfileTab = "facts" | "story" | "sources" | "hints";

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

function ProfileHero({
  person,
  activeTab,
  factCount,
  noteCount,
  hintCount,
  onSelectTab,
  onPhotoUpload,
  onEdit,
}: {
  person: Person;
  activeTab: ProfileTab;
  factCount: number;
  noteCount: number;
  hintCount: number;
  onSelectTab: (tab: ProfileTab) => void;
  onPhotoUpload: (file: File) => void;
  onEdit: () => void;
}) {
  const photoInputRef = useRef<HTMLInputElement>(null);

  const tabs: Array<{
    id: ProfileTab;
    label: string;
    count?: number;
    leaf?: boolean;
  }> = [
    { id: "facts", label: "Facts", count: factCount },
    { id: "story", label: "LifeStory" },
    { id: "sources", label: "Sources & Notes", count: noteCount },
    { id: "hints", label: "Hints", count: hintCount, leaf: hintCount > 0 },
  ];

  function handlePhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) onPhotoUpload(file);
    e.target.value = "";
  }

  return (
    <div className="border-b border-line bg-page">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-7 pb-0">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6">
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

            <div>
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
              {person.bio ? (
                <p className="mt-2 max-w-2xl text-sm text-ink-soft line-clamp-2">
                  {person.bio}
                </p>
              ) : null}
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

        <div className="flex items-center gap-6 overflow-x-auto -mb-px">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 border-b-2 py-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
                  active
                    ? "border-leaf text-leaf-dark"
                    : "border-transparent text-ink-muted hover:text-ink hover:border-line-strong",
                )}
              >
                {tab.leaf ? <Leaf className="h-4 w-4 text-leaf" /> : null}
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 ? (
                  <span
                    className={cn(
                      "text-xs tabular-nums",
                      tab.leaf
                        ? "font-semibold text-leaf"
                        : "font-normal text-ink-subtle",
                    )}
                  >
                    {tab.count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function LifeStory({ person, onEdit }: { person: Person; onEdit: () => void }) {
  const navigate = useNavigate();
  const deletePersonMutation = useMutation({
    mutationFn: () => api.deletePerson(person.id),
    onSuccess: () => navigate("/people"),
  });

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-sm font-semibold text-ink">
          LifeStory of {fullName(person)}
        </h2>
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          Edit Bio
        </Button>
      </div>

      {person.bio ? (
        <p className="mt-3 text-[15px] leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">
          <LinkedText text={person.bio} />
        </p>
      ) : (
        <p className="mt-3 text-sm text-ink-subtle">No biography yet.</p>
      )}

      <div className="mt-8 pt-6 border-t border-line-soft flex items-center justify-between">
        <span className="text-xs text-ink-subtle">
          Deleting removes this person and their facts.
        </span>
        <Button
          variant="danger"
          size="sm"
          onClick={() => {
            if (window.confirm(`Delete ${fullName(person)} permanently?`)) {
              deletePersonMutation.mutate();
            }
          }}
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete Person
        </Button>
      </div>
    </div>
  );
}

function HintList({
  hints,
  person,
}: {
  hints: FactWithNotes[];
  person: Person;
}) {
  const { items, more } = useLazyItems(hints);
  if (hints.length === 0) {
    return <p className="text-sm text-ink-subtle">No pending hints.</p>;
  }
  return (
    <div className="divide-y divide-line-soft">
      {items.map((hint) => (
        <HintCard
          key={hint.id}
          factId={hint.id}
          fact={hint}
          notes={hint.notes}
          vitals={person}
          flat
        />
      ))}
      <LoadMore more={more} />
    </div>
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
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = (searchParams.get("tab") as ProfileTab) || "facts";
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

  function setTab(tab: ProfileTab) {
    setSearchParams(tab === "facts" ? {} : { tab }, { replace: true });
  }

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
        activeTab={activeTab}
        factCount={confirmedFacts.length}
        noteCount={profile.notes.length}
        hintCount={pendingHints.length}
        onSelectTab={setTab}
        onPhotoUpload={(file) => uploadPhotoMutation.mutate(file)}
        onEdit={() => setEditOpen(true)}
      />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-8">
        {activeTab === "facts" ? (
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
        ) : null}

        {activeTab === "story" ? (
          <LifeStory person={profile.person} onEdit={() => setEditOpen(true)} />
        ) : null}

        {activeTab === "sources" ? (
          <div className="max-w-3xl">
            <ProfileSourcesColumn
              notes={profile.notes}
              selectedFact={null}
              onAddNote={() => setNoteDialog("new")}
              onEditNote={setNoteDialog}
            />
          </div>
        ) : null}

        {activeTab === "hints" ? (
          <div className="max-w-3xl">
            <HintList hints={pendingHints} person={profile.person} />
          </div>
        ) : null}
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
