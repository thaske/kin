import { useMutation, useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Calendar,
  Camera,
  FileText,
  GitFork,
  Leaf,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { formatDate } from "../../shared/dates";
import type {
  FactWithNotes,
  Note,
  Person,
  RelationKind,
} from "../../shared/types";
import { api, isNotFound } from "../api";
import { AddRelativeDialog } from "../components/AddRelativeDialog";
import { FactDialog } from "../components/FactDialog";
import { HintCard, NoHints } from "../components/HintCard";
import { NoteDialog } from "../components/NoteDialog";
import { PersonFormDialog } from "../components/PersonForm";
import {
  Avatar,
  Badge,
  Button,
  LinkedText,
  LoadError,
} from "../components/ui/primitives";
import { cn, fullName, isPendingHint } from "../lib/utils";
import { ProfileFamilyColumn } from "./profile/ProfileFamilyColumn";
import { ProfileSourcesColumn } from "./profile/ProfileSourcesColumn";
import { ProfileTimelineColumn } from "./profile/ProfileTimelineColumn";

type ProfileTab = "facts" | "story" | "sources" | "hints";

function ProfileHero({
  person,
  activeTab,
  factCount,
  noteCount,
  hintCount,
  onSelectTab,
  onPhotoUpload,
  onEdit,
  onAddFact,
}: {
  person: Person;
  activeTab: ProfileTab;
  factCount: number;
  noteCount: number;
  hintCount: number;
  onSelectTab: (tab: ProfileTab) => void;
  onPhotoUpload: (file: File) => void;
  onEdit: () => void;
  onAddFact: () => void;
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
    <div className="border-b border-line bg-gradient-to-b from-line via-hover to-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-7 pb-0">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6">
          <div className="flex items-center gap-5">
            <div className="relative shrink-0">
              <Avatar
                person={person}
                size="xl"
                className="ring-4 ring-white shadow-md"
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink-muted shadow-sm hover:text-leaf cursor-pointer"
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
              {person.created_by === "agent" ? (
                <Badge tone="stone">
                  <Sparkles className="h-2.5 w-2.5" />
                  added by agent
                </Badge>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-ink-subtle" />
                  <strong>Born:</strong>{" "}
                  {person.birth_date
                    ? formatDate(person.birth_date)
                    : "Unknown"}
                </span>
                {person.death_date ? (
                  <span>
                    <strong>Died:</strong> {formatDate(person.death_date)}
                  </span>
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
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3.5 text-sm font-medium text-leaf-dark hover:bg-leaf-wash transition-colors shadow-2xs"
            >
              <GitFork className="h-4 w-4" />
              View in Tree
            </Link>
            <Button variant="outline" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button variant="primary" onClick={onAddFact}>
              <Plus className="h-4 w-4" />
              Add Fact
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto -mb-px">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={cn(
                  "inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer",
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
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      tab.leaf
                        ? "bg-leaf-wash text-leaf-dark"
                        : "bg-line-soft text-ink-muted",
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
    <div className="mx-auto max-w-3xl rounded-2xl border border-line bg-white p-8 shadow-2xs">
      <div className="flex items-center justify-between border-b border-line-soft pb-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-leaf" />
          <h2 className="text-xl font-bold tracking-tight text-ink">
            LifeStory of {fullName(person)}
          </h2>
        </div>
        <Button variant="outline" size="sm" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          Edit Bio
        </Button>
      </div>

      {person.bio ? (
        <p className="mt-5 text-[15px] leading-relaxed text-ink whitespace-pre-wrap [overflow-wrap:anywhere]">
          <LinkedText text={person.bio} />
        </p>
      ) : (
        <p className="mt-5 text-sm text-ink-subtle">No biography yet.</p>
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
  if (hints.length === 0) return <NoHints />;
  return (
    <div className="space-y-4">
      {hints.map((hint) => (
        <HintCard
          key={hint.id}
          factId={hint.id}
          fact={hint}
          notes={hint.notes}
          vitals={person}
        />
      ))}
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
  const { id } = useParams();
  const personId = Number(id);
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = (searchParams.get("tab") as ProfileTab) || "facts";
  const [selectedFactId, setSelectedFactId] = useState<number | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [factDialog, setFactDialog] = useState<FactWithNotes | "new" | null>(
    null,
  );
  const [noteDialog, setNoteDialog] = useState<Note | "new" | null>(null);
  const [relation, setRelation] = useState<RelationKind | null>(null);
  const validId = Number.isInteger(personId) && personId > 0;

  const {
    data: profile,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["person", personId],
    queryFn: () => api.getPerson(personId),
    enabled: validId,
  });

  const uploadPhotoMutation = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.set("photo", file);
      return api.updatePerson(personId, form);
    },
  });

  function setTab(tab: ProfileTab) {
    setSearchParams(tab === "facts" ? {} : { tab }, { replace: true });
  }

  if (!profile) {
    return (
      <ProfilePlaceholder
        isLoading={isLoading}
        error={isNotFound(error) ? null : error}
        onRetry={refetch}
      />
    );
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
        onAddFact={() => setFactDialog("new")}
      />

      <main className="mx-auto max-w-7xl px-4 sm:px-6 pt-6">
        {activeTab === "facts" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-5">
              <ProfileTimelineColumn
                person={profile.person}
                facts={confirmedFacts}
                selectedFactId={selectedFactId}
                onSelectFact={setSelectedFactId}
                onAddFact={() => setFactDialog("new")}
                onEditFact={setFactDialog}
              />
            </div>
            <div className="lg:col-span-4">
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
          <div className="mx-auto max-w-4xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-leaf" />
                <h2 className="text-lg font-bold tracking-tight text-ink">
                  All Linked Sources & Notes
                </h2>
                <Badge tone="stone">{profile.notes.length}</Badge>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setNoteDialog("new")}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Source / Note
              </Button>
            </div>
            <ProfileSourcesColumn
              notes={profile.notes}
              selectedFact={null}
              onAddNote={() => setNoteDialog("new")}
              onEditNote={setNoteDialog}
            />
          </div>
        ) : null}

        {activeTab === "hints" ? (
          <div className="mx-auto max-w-3xl">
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
