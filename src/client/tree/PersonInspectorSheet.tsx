import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  FileText,
  GitFork,
  Leaf,
  MapPin,
  Pencil,
  Plus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  api,
  type FactWithNotes,
  type PersonProfile,
  type RelatedPerson,
} from "../api";
import {
  AddRelativeDialog,
  type RelativeRole,
} from "../components/AddRelativeDialog";
import {
  Avatar,
  Badge,
  Button,
  LinkedText,
  Sheet,
  toneForValue,
} from "../components/ui/primitives";
import {
  formatDate,
  formatFactType,
  formatLifespan,
  fullName,
} from "../lib/utils";
import { InspectorEditForm } from "./InspectorEditForm";

function RelativeRow({
  person,
  subtitle,
  onFocus,
}: {
  person: RelatedPerson;
  subtitle?: string;
  onFocus: (id: number) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onFocus(person.id)}
      className="flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left hover:border-[#E5E0D5] hover:bg-[#FAF9F6] transition-colors cursor-pointer"
    >
      <Avatar person={person} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium text-[#1C1917] truncate">
          {fullName(person)}
        </div>
        <div className="text-[11px] text-[#78716C] truncate">
          {subtitle ?? formatLifespan(person.birth_date, person.death_date)}
        </div>
      </div>
    </button>
  );
}

function InspectorFamilySection({
  profile,
  onFocusPerson,
}: {
  profile: PersonProfile;
  onFocusPerson: (id: number) => void;
}) {
  const hasAny =
    profile.parents.length > 0 ||
    profile.partners.length > 0 ||
    profile.children.length > 0 ||
    profile.siblings.length > 0;

  return (
    <div className="p-5 space-y-4">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#78716C]">
        <Users className="h-3.5 w-3.5" />
        Immediate Family
      </div>

      {profile.parents.length > 0 ? (
        <div>
          <div className="text-[11px] font-medium text-[#78716C] mb-1">
            Parents
          </div>
          {profile.parents.map((p) => (
            <RelativeRow key={p.id} person={p} onFocus={onFocusPerson} />
          ))}
        </div>
      ) : null}

      {profile.partners.length > 0 ? (
        <div>
          <div className="text-[11px] font-medium text-[#78716C] mb-1">
            Spouse / Partner
          </div>
          {profile.partners.map((p) => (
            <RelativeRow
              key={p.id}
              person={p}
              subtitle={
                p.start_date
                  ? `${p.relation_type === "married" ? "m." : "partner"} ${formatDate(p.start_date)}`
                  : formatLifespan(p.birth_date, p.death_date)
              }
              onFocus={onFocusPerson}
            />
          ))}
        </div>
      ) : null}

      {profile.children.length > 0 ? (
        <div>
          <div className="text-[11px] font-medium text-[#78716C] mb-1">
            Children ({profile.children.length})
          </div>
          {profile.children.map((c) => (
            <RelativeRow key={c.id} person={c} onFocus={onFocusPerson} />
          ))}
        </div>
      ) : null}

      {profile.siblings.length > 0 ? (
        <div>
          <div className="text-[11px] font-medium text-[#78716C] mb-1">
            Siblings ({profile.siblings.length})
          </div>
          {profile.siblings.map((s) => (
            <RelativeRow key={s.id} person={s} onFocus={onFocusPerson} />
          ))}
        </div>
      ) : null}

      {!hasAny ? (
        <p className="text-xs text-[#78716C]">No family links yet.</p>
      ) : null}
    </div>
  );
}

