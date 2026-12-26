import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { api, type Gender, type Person } from "../api";
import {
  Avatar,
  Button,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Select,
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [deathDate, setDeathDate] = useState("");
  const [gender, setGender] = useState<Gender | "">("");
  const [bio, setBio] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFirstName(person?.first_name ?? "");
    setLastName(person?.last_name ?? "");
    setBirthDate(person?.birth_date ?? "");
    setDeathDate(person?.death_date ?? "");
    setGender(person?.gender ?? "");
    setBio(person?.bio ?? "");
    setPhoto(null);
    setError(null);
  }, [open, person]);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const mutation = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.set("first_name", firstName);
      form.set("last_name", lastName);
      form.set("birth_date", birthDate);
      form.set("death_date", deathDate);
      form.set("gender", gender);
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

  function handlePhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) setPhoto(file);
  }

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
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        <ErrorAlert message={error} />

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="relative group shrink-0 rounded-full cursor-pointer"
            title="Upload portrait photo"
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Portrait preview"
                className="h-14 w-14 rounded-full object-cover border border-[#E5E0D5]"
              />
            ) : (
              <Avatar
                person={{
                  id: person?.id ?? 0,
                  first_name: firstName || person?.first_name || "?",
                  last_name: lastName || person?.last_name || null,
                  photo_path: person?.photo_path ?? null,
                  gender: gender || null,
                }}
                size="lg"
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 group-hover:opacity-100 transition-opacity">
              <Camera className="h-4 w-4" />
            </span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoPick}
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-2.5 flex-1">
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
          <Field label="Birth Date">
            <Input
              value={birthDate}
              onChange={(e) => setBirthDate(e.target.value)}
              placeholder="YYYY-MM-DD"
            />
          </Field>
          <Field label="Death Date">
            <Input
              value={deathDate}
              onChange={(e) => setDeathDate(e.target.value)}
              placeholder="YYYY-MM-DD"
            />
          </Field>
        </div>

        <Field label="Gender">
          <Select
            value={gender}
            onChange={(e) => setGender(e.target.value as Gender | "")}
          >
            <option value="">Unspecified</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </Select>
        </Field>

        <Field label="Biography">
          <Textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </Field>

        <div className="flex justify-end gap-1.5 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={mutation.isPending}
          >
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
