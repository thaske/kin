import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { api, type ParentChildType, type PartnershipType } from "../api";
import { cn, fullName } from "../lib/utils";
import {
  Button,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Select,
} from "./ui/primitives";

export type RelativeRole = "parent" | "partner" | "child";

const ROLE_LABELS: Record<RelativeRole, string> = {
  parent: "Add Parent",
  partner: "Add Spouse / Partner",
  child: "Add Child",
};

export function AddRelativeDialog({
  open,
  onClose,
  personId,
  personName,
  role,
}: {
  open: boolean;
  onClose: () => void;
  personId: number;
  personName: string;
  role: RelativeRole;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [selectedId, setSelectedId] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [deathDate, setDeathDate] = useState("");
  const [pcType, setPcType] = useState<ParentChildType>("biological");
  const [partnerType, setPartnerType] = useState<PartnershipType>("married");
  const [startDate, setStartDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const { data: people = [] } = useQuery({
    queryKey: ["people"],
    queryFn: () => api.listPeople(),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setMode("new");
    setSelectedId("");
    setFirstName("");
    setLastName("");
    setBirthDate("");
    setDeathDate("");
    setPcType("biological");
    setPartnerType("married");
    setStartDate("");
    setError(null);
  }, [open]);

  const mutation = useMutation({
    mutationFn: async () => {
      let targetId: number;
      if (mode === "new") {
        const created = await api.createPerson({
          first_name: firstName,
          last_name: lastName || null,
          birth_date: birthDate || null,
          death_date: deathDate || null,
        });
        targetId = created.id;
      } else {
        targetId = Number(selectedId);
        if (!targetId) throw new Error("Please select an existing person.");
      }

      if (role === "parent") {
        await api.addParent(personId, targetId, pcType);
      } else if (role === "child") {
        await api.addChild(personId, targetId, pcType);
      } else {
        await api.addPartner(
          personId,
          targetId,
          partnerType,
          startDate || null,
        );
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tree"] });
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["person", personId] });
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  const candidates = people.filter((p) => p.id !== personId);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={ROLE_LABELS[role]}
      subtitle={`For ${personName}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorAlert message={error} />

        <div className="grid grid-cols-2 rounded-xl bg-[#EFECE4] p-1">
          {(["new", "existing"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={cn(
                "rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer",
                mode === m
                  ? "bg-white text-[#1C1917] shadow-2xs"
                  : "text-[#57534E] hover:text-[#1C1917]",
              )}
            >
              {m === "new" ? "Create New Person" : "Link Existing Person"}
            </button>
          ))}
        </div>

        {mode === "new" ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <Field label="First Name *">
                <Input
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                />
              </Field>
              <Field label="Last Name">
                <Input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last name"
                />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Birth Date" hint="YYYY-MM-DD">
                <Input
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  placeholder="e.g. 1952"
                />
              </Field>
              <Field label="Death Date" hint="Optional">
                <Input
                  value={deathDate}
                  onChange={(e) => setDeathDate(e.target.value)}
                  placeholder="Optional"
                />
              </Field>
            </div>
          </div>
        ) : (
          <Field label="Select Person">
            <Select
              required
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              <option value="">Choose a person...</option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {fullName(p)}
                  {p.birth_date ? ` (b. ${p.birth_date.slice(0, 4)})` : ""}
                </option>
              ))}
            </Select>
          </Field>
        )}

        {role === "partner" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Relationship Type">
              <Select
                value={partnerType}
                onChange={(e) =>
                  setPartnerType(e.target.value as PartnershipType)
                }
              >
                <option value="married">Married</option>
                <option value="partner">Partner</option>
              </Select>
            </Field>
            <Field label="Start / Marriage Date" hint="Optional">
              <Input
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                placeholder="e.g. 1976-08-14"
              />
            </Field>
          </div>
        ) : (
          <Field label="Relationship Type">
            <Select
              value={pcType}
              onChange={(e) => setPcType(e.target.value as ParentChildType)}
            >
              <option value="biological">Biological</option>
              <option value="adoptive">Adoptive</option>
              <option value="step">Step</option>
            </Select>
          </Field>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving..." : ROLE_LABELS[role]}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
