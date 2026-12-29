import { useMutation } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatDate } from "../../shared/dates";
import type { Gender, Person } from "../../shared/types";
import { api } from "../api";
import { INLINE_ERROR } from "../lib/queryClient";
import { changedFields } from "../lib/utils";
import { DateInput, LifespanWarning } from "./DateInput";
import { FormActions } from "./FormActions";
import { Dropdown, type DropdownOption } from "./ui/Dropdown";
import {
  Avatar,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Textarea,
} from "./ui/primitives";

/** Creates a person, or edits `person` when given. */
function PersonForm({
  person,
  onCancel,
  onSaved,
}: {
  person?: Person;
  onCancel: () => void;
  onSaved: (saved: Person) => void;
}) {
  // `person` keeps up with live updates, while the fields do not.
  const [opened] = useState({
    first_name: person?.first_name ?? "",
    last_name: person?.last_name ?? "",
    birth_date: formatDate(person?.birth_date),
    death_date: formatDate(person?.death_date),
    gender: (person?.gender ?? "") as Gender | "",
    bio: person?.bio ?? "",
  });
  const [firstName, setFirstName] = useState(opened.first_name);
  const [lastName, setLastName] = useState(opened.last_name);
  const [birthDate, setBirthDate] = useState(opened.birth_date);
  const [deathDate, setDeathDate] = useState(opened.death_date);
  const [gender, setGender] = useState(opened.gender);
  const [bio, setBio] = useState(opened.bio);
  const [photo, setPhoto] = useState<File | null>(null);

  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () => {
      const fields = {
        first_name: firstName,
        last_name: lastName,
        birth_date: birthDate,
        death_date: deathDate,
        gender,
        bio,
      };
      const form = new FormData();
      for (const [name, value] of Object.entries(
        person ? changedFields(opened, fields) : fields,
      ))
        form.set(name, value);
      if (photo) form.set("photo", photo);
      return person
        ? api.updatePerson(person.id, form)
        : api.createPerson(form);
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate(undefined, { onSuccess: onSaved });
      }}
      className="space-y-3"
    >
      <ErrorAlert message={mutation.error?.message} />

      <div className="flex items-center gap-3">
        <PhotoPicker
          photo={photo}
          onPick={setPhoto}
          person={{
            id: person?.id ?? 0,
            first_name: firstName || "?",
            last_name: lastName,
            photo_path: person?.photo_path,
            gender: gender || null,
          }}
        />
        <div className="grid flex-1 grid-cols-2 gap-2.5">
          <Field label="First Name *">
            <Input
              required
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </Field>
          <Field label="Last Name">
            <Input
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </Field>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <Field label="Born">
          <DateInput value={birthDate} onChange={setBirthDate} />
        </Field>
        <Field label="Died">
          <DateInput value={deathDate} onChange={setDeathDate} />
        </Field>
      </div>

      <LifespanWarning born={birthDate} died={deathDate} />

      <Field label="Gender">
        <GenderSelect value={gender} onChange={setGender} />
      </Field>

      <Field label="Biography">
        <Textarea
          rows={4}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
        />
      </Field>

      <FormActions
        onCancel={onCancel}
        submitLabel={person ? "Save Changes" : "Create Person"}
        pending={mutation.isPending}
      />
    </form>
  );
}

export function PersonFormDialog({
  open,
  onClose,
  person,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  person?: Person;
  onSaved?: (saved: Person) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={person ? "Edit Profile" : "Add Person"}
    >
      <PersonForm
        person={person}
        onCancel={onClose}
        onSaved={(saved) => {
          onClose();
          onSaved?.(saved);
        }}
      />
    </Dialog>
  );
}

const GENDER_OPTIONS: readonly DropdownOption<Gender | "">[] = [
  { value: "", label: "Unspecified" },
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
];

export function GenderSelect({
  value,
  onChange,
}: {
  value: Gender | "";
  onChange: (value: Gender | "") => void;
}) {
  return (
    <Dropdown
      variant="field"
      label="Gender"
      value={value}
      options={GENDER_OPTIONS}
      onChange={onChange}
    />
  );
}

function PhotoPicker({
  person,
  photo,
  onPick,
}: {
  person: Parameters<typeof Avatar>[0]["person"];
  photo: File | null;
  onPick: (file: File) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  return (
    <>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="group relative shrink-0 cursor-pointer rounded-full"
        title="Choose a portrait photo"
      >
        {previewUrl ? (
          <img
            src={previewUrl}
            alt="Portrait preview"
            className="h-14 w-14 rounded-full border border-line object-cover"
          />
        ) : (
          <Avatar person={person} size="lg" />
        )}
        <span className="absolute -bottom-0.5 -right-0.5 rounded-full border border-line bg-surface p-1 text-ink-muted group-hover:text-leaf-dark">
          <Camera className="h-3 w-3" />
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file);
        }}
        className="hidden"
      />
    </>
  );
}
