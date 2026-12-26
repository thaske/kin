import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { Link } from "react-router-dom";
import { api, type PersonProfile, type RelatedPerson } from "../../api";
import type { RelativeRole } from "../../components/AddRelativeDialog";
import { Avatar, Badge } from "../../components/ui/primitives";
import { formatDate, formatLifespan, fullName } from "../../lib/utils";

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
    <div className="group flex items-center gap-2.5 rounded-xl border border-transparent px-2 py-2 hover:border-[#E8E3D9] hover:bg-[#FAF9F6] transition-colors">
      <Link
        to={`/people/${person.id}`}
        className="flex items-center gap-2.5 min-w-0 flex-1"
      >
        <Avatar person={person} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-medium text-[#1C1917] truncate group-hover:text-[#2D6A4F]">
              {fullName(person)}
            </span>
            {badge ? <Badge tone="stone">{badge}</Badge> : null}
          </div>
          <div className="text-[11px] text-[#78716C] truncate">
            {subtitle ?? formatLifespan(person.birth_date, person.death_date)}
          </div>
        </div>
      </Link>

      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          className="rounded p-1 text-[#A8A29E] opacity-0 group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 transition-all cursor-pointer"
          title="Remove relationship"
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
  onAdd?: () => void;
}) {
  return (
    <div className="flex items-center justify-between mb-1">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
        {title}
      </h3>
      {onAdd ? (
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#2D6A4F] hover:underline cursor-pointer"
        >
          <Plus className="h-3 w-3" />
          Add
        </button>
      ) : null}
    </div>
  );
}

export function ProfileFamilyColumn({
  profile,
  onAddRelative,
}: {
  profile: PersonProfile;
  onAddRelative: (role: RelativeRole) => void;
}) {
  const qc = useQueryClient();
  const personId = profile.person.id;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["person", personId] });
    qc.invalidateQueries({ queryKey: ["tree"] });
  };

  const removeParent = useMutation({
    mutationFn: (parentId: number) => api.removeParent(personId, parentId),
    onSuccess: invalidate,
  });

  const removeChild = useMutation({
    mutationFn: (childId: number) => api.removeChild(personId, childId),
    onSuccess: invalidate,
  });

  const removePartner = useMutation({
    mutationFn: (partnershipId: number) =>
      api.removePartner(personId, partnershipId),
    onSuccess: invalidate,
  });

  return (
    <section className="rounded-2xl border border-[#E5E0D5] bg-white shadow-2xs overflow-hidden">
      <div className="border-b border-[#EFECE4] px-4 py-3">
        <h2 className="font-serif text-base font-semibold text-[#1C1917]">
          Family
        </h2>
        <p className="text-[11px] text-[#78716C]">
          Parents, spouses, children, and siblings
        </p>
      </div>

      <div className="p-4 space-y-5">
        {/* Parents */}
        <div>
          <FamilySectionHeader
            title={`Parents (${profile.parents.length})`}
            onAdd={() => onAddRelative("parent")}
          />
          {profile.parents.length === 0 ? (
            <p className="text-xs text-[#A8A29E] px-2 py-1">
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
                onRemove={() => removeParent.mutate(p.id)}
              />
            ))
          )}
        </div>

        {/* Siblings */}
        {profile.siblings.length > 0 ? (
          <div className="pt-3 border-t border-[#EFECE4]">
            <FamilySectionHeader
              title={`Siblings (${profile.siblings.length})`}
            />
            {profile.siblings.map((s) => (
              <FamilyMemberRow key={s.id} person={s} />
            ))}
          </div>
        ) : null}

        {/* Spouses / Partners */}
        <div className="pt-3 border-t border-[#EFECE4]">
          <FamilySectionHeader
            title={`Spouse & Partner (${profile.partners.length})`}
            onAdd={() => onAddRelative("partner")}
          />
          {profile.partners.length === 0 ? (
            <p className="text-xs text-[#A8A29E] px-2 py-1">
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
                    ? () => removePartner.mutate(p.partnership_id as number)
                    : undefined
                }
              />
            ))
          )}
        </div>

        {/* Children */}
        <div className="pt-3 border-t border-[#EFECE4]">
          <FamilySectionHeader
            title={`Children (${profile.children.length})`}
            onAdd={() => onAddRelative("child")}
          />
          {profile.children.length === 0 ? (
            <p className="text-xs text-[#A8A29E] px-2 py-1">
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
                onRemove={() => removeChild.mutate(c.id)}
              />
            ))
          )}
        </div>
      </div>
    </section>
  );
}