function InspectorFactsSection({
  personId,
  facts,
}: {
  personId: number;
  facts: FactWithNotes[];
}) {
  return (
    <div className="p-5 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
          Key Facts ({facts.length})
        </span>
        <Link
          to={`/people/${personId}`}
          className="text-xs font-medium text-[#2D6A4F] hover:underline"
        >
          Timeline →
        </Link>
      </div>
      {facts.length === 0 ? (
        <p className="text-xs text-[#78716C]">No facts yet.</p>
      ) : (
        <div className="space-y-2">
          {facts.slice(0, 4).map((f) => (
            <div
              key={f.id}
              className="rounded-xl border border-[#EFECE4] bg-[#FAF9F6] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1C1917]">
                  {formatFactType(f.type)}
                </span>
                <Badge tone={toneForValue(f.confidence)}>{f.confidence}</Badge>
              </div>
              <p className="mt-1 text-xs text-[#44403C]">{f.value}</p>
              {f.date || f.place ? (
                <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-[#78716C]">
                  {f.date ? (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" />
                      {formatDate(f.date)}
                    </span>
                  ) : null}
                  {f.place ? (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3" />
                      {f.place}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function InspectorHero({
  profile,
  pendingHintsCount,
  isFocusPerson,
  onClose,
  onEdit,
  onAddRelative,
  onSetFocusTree,
}: {
  profile: PersonProfile;
  pendingHintsCount: number;
  isFocusPerson: boolean;
  onClose: () => void;
  onEdit: () => void;
  onAddRelative: (role: RelativeRole) => void;
  onSetFocusTree?: (id: number) => void;
}) {
  const lifespan = formatLifespan(
    profile.person.birth_date,
    profile.person.death_date,
  );

  return (
    <>
      <div className="p-5 bg-gradient-to-b from-[#FAF9F6] to-white">
        <div className="flex items-start gap-3.5">
          <Avatar person={profile.person} size="lg" />
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="text-xl font-bold tracking-tight text-[#1C1917] leading-tight">
              {fullName(profile.person)}
            </h2>
            {lifespan ? (
              <p className="mt-1 text-xs text-[#57534E]">{lifespan}</p>
            ) : null}
            {pendingHintsCount > 0 ? (
              <div className="mt-2">
                <Badge tone="leaf">
                  <Leaf className="h-3 w-3" />
                  {pendingHintsCount} hint{pendingHintsCount > 1 ? "s" : ""}
                </Badge>
              </div>
            ) : null}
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

        {profile.person.bio ? (
          <p className="mt-3 text-xs leading-relaxed text-[#44403C] [overflow-wrap:anywhere]">
            <LinkedText text={profile.person.bio} />
          </p>
        ) : null}

        <div className="mt-4 flex items-center gap-2">
          <Link
            to={`/people/${profile.person.id}`}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2D6A4F] px-3 py-2 text-xs font-medium text-white hover:bg-[#1B4332] transition-colors"
          >
            Open Full Profile
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
        </div>

        {onSetFocusTree && !isFocusPerson ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-2 w-full justify-center"
            onClick={() => onSetFocusTree(profile.person.id)}
          >
            <GitFork className="h-3.5 w-3.5 rotate-180" />
            Center tree on {profile.person.first_name}
          </Button>
        ) : null}
      </div>

      <div className="px-5 py-3.5 bg-[#FAF9F6]/60">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-2">
          Add relative
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="justify-center px-2"
            onClick={() => onAddRelative("parent")}
          >
            <UserPlus className="h-3 w-3" />
            Parent
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="justify-center px-2"
            onClick={() => onAddRelative("partner")}
          >
            <Plus className="h-3 w-3" />
            Partner
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="justify-center px-2"
            onClick={() => onAddRelative("child")}
          >
            <UserPlus className="h-3 w-3" />
            Child
          </Button>
        </div>
      </div>
    </>
  );
}

function InspectorBody({
  profile,
  confirmedFacts,
  pendingHintsCount,
  editing,
  isFocusPerson,
  onClose,
  onEdit,
  onCancelEdit,
  onFocusPerson,
  onSetFocusTree,
  onAddRelative,
}: {
  profile: PersonProfile;
  confirmedFacts: FactWithNotes[];
  pendingHintsCount: number;
  editing: boolean;
  isFocusPerson: boolean;
  onClose: () => void;
  onEdit: () => void;
  onCancelEdit: () => void;
  onFocusPerson: (id: number) => void;
  onSetFocusTree?: (id: number) => void;
  onAddRelative: (role: RelativeRole) => void;
}) {
  return (
    <div className="divide-y divide-[#EFECE4]">
      {editing ? (
        <InspectorEditForm
          key={profile.person.id}
          person={profile.person}
          onCancel={onCancelEdit}
          onSaved={onCancelEdit}
        />
      ) : (
        <InspectorHero
          profile={profile}
          pendingHintsCount={pendingHintsCount}
          isFocusPerson={isFocusPerson}
          onClose={onClose}
          onEdit={onEdit}
          onAddRelative={onAddRelative}
          onSetFocusTree={onSetFocusTree}
        />
      )}
      <InspectorFamilySection profile={profile} onFocusPerson={onFocusPerson} />
      <InspectorFactsSection
        personId={profile.person.id}
        facts={confirmedFacts}
      />
      <div className="px-5 py-3.5 flex items-center justify-between text-xs text-[#57534E]">
        <span className="inline-flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 text-[#78716C]" />
          {profile.notes.length} linked source note
          {profile.notes.length === 1 ? "" : "s"}
        </span>
        <Link
          to={`/people/${profile.person.id}?tab=sources`}
          className="font-medium text-[#2D6A4F] hover:underline"
        >
          View notes →
        </Link>
      </div>
    </div>
  );
}

export function PersonInspectorSheet({
  personId,
  focusPersonId,
  onClose,
  onFocusPerson,
  onSetFocusTree,
}: {
  personId: number | null;
  focusPersonId?: number | null;
  onClose: () => void;
  onFocusPerson: (id: number) => void;
  onSetFocusTree?: (id: number) => void;
}) {
  const [editingPersonId, setEditingPersonId] = useState<number | null>(null);
  const [relativeRole, setRelativeRole] = useState<RelativeRole | null>(null);

  const editing = personId !== null && editingPersonId === personId;

  const { data: profile, isLoading } = useQuery({
    queryKey: ["person", personId],
    queryFn: () => api.getPerson(personId as number),
    enabled: personId !== null,
  });

  const pendingHints =
    profile?.facts.filter(
      (f) => f.created_by === "agent" && f.confidence === "proposed",
    ) ?? [];
  const confirmedFacts =
    profile?.facts.filter(
      (f) => !(f.created_by === "agent" && f.confidence === "proposed"),
    ) ?? [];

  const sheetTitle = editing ? (
    <button
      type="button"
      onClick={() => setEditingPersonId(null)}
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1C1917] hover:text-[#2D6A4F] cursor-pointer"
    >
      <ArrowLeft className="h-4 w-4" />
      Edit Profile
    </button>
  ) : undefined;

  return (
    <>
      <Sheet open={personId !== null} onClose={onClose} title={sheetTitle}>
        {isLoading || !profile ? (
          <div className="flex items-center justify-between p-5 text-sm text-[#78716C]">
            <span>Loading profile...</span>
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
        ) : (
          <InspectorBody
            profile={profile}
            confirmedFacts={confirmedFacts}
            pendingHintsCount={pendingHints.length}
            editing={editing}
            isFocusPerson={focusPersonId === profile.person.id}
            onClose={onClose}
            onEdit={() => setEditingPersonId(personId)}
            onCancelEdit={() => setEditingPersonId(null)}
            onFocusPerson={onFocusPerson}
            onSetFocusTree={onSetFocusTree}
            onAddRelative={(role) => setRelativeRole(role)}
          />
        )}
      </Sheet>

      {profile && relativeRole ? (
        <AddRelativeDialog
          open
          onClose={() => setRelativeRole(null)}
          personId={profile.person.id}
          personName={fullName(profile.person)}
          role={relativeRole}
        />
      ) : null}
    </>
  );
}
