import { Plus, Sparkles, X } from "lucide-react";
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
import { Avatar, Badge } from "../../components/ui/primitives";
import { useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { formatLifespan, fullName } from "../../lib/utils";

function FamilyMemberRow({
  person,
  subtitle,
  badge,
  onRemove,
}: {
  person: RelatedPerson;
  subtitle?: string;
  badge?: string;
  onRemove?: () => void;
}) {
  return (
    <div className="group flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-2 hover:border-line hover:bg-panel transition-colors">
      <Link
        to={`/people/${person.id}`}
        className="flex items-center gap-2.5 min-w-0 flex-1"
      >
        <Avatar person={person} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium text-ink truncate group-hover:text-leaf">
              {fullName(person)}
            </span>
            {badge ? <Badge tone="stone">{badge}</Badge> : null}
            {person.link_created_by === "agent" ? (
              <Badge tone="stone">
                <Sparkles className="h-2.5 w-2.5" />
                agent
              </Badge>
            ) : null}
          </div>
          <div className="text-[11px] text-ink-subtle truncate">
            {subtitle ?? formatLifespan(person.birth_date, person.death_date)}
          </div>
        </div>
      </Link>

      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          className="rounded p-1 text-ink-faint reveal-on-hover hover:bg-red-50 hover:text-red-600 cursor-pointer"
          title="Remove relationship"
          aria-label={`Remove relationship with ${fullName(person)}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}

function FamilySectionHeader({
  title,
  onAdd,
}: {
  title: string;
  onAdd: () => void;
}) {
  return (
    <div className="flex items-center justify-between mb-1">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
        {title}
      </h3>
      <button
        type="button"
        onClick={onAdd}
        className="inline-flex items-center gap-0.5 text-[11px] font-medium text-leaf hover:underline cursor-pointer"
      >
        <Plus className="h-3 w-3" />
        Add
      </button>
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

  const removeParent = (p: RelatedPerson) =>
    removal.mutate({
      message: message(p),
      remove: () => api.removeParent(personId, p.id),
      restore: () =>
        api.addParent(personId, p.id, p.relation_type as ParentChildType),
    });

  const removeChild = (c: RelatedPerson) =>
    removal.mutate({
      message: message(c),
      remove: () => api.removeChild(personId, c.id),
      restore: () =>
        api.addChild(personId, c.id, c.relation_type as ParentChildType),
    });

  const removePartner = (p: RelatedPerson, partnershipId: number) =>
    removal.mutate({
      message: message(p),
      remove: () => api.removePartner(personId, partnershipId),
      restore: () =>
        api.addPartner(
          personId,
          p.id,
          p.relation_type as PartnershipType,
          p.start_date,
          p.end_date,
        ),
    });

  return (
    <section className="rounded-2xl border border-line bg-white shadow-2xs overflow-hidden">
      <div className="border-b border-line-soft px-4 py-3">
        <h2 className="text-sm font-semibold text-ink">Family</h2>
      </div>

      <div className="p-4 space-y-5">
        {/* Parents */}
        <div>
          <FamilySectionHeader
            title={`Parents (${profile.parents.length})`}
            onAdd={() => onAddRelative("parent")}
          />
          {profile.parents.length === 0 ? (
            <p className="text-xs text-ink-faint px-2 py-1">
              No parents linked
            </p>
          ) : (
            profile.parents.map((p) => (
              <FamilyMemberRow
                key={p.id}
                person={p}
                badge={
                  p.relation_type !== "biological" ? p.relation_type : undefined
                }
                onRemove={() => removeParent(p)}
              />
            ))
          )}
        </div>

        {/* Siblings */}
        <div className="pt-3 border-t border-line-soft">
          <FamilySectionHeader
            title={`Siblings (${profile.siblings.length})`}
            onAdd={() => onAddRelative("sibling")}
          />
          {profile.siblings.length === 0 ? (
            <p className="text-xs text-ink-faint px-2 py-1">
              No siblings linked
            </p>
          ) : (
            profile.siblings.map((s) => (
              <FamilyMemberRow key={s.id} person={s} />
            ))
          )}
        </div>

        {/* Spouses / Partners */}
        <div className="pt-3 border-t border-line-soft">
          <FamilySectionHeader
            title={`Spouse & Partner (${profile.partners.length})`}
            onAdd={() => onAddRelative("partner")}
          />
          {profile.partners.length === 0 ? (
            <p className="text-xs text-ink-faint px-2 py-1">
              No spouse or partner linked
            </p>
          ) : (
            profile.partners.map((p) => (
              <FamilyMemberRow
                key={p.id}
                person={p}
                badge={p.relation_type}
                subtitle={
                  p.start_date
                    ? `${p.relation_type === "married" ? "Married" : "Since"} ${formatDate(p.start_date)}`
                    : formatLifespan(p.birth_date, p.death_date)
                }
                onRemove={
                  p.partnership_id
                    ? () => removePartner(p, p.partnership_id as number)
                    : undefined
                }
              />
            ))
          )}
        </div>

        {/* Children */}
        <div className="pt-3 border-t border-line-soft">
          <FamilySectionHeader
            title={`Children (${profile.children.length})`}
            onAdd={() => onAddRelative("child")}
          />
          {profile.children.length === 0 ? (
            <p className="text-xs text-ink-faint px-2 py-1">
              No children linked
            </p>
          ) : (
            profile.children.map((c) => (
              <FamilyMemberRow
                key={c.id}
                person={c}
                badge={
                  c.relation_type !== "biological" ? c.relation_type : undefined
                }
                onRemove={() => removeChild(c)}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}
