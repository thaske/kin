import { useMutation, useQuery } from "@tanstack/react-query";
import { Camera, GitFork, Pencil, Trash2 } from "lucide-react";
import { type ChangeEvent, useMemo, useRef, useState } from "react";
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
import { useAppActions } from "../components/AppLayout";
import { FactDialog } from "../components/FactDialog";
import { NoteDialog } from "../components/NoteDialog";
import { PersonFormDialog } from "../components/PersonForm";
import { pageTitle } from "../components/TreeSwitcher";
import {
  Avatar,
  Button,
  LinkedText,
  LoadError,
} from "../components/ui/primitives";
import { ShowMore } from "../components/ui/ShowMore";
import { getAliases } from "../lib/lifeEvents";
import { describeRelationship } from "../lib/relationship";
import { buildTreeGraph } from "../lib/treeGraph";
import { treePath } from "../lib/trees";
import { cn, fullName } from "../lib/utils";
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
  return (
    <div className="mt-4 max-w-3xl">
      <ShowMore
        clamp="line-clamp-3"
        className="text-sm leading-relaxed text-ink-soft whitespace-pre-wrap [overflow-wrap:anywhere]"
      >
        <LinkedText text={bio} />
      </ShowMore>
    </div>
  );
}

function ProfileHero({
  person,
  aliases,
  onPhotoUpload,
  onEdit,
}: {
  person: Person;
  aliases: string[];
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
              <h1 className="font-serif text-3xl sm:text-4xl font-medium leading-[1.1] text-ink tracking-[-0.02em] [font-optical-sizing:auto] [overflow-wrap:anywhere]">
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
              </div>
              {aliases.length > 0 ? (
                <p className="mt-1 text-xs text-ink-subtle">
                  Also known as {aliases.join(", ")}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={treePath(`/?focus=${person.id}`)}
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
        to={treePath("/people")}
        className="mt-4 inline-block text-sm font-medium text-leaf hover:underline"
      >
        Back to People
      </Link>
    </div>
  );
}

export function PersonProfilePage() {
  const { currentTree } = useAppActions();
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

  // Someone deleted while open, as by an agent, would otherwise stay on screen.
  if (!profile || isNotFound(error)) {
    return (
      <>
        <title>{pageTitle("Person", currentTree)}</title>
        <ProfilePlaceholder
          isLoading={isLoading}
          error={isNotFound(error) ? null : error}
          onRetry={refetch}
        />
      </>
    );
  }

  if (slug !== profile.person.slug) {
    return (
      <Navigate
        replace
        to={treePath(`/people/${profile.person.slug}${search}${hash}`)}
      />
    );
  }

  return (
    <>
      <title>{pageTitle(fullName(profile.person), currentTree)}</title>
      <ProfileContent key={profile.person.id} profile={profile} />
    </>
  );
}

function ProfileContent({ profile }: { profile: PersonProfile }) {
  const navigate = useNavigate();
  const [selectedFactId, setSelectedFactId] = useState<number | null>(null);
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
    // Leaves before the refetch, which would flash "Person not found".
    mutationFn: async () => {
      const page = window.location.pathname;
      await api.deletePerson(profile.person.id);
      if (window.location.pathname === page) navigate(treePath("/people"));
    },
  });

  const selectedFact =
    profile.facts.find((f) => f.id === selectedFactId) ?? null;

  const citedNoteIds = useMemo(() => {
    const ids = new Set<number>();
    for (const fact of profile.facts) {
      for (const note of fact.notes) ids.add(note.id);
    }
    for (const rel of [
      ...profile.parents,
      ...profile.children,
      ...profile.partners,
      ...profile.siblings,
    ]) {
      for (const note of rel.evidence ?? []) ids.add(note.id);
    }
    return ids;
  }, [profile]);

  return (
    <>
      <ProfileHero
        person={profile.person}
        aliases={getAliases(profile)}
        onPhotoUpload={(file) => uploadPhotoMutation.mutate(file)}
        onEdit={() => setEditOpen(true)}
      />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-8 pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-8 gap-y-10 items-start">
          <div className="lg:col-span-4">
            <ProfileTimelineColumn
              profile={profile}
              selectedFactId={selectedFactId}
              sources={
                <ProfileSourcesColumn
                  inline
                  personId={profile.person.id}
                  notes={profile.notes}
                  researchBriefs={profile.research_briefs}
                  citedNoteIds={citedNoteIds}
                  selectedFact={selectedFact}
                  onAddNote={() => setNoteDialog("new")}
                  onEditNote={setNoteDialog}
                />
              }
              onSelectFact={setSelectedFactId}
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
              "lg:col-span-5",
              selectedFact &&
                "max-lg:hidden lg:sticky lg:top-20 lg:-mr-2 lg:max-h-[calc(100dvh-10rem)] lg:overflow-y-auto lg:pr-2",
            )}
          >
            <ProfileSourcesColumn
              personId={profile.person.id}
              notes={profile.notes}
              researchBriefs={profile.research_briefs}
              citedNoteIds={citedNoteIds}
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
