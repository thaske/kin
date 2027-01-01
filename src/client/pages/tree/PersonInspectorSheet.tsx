import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  ChevronDown,
  GitFork,
  Link2,
  Pencil,
  UserPlus,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type {
  FactWithNotes,
  PersonProfile,
  RelationKind,
  TreeData,
} from "../../../shared/types";
import { api } from "../../api";
import { AddRelativeDialog } from "../../components/AddRelativeDialog";
import { FactDialog } from "../../components/FactDialog";
import { PersonFormDialog } from "../../components/PersonForm";
import {
  Avatar,
  Button,
  LinkedText,
  LoadError,
  Sheet,
} from "../../components/ui/primitives";
import {
  buildLifeStory,
  findGaps,
  getAliases,
  type ProfileGap,
} from "../../lib/lifeEvents";
import { describeRelationship } from "../../lib/relationship";
import { buildTreeGraph } from "../../lib/treeGraph";
import { treePath } from "../../lib/trees";
import { formatLifespan, fullName } from "../../lib/utils";
import { InspectorFamily } from "./InspectorFamily";
import { InspectorGaps, InspectorLife } from "./InspectorSections";

const RELATIONS: Array<{ relation: RelationKind; label: string }> = [
  { relation: "parent", label: "Parent" },
  { relation: "partner", label: "Partner" },
  { relation: "child", label: "Child" },
  { relation: "sibling", label: "Sibling" },
];

