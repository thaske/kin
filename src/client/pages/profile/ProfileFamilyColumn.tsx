import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "../../../shared/dates";
import type {
  ParentChildType,
  PartnershipType,
  PersonProfile,
  RelatedPerson,
  RelationKind,
} from "../../../shared/types";
import { api } from "../../api";
import { AddButton, Avatar, Remarks } from "../../components/ui/primitives";
import { useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { formatLifespan, fullName } from "../../lib/utils";
import { ProfileSection } from "./ProfileSection";
import {
  RelationshipSources,
  relationshipNoteForUndo,
} from "./RelationshipSources";

function FamilyMemberRow({
  personId,
  kind,
  person,
  relation,
  subtitle,
  onRemove,
}: {
  personId: number;
  kind: RelationKind;
  person: RelatedPerson;
  /** Said only when it adds something, such as "adopted". */
  relation?: string;
  subtitle?: string;
  onRemove?: () => void;
}) {
  const remarks = [
    relation,
    subtitle ?? formatLifespan(person.birth_date, person.death_date),
    person.link_created_by === "agent" ? "linked by agent" : null,
  ];
  return (
    <>
      <div className="group -mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-hover">
        <Link
          to={`/people/${person.slug}`}
          className="flex items-center gap-2.5 min-w-0 flex-1"
        >
          <Avatar person={person} size="sm" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium text-ink truncate group-hover:text-leaf">
              {fullName(person)}
            </div>
            <Remarks items={remarks} />
          </div>
        </Link>

        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            className="rounded p-1 text-ink-faint reveal-on-hover hover:bg-danger-wash hover:text-danger cursor-pointer"
            title="Remove relationship"
            aria-label={`Remove relationship with ${fullName(person)}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      {onRemove ? (
        <RelationshipSources
          personId={personId}
          relative={person}
          relation={kind}
        />
      ) : null}
    </>
  );
}

function FamilyGroup({
  title,
  empty,
  onAdd,
  children,
}: {
  title: string;
  empty: string;
  onAdd: () => void;
  children: ReactNode[];
}) {
  return (
    <div>
      <div className="mb-1 flex h-6 items-center justify-between">
        <h3 className="text-xs text-ink-subtle">
          {title} ({children.length})
        </h3>
        <AddButton label="Add" onClick={onAdd} />
      </div>
      {children.length === 0 ? (
        <p className="text-xs text-ink-subtle">{empty}</p>
      ) : (
        children
      )}
    </div>
  );
}

export function ProfileFamilyColumn({
  profile,
  onAddRelative,
}: {
  profile: PersonProfile;
  onAddRelative: (relation: RelationKind) => void;
}) {
  const personId = profile.person.id;
  const removal = useUndoableRemoval();
  const message = (p: RelatedPerson) => `Unlinked ${fullName(p)}`;
  const restoreWithEvidence =
    (
      relative: RelatedPerson,
      relation: RelationKind,
      restore: () => Promise<unknown>,
    ) =>
    async () => {
      await restore();
      for (const note of relative.evidence ?? []) {
        await api.linkNoteToRelationship(
          relationshipNoteForUndo({ personId, relative, relation }, note),
        );
      }
    };

  const removeSibling = (s: RelatedPerson) =>
    removal.mutate({
      message: message(s),
      remove: () => api.removeSibling(personId, s.id),
      restore: restoreWithEvidence(s, "sibling", () =>
        api.addRelative(personId, { relation: "sibling", person_id: s.id }),
      ),
    });

  const removeParent = (p: RelatedPerson) =>
    removal.mutate({
      message: message(p),
      remove: () => api.removeParent(personId, p.id),
      restore: restoreWithEvidence(p, "parent", () =>
        api.addParent(personId, p.id, p.relation_type as ParentChildType),
      ),
    });

  const removeChild = (c: RelatedPerson) =>
    removal.mutate({
      message: message(c),
      remove: () => api.removeChild(personId, c.id),
      restore: restoreWithEvidence(c, "child", () =>
        api.addChild(personId, c.id, c.relation_type as ParentChildType),
      ),
    });

  const removePartner = (p: RelatedPerson, partnershipId: number) =>
    removal.mutate({
      message: message(p),
      remove: () => api.removePartner(personId, partnershipId),
      restore: restoreWithEvidence(p, "partner", () =>
        api.addPartner(
          personId,
          p.id,
          p.relation_type as PartnershipType,
          p.start_date,
          p.end_date,
        ),
      ),
    });

  return (
    <ProfileSection title="Family">
      <div className="space-y-5">
        <FamilyGroup
          title="Parents"
          empty="No parents linked"
          onAdd={() => onAddRelative("parent")}
        >
          {profile.parents.map((p) => (
            <FamilyMemberRow
              key={p.id}
              person={p}
              personId={personId}
              kind="parent"
              relation={p.relation_type}
              onRemove={() => removeParent(p)}
            />
          ))}
        </FamilyGroup>

        <FamilyGroup
          title="Siblings"
          empty="No siblings linked"
          onAdd={() => onAddRelative("sibling")}
        >
          {profile.siblings.map((s) => (
            <FamilyMemberRow
              key={s.id}
              person={s}
              personId={personId}
              kind="sibling"
              relation={s.link_created_by ? "direct link" : "shared parent"}
              onRemove={s.link_created_by ? () => removeSibling(s) : undefined}
            />
          ))}
        </FamilyGroup>

        <FamilyGroup
          title="Spouse & Partner"
          empty="No spouse or partner linked"
          onAdd={() => onAddRelative("partner")}
        >
          {profile.partners.map((p) => {
            const marriedOn = p.relation_type === "married" && p.start_date;
            return (
              <FamilyMemberRow
                key={p.id}
                person={p}
                personId={personId}
                kind="partner"
                relation={marriedOn ? undefined : p.relation_type}
                subtitle={
                  p.start_date
                    ? `${marriedOn ? "married" : "since"} ${formatDate(p.start_date)}`
                    : undefined
                }
                onRemove={
                  p.partnership_id
                    ? () => removePartner(p, p.partnership_id as number)
                    : undefined
                }
              />
            );
          })}
        </FamilyGroup>

        <FamilyGroup
          title="Children"
          empty="No children linked"
          onAdd={() => onAddRelative("child")}
        >
          {profile.children.map((c) => (
            <FamilyMemberRow
              key={c.id}
              person={c}
              personId={personId}
              kind="child"
              relation={c.relation_type}
              onRemove={() => removeChild(c)}
            />
          ))}
        </FamilyGroup>
      </div>
    </ProfileSection>
  );
}
