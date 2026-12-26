import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  Calendar,
  Camera,
  FileText,
  GitFork,
  Leaf,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { api, type Person } from "../api";
import { AddFactDialog } from "../components/AddFactDialog";
import { AddNoteDialog } from "../components/AddNoteDialog";
import {
  AddRelativeDialog,
  type RelativeRole,
} from "../components/AddRelativeDialog";
import { CommandSearch } from "../components/CommandSearch";
import { TopNavBar } from "../components/NavigationChrome";
import { PersonFormDialog } from "../components/PersonFormDialog";
import { Avatar, Badge, Button } from "../components/ui/primitives";
import { cn, formatDate, fullName } from "../lib/utils";
import { ProfileFamilyColumn } from "./profile/ProfileFamilyColumn";
import { ProfileHintsTab } from "./profile/ProfileHintsTab";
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
  }

  return (
    <div className="border-b border-[#E5E0D5] bg-gradient-to-b from-[#ECE7DC] via-[#F4F1EA] to-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 pt-7 pb-0">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6">
          <div className="flex items-center gap-5">
            <div className="relative group shrink-0">
              <Avatar
                person={person}
                size="xl"
                className="ring-4 ring-white shadow-md"
              />
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                title="Upload portrait photo"
              >
                <Camera className="h-5 w-5" />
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
              <h1 className="font-serif text-3xl sm:text-4xl font-bold text-[#1C1917] tracking-tight">
                {fullName(person)}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[#57534E]">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-[#78716C]" />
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
                <p className="mt-2 max-w-2xl text-sm text-[#44403C] line-clamp-2">
                  {person.bio}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              to={`/?focus=${person.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DDD7CB] bg-white px-3.5 text-sm font-medium text-[#1B4332] hover:bg-[#E6F4EC] transition-colors shadow-2xs"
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
                    ? "border-[#2D6A4F] text-[#1B4332]"
                    : "border-transparent text-[#57534E] hover:text-[#1C1917] hover:border-[#D6D0C4]",
                )}
              >
                {tab.leaf ? <Leaf className="h-4 w-4 text-[#2D6A4F]" /> : null}
                <span>{tab.label}</span>
                {tab.count !== undefined && tab.count > 0 ? (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      tab.leaf
                        ? "bg-[#E6F4EC] text-[#1B4332]"
                        : "bg-[#EFECE4] text-[#57534E]",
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

export function PersonProfilePage() {
  const { id } = useParams();
  const personId = Number(id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = (searchParams.get("tab") as ProfileTab) || "facts";
  const [selectedFactId, setSelectedFactId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addFactOpen, setAddFactOpen] = useState(false);
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [relativeRole, setRelativeRole] = useState<RelativeRole | null>(null);

  const {
    data: profile,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["person", personId],
    queryFn: () => api.getPerson(personId),
    enabled: Number.isInteger(personId) && personId > 0,
  });

  const uploadPhotoMutation = useMutation({
    mutationFn: async (file: File) => {
      const form = new FormData();
      form.set("photo", file);
      return api.updatePerson(personId, form);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["person", personId] });
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["tree"] });
    },
  });

  const deletePersonMutation = useMutation({
    mutationFn: () => api.deletePerson(personId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["tree"] });
      navigate("/people");
    },
  });

  function setTab(tab: ProfileTab) {
    setSearchParams(tab === "facts" ? {} : { tab }, { replace: true });
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#F7F5F0]">
        <TopNavBar onOpenSearch={() => setSearchOpen(true)} />
        <div className="mx-auto max-w-7xl px-6 py-16 text-center text-sm text-[#78716C]">
          Loading profile...
        </div>
      </div>
    );
  }

  if (isError || !profile) {
    return (
      <div className="min-h-screen bg-[#F7F5F0]">
        <TopNavBar onOpenSearch={() => setSearchOpen(true)} />
        <div className="mx-auto max-w-7xl px-6 py-16 text-center">
          <h1 className="font-serif text-2xl font-bold text-[#1C1917]">
            Person not found
          </h1>
          <Link
            to="/people"
            className="mt-4 inline-block text-sm font-medium text-[#2D6A4F] hover:underline"
          >
            ← Back to People
          </Link>
        </div>
      </div>
    );
  }

  const pendingHints = profile.facts.filter(
    (f) => f.created_by === "agent" && f.confidence === "proposed",
  );
  const confirmedFacts = profile.facts.filter(
    (f) => !(f.created_by === "agent" && f.confidence === "proposed"),
  );
  const selectedFact =
    confirmedFacts.find((f) => f.id === selectedFactId) ?? null;

  return (
    <div className="min-h-screen bg-[#F7F5F0] pb-16">
      <TopNavBar onOpenSearch={() => setSearchOpen(true)} />

      <ProfileHero
        person={profile.person}
        activeTab={activeTab}
        factCount={confirmedFacts.length}
        noteCount={profile.notes.length}
        hintCount={pendingHints.length}
        onSelectTab={setTab}
        onPhotoUpload={(file) => uploadPhotoMutation.mutate(file)}
        onEdit={() => setEditOpen(true)}
        onAddFact={() => setAddFactOpen(true)}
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
                onAddFact={() => setAddFactOpen(true)}
              />
            </div>
            <div className="lg:col-span-4">
              <ProfileSourcesColumn
                personId={profile.person.id}
                notes={profile.notes}
                selectedFact={selectedFact}
                onAddNote={() => setAddNoteOpen(true)}
              />
            </div>
            <div className="lg:col-span-3">
              <ProfileFamilyColumn
                profile={profile}
                onAddRelative={(role) => setRelativeRole(role)}
              />
            </div>
          </div>
        ) : null}

        {activeTab === "story" ? (
          <div className="mx-auto max-w-3xl rounded-2xl border border-[#E5E0D5] bg-white p-8 shadow-2xs">
            <div className="flex items-center justify-between border-b border-[#EFECE4] pb-4">
              <div className="flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-[#2D6A4F]" />
                <h2 className="font-serif text-2xl font-bold text-[#1C1917]">
                  LifeStory of {fullName(profile.person)}
                </h2>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setEditOpen(true)}
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Bio
              </Button>
            </div>

            {profile.person.bio ? (
              <p className="mt-5 font-serif text-lg leading-relaxed text-[#292524] whitespace-pre-wrap">
                {profile.person.bio}
              </p>
            ) : (
              <p className="mt-5 text-sm text-[#78716C]">
                No biography written yet. Click "Edit Bio" to add a narrative
                for {profile.person.first_name}.
              </p>
            )}

            <div className="mt-8 pt-6 border-t border-[#EFECE4] flex items-center justify-between">
              <span className="text-xs text-[#78716C]">
                Danger zone: deleting removes this person and their facts.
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
          </div>
        ) : null}

        {activeTab === "sources" ? (
          <div className="mx-auto max-w-4xl">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-[#2D6A4F]" />
                <h2 className="font-serif text-xl font-bold text-[#1C1917]">
                  All Linked Sources & Notes
                </h2>
                <Badge tone="stone">{profile.notes.length}</Badge>
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={() => setAddNoteOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" />
                Add Source / Note
              </Button>
            </div>
            <ProfileSourcesColumn
              personId={profile.person.id}
              notes={profile.notes}
              selectedFact={null}
              onAddNote={() => setAddNoteOpen(true)}
            />
          </div>
        ) : null}

        {activeTab === "hints" ? (
          <div className="mx-auto max-w-3xl">
            <ProfileHintsTab
              personId={profile.person.id}
              hints={pendingHints}
            />
          </div>
        ) : null}
      </main>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <PersonFormDialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        person={profile.person}
      />
      <AddFactDialog
        open={addFactOpen}
        onClose={() => setAddFactOpen(false)}
        personId={profile.person.id}
      />
      <AddNoteDialog
        open={addNoteOpen}
        onClose={() => setAddNoteOpen(false)}
        defaultPersonId={profile.person.id}
      />
      {relativeRole ? (
        <AddRelativeDialog
          open
          onClose={() => setRelativeRole(null)}
          personId={profile.person.id}
          personName={fullName(profile.person)}
          role={relativeRole}
        />
      ) : null}
    </div>
  );
}
