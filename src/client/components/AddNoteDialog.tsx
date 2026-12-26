import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { api, type NoteKind } from "../api";
import { cn, fullName } from "../lib/utils";
import {
  Button,
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Select,
  Textarea,
} from "./ui/primitives";

export function AddNoteDialog({
  open,
  onClose,
  defaultPersonId,
}: {
  open: boolean;
  onClose: () => void;
  defaultPersonId?: number;
}) {
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [source, setSource] = useState("");
  const [kind, setKind] = useState<NoteKind>("hearsay");
  const [file, setFile] = useState<File | null>(null);
  const [selectedPeople, setSelectedPeople] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);

  const { data: people = [] } = useQuery({
    queryKey: ["people"],
    queryFn: () => api.listPeople(),
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setBody("");
    setSource("");
    setKind("hearsay");
    setFile(null);
    setSelectedPeople(defaultPersonId ? [defaultPersonId] : []);
    setError(null);
  }, [open, defaultPersonId]);

  const mutation = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      if (title.trim()) form.set("title", title.trim());
      form.set("body", body);
      if (source.trim()) form.set("source", source.trim());
      form.set("kind", kind);
      if (file) form.set("file", file);
      for (const pid of selectedPeople) {
        form.append("person_ids", String(pid));
      }
      return api.createNote(form);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["notes"] });
      qc.invalidateQueries({ queryKey: ["tree"] });
      qc.invalidateQueries({ queryKey: ["people"] });
      for (const pid of selectedPeople) {
        qc.invalidateQueries({ queryKey: ["person", pid] });
      }
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  function togglePerson(id: number) {
    setSelectedPeople((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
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
      title="Capture Research Note"
      subtitle="Drop in family stories, census clues, clippings, or source documents."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorAlert message={error} />

        <Field label="Title" hint="Optional">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. 1940 US Census — Buffalo Ward 15"
          />
        </Field>

        <Field label="Note *">
          <Textarea
            required
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="What did you hear, read, or find?"
          />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Source Citation">
            <Input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="e.g. Phone call with Aunt Cora"
            />
          </Field>
          <Field label="Evidence Kind">
            <Select
              value={kind}
              onChange={(e) => setKind(e.target.value as NoteKind)}
            >
              <option value="hearsay">Hearsay</option>
              <option value="lead">Lead</option>
              <option value="evidence">Evidence</option>
            </Select>
          </Field>
        </div>

        <Field label="Attachment" hint="Photo, PDF, or clipping">
          <input
            type="file"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-xs text-[#57534E] file:mr-3 file:rounded-lg file:border file:border-[#DDD7CB] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#292524] hover:file:bg-[#F7F5F0]"
          />
        </Field>

        {people.length > 0 ? (
          <Field label="Tag People">
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
              {people.map((p) => {
                const active = selectedPeople.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => togglePerson(p.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer",
                      active
                        ? "border-[#2D6A4F] bg-[#E6F4EC] text-[#1B4332] font-medium"
                        : "border-[#DDD7CB] bg-white text-[#57534E] hover:bg-[#F7F5F0]",
                    )}
                  >
                    {fullName(p)}
                  </button>
                );
              })}
            </div>
          </Field>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={mutation.isPending}>
            {mutation.isPending ? "Saving..." : "Save Note"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
