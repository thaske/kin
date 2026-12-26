import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { api, type Person } from "../api";
import {
  Button,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Textarea,
} from "./ui/primitives";

export function PersonFormDialog({
  open,
  onClose,
  person,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  person?: Person | null;
  onSaved?: (saved: Person) => void;
}) {
  const qc = useQueryClient();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [deathDate, setDeathDate] = useState("");
  const [bio, setBio] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFirstName(person?.first_name ?? "");
    setLastName(person?.last_name ?? "");
    setBirthDate(person?.birth_date ?? "");
    setDeathDate(person?.death_date ?? "");
    setBio(person?.bio ?? "");
    setPhoto(null);
    setError(null);
  }, [open, person]);

  const mutation = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.set("first_name", firstName);
      form.set("last_name", lastName);
      form.set("birth_date", birthDate);
      form.set("death_date", deathDate);
      form.set("bio", bio);
      if (photo) form.set("photo", photo);
      return person
        ? api.updatePerson(person.id, form)
        : api.createPerson(form);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["tree"] });
      if (person) {
        qc.invalidateQueries({ queryKey: ["person", person.id] });
      }
      onSaved?.(saved);
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    mutation.mutate();
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={person ? "Edit Profile" : "Add Person"}
      subtitle="Dates accept YYYY, YYYY-MM, or YYYY-MM-DD."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorAlert message={error} />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="First Name *">
            <Input
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g. Edmund"
            />
          </Field>
          <Field label="Last Name">
            <Input
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="e.g. Marlowski"
            />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Birth Date" hint="YYYY-MM-DD">
            <Input
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              placeholder="1921-03-14"
            />
          </Field>
          <Field label="Death Date" hint="Optional">
            <Input
              value={deathDate}
              onChange={(e) => setDeathDate(e.target.value)}
              placeholder="1998-11-02"
            />
          </Field>
        </div>

        <Field label="Biography">
          <Textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Brief life summary, occupations, places lived..."
          />
        </Field>

        <Field label="Portrait Photo" hint="PNG / JPG / WebP">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-[#57534E] file:mr-3 file:rounded-lg file:border file:border-[#DDD7CB] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#292524] hover:file:bg-[#F7F5F0]"
          />
        </Field>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={mutation.isPending}>
            {mutation.isPending
              ? "Saving..."
              : person
                ? "Save Changes"
                : "Create Person"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
