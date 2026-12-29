import { useMutation } from "@tanstack/react-query";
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
  RelationshipEvidence,
  RelationshipNoteInput,
} from "../../../shared/types";
import { api } from "../../api";
import { PARENT_TYPE_OPTIONS } from "../../components/RelationshipTypes";
import { Dropdown } from "../../components/ui/Dropdown";
import { AddButton, Avatar, Remarks } from "../../components/ui/primitives";
import { relinkNotes, useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { formatLifespan, fullName } from "../../lib/utils";
import { ProfileSection } from "./ProfileSection";

/** Unlinking a relative drops the notes cited for the link, so undo puts them back. */
export function relationshipNoteForUndo(
  personId: number,
  relative: RelatedPerson,
  relation: RelationKind,
  note: RelationshipEvidence,
): RelationshipNoteInput {
  return {
    person_id: personId,
    relative_id: relative.id,
    relation,
    note_id: note.id,
    explanation: note.explanation,
  };
}

function FamilyMemberRow({
  person,
  relation,
  parentLink,
  subtitle,
  onRemove,
}: {
  person: RelatedPerson;
  /** Said only when it adds something, such as "adopted". */
  relation?: string;
  parentLink?: { parentId: number; childId: number };
  subtitle?: string;
  onRemove?: () => void;
}) {
  const changeType = useMutation({
    mutationFn: (link: {
      parentId: number;
      childId: number;
      type: ParentChildType;
    }) =>
      api.changeParentType(
        link.childId,
        link.parentId,
        person.relation_type as ParentChildType,
        link.type,
      ),
  });
  const remarks = [
    relation,
    subtitle ?? formatLifespan(person.birth_date, person.death_date),
    person.link_confidence,
  ];
  return (
    <div className="group -mx-2 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-lg px-2 py-1.5 hover:bg-hover">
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

      {parentLink ? (
        <Dropdown
          size="sm"
          label={`Relationship type with ${fullName(person)}`}
          className="col-start-1 row-start-2 ml-8.5 justify-self-start"
          disabled={changeType.isPending}
          value={
            changeType.isPending
              ? changeType.variables.type
              : (person.relation_type as ParentChildType)
          }
          options={PARENT_TYPE_OPTIONS}
          onChange={(type) => changeType.mutate({ ...parentLink, type })}
        />
      ) : null}

      {person.assessment && (
        <details className="col-span-2 mt-1 pl-8.5 text-xs leading-relaxed text-ink-soft">
          <summary className="cursor-pointer text-ink-muted hover:text-leaf">
            Evidence
          </summary>
          <p>{person.assessment}</p>
          {person.evidence?.map((note) => (
            <Link
              key={note.id}
              className="mt-1 block text-leaf hover:underline"
              to={`/inbox?tab=${note.category === "memory" ? "memory" : "source"}&note=${note.id}`}
            >
              {note.title || "View record"}
            </Link>
          ))}
        </details>
      )}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          disabled={changeType.isPending}
          className="col-start-2 row-start-1 rounded p-1 text-ink-faint reveal-on-hover hover:bg-danger-wash hover:text-danger cursor-pointer"
          title="Remove relationship"
          aria-label={`Remove relationship with ${fullName(person)}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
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
      await relinkNotes(relative.evidence ?? [], (note) =>
        api.linkNoteToRelationship(
          relationshipNoteForUndo(personId, relative, relation, note),
        ),
      );
    };

  const removeSibling = (s: RelatedPerson) =>
    removal.mutate({
      message: message(s),
      remove: () => api.removeSibling(personId, s.id),
      restore: restoreWithEvidence(s, "sibling", () =>
        api.addRelative(personId, {
          relation: "sibling",
          person_id: s.id,
          created_by: s.link_created_by ?? undefined,
        }),
      ),
    });

  const removeParent = (p: RelatedPerson) =>
    removal.mutate({
      message: message(p),
      remove: () => api.removeParent(personId, p.id),
      restore: restoreWithEvidence(p, "parent", () =>
        api.addRelative(personId, {
          relation: "parent",
          person_id: p.id,
          created_by: p.link_created_by ?? undefined,
          parent_type: p.relation_type as ParentChildType,
        }),
      ),
    });

  const removeChild = (c: RelatedPerson) =>
    removal.mutate({
      message: message(c),
      remove: () => api.removeChild(personId, c.id),
      restore: restoreWithEvidence(c, "child", () =>
        api.addRelative(personId, {
          relation: "child",
          person_id: c.id,
          created_by: c.link_created_by ?? undefined,
          parent_type: c.relation_type as ParentChildType,
        }),
      ),
    });

  const removePartner = (p: RelatedPerson, partnershipId: number) =>
    removal.mutate({
      message: message(p),
      remove: () => api.removePartner(personId, partnershipId),
      restore: restoreWithEvidence(p, "partner", () =>
        api.addRelative(personId, {
          relation: "partner",
          person_id: p.id,
          created_by: p.link_created_by ?? undefined,
          partnership_type: p.relation_type as PartnershipType,
          start_date: p.start_date ?? undefined,
          end_date: p.end_date ?? undefined,
        }),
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
              parentLink={{ parentId: p.id, childId: personId }}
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
            const isPartner = p.relation_type === "partner";
            const date =
              p.relation_type === "divorced" ? p.end_date : p.start_date;
            return (
              <FamilyMemberRow
                key={p.id}
                person={p}
                relation={date && !isPartner ? undefined : p.relation_type}
                subtitle={
                  date
                    ? `${isPartner ? "since" : p.relation_type} ${formatDate(date)}`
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
              parentLink={{ parentId: personId, childId: c.id }}
              onRemove={() => removeChild(c)}
            />
          ))}
        </FamilyGroup>
      </div>
    </ProfileSection>
  );
}
