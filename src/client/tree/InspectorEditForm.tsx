import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Calendar, Camera, Check } from "lucide-react";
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
  ErrorAlert,
  Select,
} from "../components/ui/primitives";

export function InspectorEditForm({
  person,
  onCancel,
  onSaved,
}: {
  person: Person;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [firstName, setFirstName] = useState(person.first_name);
  const [lastName, setLastName] = useState(person.last_name ?? "");
  const [birthDate, setBirthDate] = useState(person.birth_date ?? "");
  const [deathDate, setDeathDate] = useState(person.death_date ?? "");
  const [gender, setGender] = useState<Gender | "">(person.gender ?? "");
  const [bio, setBio] = useState(person.bio ?? "");
  const [photo, setPhoto] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
      return api.updatePerson(person.id, form);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["person", person.id] });
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["tree"] });
      onSaved();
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
    <form onSubmit={handleSubmit} className="divide-y divide-[#EFECE4]">
      {/* Hero-matched header */}
      <div className="p-5 bg-gradient-to-b from-[#FAF9F6] to-white space-y-4">
        <ErrorAlert message={error} />

        <div className="flex items-start gap-3.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="relative group shrink-0 rounded-full cursor-pointer"
            title="Change portrait photo"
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
                  ...person,
                  first_name: firstName || person.first_name,
                  last_name: lastName,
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

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <input
                required
                aria-label="First name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First"
                className="w-full rounded-lg border border-[#E5E0D5] bg-white px-2.5 py-1 text-base font-bold tracking-tight text-[#1C1917] placeholder:font-normal placeholder:text-[#A8A29E] focus:border-[#2D6A4F] focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/15"
              />
              <input
                aria-label="Last name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last"
                className="w-full rounded-lg border border-[#E5E0D5] bg-white px-2.5 py-1 text-base font-bold tracking-tight text-[#1C1917] placeholder:font-normal placeholder:text-[#A8A29E] focus:border-[#2D6A4F] focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/15"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs text-[#57534E]">
              <Calendar className="h-3.5 w-3.5 text-[#A8A29E] shrink-0" />
              <input
                aria-label="Birth date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                placeholder="Born (YYYY-MM-DD)"
                className="w-full rounded-md border border-[#E5E0D5] bg-white px-2 py-1 text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2D6A4F] focus:outline-none"
              />
              <span className="text-[#A8A29E]">–</span>
              <input
                aria-label="Death date"
                value={deathDate}
                onChange={(e) => setDeathDate(e.target.value)}
                placeholder="Died"
                className="w-full rounded-md border border-[#E5E0D5] bg-white px-2 py-1 text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#2D6A4F] focus:outline-none"
              />
            </div>

            <Select
              aria-label="Gender"
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender | "")}
              className="py-1 text-xs"
            >
              <option value="">Gender: Unspecified</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </Select>
          </div>
        </div>

        <textarea
          aria-label="Biography"
          rows={4}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Add a short biography..."
          className="w-full rounded-xl border border-[#E5E0D5] bg-white px-3 py-2.5 text-xs leading-relaxed text-[#292524] placeholder:text-[#A8A29E] focus:border-[#2D6A4F] focus:outline-none focus:ring-2 focus:ring-[#2D6A4F]/15 resize-y"
        />

        <div className="flex items-center gap-2">
          <Button
            type="submit"
            variant="primary"
            size="sm"
            className="flex-1 justify-center"
            disabled={mutation.isPending}
          >
            <Check className="h-3.5 w-3.5" />
            {mutation.isPending ? "Saving..." : "Save"}
          </Button>
          <Button variant="outline" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}