function AddRelativeMenu({
  onAdd,
}: {
  onAdd: (relation: RelationKind) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape closes just the menu, not the panel around it.
      e.stopPropagation();
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <Button
        ref={toggleRef}
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <UserPlus className="h-3.5 w-3.5" />
        Add relative
        <ChevronDown className="h-3 w-3 text-ink-subtle" />
      </Button>
      {open ? (
        <div className="absolute left-0 top-full z-10 mt-1 w-full rounded-xl border border-line-strong/80 bg-float p-1 float-depth">
          {RELATIONS.map(({ relation, label }) => (
            <button
              key={relation}
              type="button"
              onClick={() => {
                setOpen(false);
                onAdd(relation);
              }}
              className="block w-full cursor-pointer rounded-lg px-2.5 py-1.5 text-left text-xs text-ink hover:bg-hover"
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** How this person relates to the user, or a way to say "This is me". */
function InspectorRelationship({
  person,
  treeData,
}: {
  person: PersonProfile["person"];
  treeData: TreeData;
}) {
  const selfId = treeData.self_id;
  const setSelf = useMutation({ mutationFn: api.setSelf });
  const relationship = useMemo(
    () =>
      selfId === null
        ? null
        : describeRelationship(buildTreeGraph(treeData), selfId, person.id),
    [treeData, selfId, person.id],
  );
  const linkClass =
    "cursor-pointer text-xs font-medium text-leaf hover:underline disabled:opacity-50";

  if (selfId === null) {
    if (person.death_date) return null;
    return (
      <button
        type="button"
        className={`mt-1 block ${linkClass}`}
        title="Show how everyone is related to you, and start the tree here"
        disabled={setSelf.isPending}
        onClick={() => setSelf.mutate(person.id)}
      >
        This is me
      </button>
    );
  }
  if (selfId === person.id) {
    return (
      <p className="mt-1 flex items-baseline gap-2 text-sm font-medium text-leaf-dark">
        This is you
        <button
          type="button"
          className={linkClass}
          disabled={setSelf.isPending}
          onClick={() => setSelf.mutate(null)}
        >
          Not me
        </button>
      </p>
    );
  }
  return relationship ? (
    <p className="mt-1 text-sm font-medium text-leaf-dark">
      Your {relationship}
    </p>
  ) : (
    <p className="mt-1 text-xs text-ink-subtle">
      No close link to you in this tree
    </p>
  );
}

function InspectorIdentity({
  profile,
  treeData,
  isFocusPerson,
  occurrenceCount,
  onJumpToNextOccurrence,
  onClose,
  onEdit,
  onAddRelative,
  onSetFocusTree,
}: {
  profile: PersonProfile;
  treeData: TreeData;
  isFocusPerson: boolean;
  occurrenceCount: number;
  onJumpToNextOccurrence?: () => void;
  onClose: () => void;
  onEdit: () => void;
  onAddRelative: (relation: RelationKind) => void;
  onSetFocusTree: (id: number) => void;
}) {
  const { person } = profile;
  const lifespan = formatLifespan(person.birth_date, person.death_date);
  const aliases = getAliases(profile);

  return (
    <div className="p-5">
      <div className="flex items-start gap-3.5">
        <Avatar person={person} size="lg" />
        <div className="min-w-0 flex-1 pt-0.5 [overflow-wrap:anywhere]">
          <h2 className="text-xl font-bold leading-tight tracking-tight text-ink">
            {fullName(person)}
          </h2>
          <InspectorRelationship person={person} treeData={treeData} />
          {lifespan ? (
            <p className="mt-1 text-xs text-ink-muted">{lifespan}</p>
          ) : null}
          {aliases.length > 0 ? (
            <p className="mt-0.5 text-xs text-ink-subtle">
              Also known as {aliases.join(", ")}
            </p>
          ) : null}
          {occurrenceCount > 1 ? (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
              <Link2 className="h-3 w-3 shrink-0 text-ink-subtle" />
              <span>Appears {occurrenceCount} times in this view</span>
              {onJumpToNextOccurrence ? (
                <button
                  type="button"
                  aria-label="Jump to next occurrence"
                  onClick={onJumpToNextOccurrence}
                  className="hidden cursor-pointer font-medium text-leaf hover:underline md:inline"
                >
                  Next
                </button>
              ) : null}
            </p>
          ) : null}
          <Link
            to={treePath(`/people/${person.slug}`)}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-leaf hover:underline"
          >
            Open full profile
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mr-1.5 -mt-1 shrink-0"
          onClick={onClose}
          aria-label="Close panel"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      {person.bio ? (
        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft [overflow-wrap:anywhere]">
          <LinkedText text={person.bio} />
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <Button size="sm" onClick={onEdit}>
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </Button>
        <AddRelativeMenu onAdd={onAddRelative} />
        {isFocusPerson ? null : (
          <Button
            size="sm"
            title={`Draw the tree around ${person.first_name}`}
            onClick={() => onSetFocusTree(person.id)}
          >
            <GitFork className="h-3.5 w-3.5 rotate-180" />
            Center tree
          </Button>
        )}
      </div>
    </div>
  );
}

type InspectorDialog =
  | { kind: "edit" }
  | { kind: "relative"; relation: RelationKind }
  | { kind: "fact"; fact?: FactWithNotes };

function InspectorDialogs({
  profile,
  dialog,
  onClose,
}: {
  profile: PersonProfile;
  dialog: InspectorDialog | null;
  onClose: () => void;
}) {
  switch (dialog?.kind) {
    case "edit":
      return (
        <PersonFormDialog open onClose={onClose} person={profile.person} />
      );
    case "relative":
      return (
        <AddRelativeDialog
          profile={profile}
          relation={dialog.relation}
          onClose={onClose}
        />
      );
    case "fact":
      return (
        <FactDialog
          open
          onClose={onClose}
          personId={profile.person.id}
          fact={dialog.fact}
        />
      );
    default:
      return null;
  }
}

/** Everything about one person that the tree itself does not show. */
function InspectorBody({
  profile,
  treeData,
  isFocusPerson,
  occurrenceCount,
  onJumpToNextOccurrence,
  onClose,
  onSelectPerson,
  onSetFocusTree,
}: {
  profile: PersonProfile;
  treeData: TreeData;
  isFocusPerson: boolean;
  occurrenceCount: number;
  onJumpToNextOccurrence?: () => void;
  onClose: () => void;
  onSelectPerson: (id: number) => void;
  onSetFocusTree: (id: number) => void;
}) {
  const [dialog, setDialog] = useState<InspectorDialog | null>(null);
  const onEdit = () => setDialog({ kind: "edit" });
  const addRelative = (relation: RelationKind) =>
    setDialog({ kind: "relative", relation });
  const fillGap = (gap: ProfileGap) =>
    gap === "birth" || gap === "death" ? onEdit() : addRelative("parent");

  return (
    <>
      <div className="divide-y divide-line-soft">
        <InspectorIdentity
          profile={profile}
          treeData={treeData}
          isFocusPerson={isFocusPerson}
          occurrenceCount={occurrenceCount}
          onJumpToNextOccurrence={onJumpToNextOccurrence}
          onClose={onClose}
          onEdit={onEdit}
          onAddRelative={addRelative}
          onSetFocusTree={onSetFocusTree}
        />
        <InspectorFamily profile={profile} onOpenPerson={onSelectPerson} />
        <InspectorLife
          story={buildLifeStory(profile)}
          onAddFact={() => setDialog({ kind: "fact" })}
          onEditFact={(fact) => setDialog({ kind: "fact", fact })}
          onEditPerson={onEdit}
          onOpenPerson={onSelectPerson}
        />
        <InspectorGaps
          gaps={findGaps(profile, new Date().getFullYear())}
          person={profile.person}
          onFill={fillGap}
        />
      </div>
      <InspectorDialogs
        profile={profile}
        dialog={dialog}
        onClose={() => setDialog(null)}
      />
    </>
  );
}

export function PersonInspectorSheet({
  treeData,
  personId,
  focusPersonId,
  occurrenceCount = 0,
  onJumpToNextOccurrence,
  onClose,
  onSelectPerson,
  onSetFocusTree,
}: {
  treeData: TreeData | undefined;
  personId: number | null;
  focusPersonId: number | null;
  occurrenceCount?: number;
  onJumpToNextOccurrence?: () => void;
  onClose: () => void;
  onSelectPerson: (id: number) => void;
  onSetFocusTree: (id: number) => void;
}) {
  const {
    data: profile,
    error,
    refetch,
  } = useQuery({
    queryKey: ["person", personId],
    queryFn: () => api.getPerson(personId as number),
    enabled: personId !== null,
  });

  function renderContent() {
    if (!profile || !treeData) {
      return (
        <div className="flex items-start justify-between p-5 text-sm text-ink-subtle">
          {error ? (
            <LoadError error={error} onRetry={refetch} />
          ) : (
            <span>Loading profile...</span>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="-mr-1.5"
            onClick={onClose}
            aria-label="Close panel"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      );
    }
    return (
      <InspectorBody
        key={profile.person.id}
        profile={profile}
        treeData={treeData}
        isFocusPerson={focusPersonId === profile.person.id}
        occurrenceCount={occurrenceCount}
        onJumpToNextOccurrence={onJumpToNextOccurrence}
        onClose={onClose}
        onSelectPerson={onSelectPerson}
        onSetFocusTree={onSetFocusTree}
      />
    );
  }

  return (
    // Keyed so that each person starts scrolled to the top.
    <Sheet key={personId} open={personId !== null} onClose={onClose}>
      {renderContent()}
    </Sheet>
  );
}
