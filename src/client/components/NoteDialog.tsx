import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { NOTE_CATEGORIES, type Note, type NoteKind } from "../../shared/types";
import { api } from "../api";
import { INLINE_ERROR } from "../lib/queryClient";
import { FormActions } from "./FormActions";
import { PersonPicker } from "./PersonSearch";
import {
  Dialog,
  ErrorAlert,
  Field,
  Input,
  Select,
  Textarea,
} from "./ui/primitives";

interface NoteFormProps {
  onClose: () => void;
  /** Edit this note instead of adding one. */
  note?: Note;
  defaultPersonId?: number;
}

export function NoteDialog({
  open,
  ...props
}: NoteFormProps & { open: boolean }) {
  return (
    <Dialog
      open={open}
      onClose={props.onClose}
      title={props.note ? "Edit Note" : "New Note"}
    >
      <NoteForm {...props} />
    </Dialog>
  );
}

function NoteForm({ onClose, note, defaultPersonId }: NoteFormProps) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [source, setSource] = useState(note?.source ?? "");
  const [kind, setKind] = useState<NoteKind>(note?.kind ?? "hearsay");
  const [category, setCategory] = useState<string>(note?.category ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [personIds, setPersonIds] = useState<number[]>(
    defaultPersonId ? [defaultPersonId] : [],
  );

  const mutation = useMutation<unknown>({
    meta: INLINE_ERROR,
    mutationFn: () => {
      const form = new FormData();
      form.set("title", title.trim());
      form.set("body", body);
      form.set("source", source.trim());
      form.set("kind", kind);
      if (category || note) form.set("category", category);
      for (const file of files) form.append("file", file);
      if (note) return api.updateNote(note.id, form);
      for (const id of personIds) form.append("person_ids", String(id));
      return api.createNote(form);
    },
    onSuccess: onClose,
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate();
      }}
      className="space-y-2.5"
    >
      <ErrorAlert message={mutation.error?.message} />

      <Field label="Title">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>

      <Field label="Note *" hint="Markdown supported">
        <Textarea
          required
          rows={note ? 8 : 4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <Field label="Source">
          <Input value={source} onChange={(e) => setSource(e.target.value)} />
        </Field>
        <Field label="Kind">
          <Select
            value={kind}
            onChange={(e) => setKind(e.target.value as NoteKind)}
          >
            <option value="hearsay">Hearsay</option>
            <option value="lead">Lead</option>
            <option value="evidence">Evidence</option>
          </Select>
        </Field>
        <Field label="Category">
          <Select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">None</option>
            {NOTE_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field
        label={note ? "Add attachments" : "Attachments"}
        hint="Images, PDF, TXT or MD. Up to 10 MB per file."
      >
        <input
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.gif,.webp,.avif,.pdf,.txt,.md"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          className="block w-full text-xs text-ink-muted file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink hover:file:bg-page"
        />
      </Field>
      {note ? null : (
        <Field label="People" group>
          <PersonPicker multiple value={personIds} onChange={setPersonIds} />
        </Field>
      )}

      <FormActions
        onCancel={onClose}
        submitLabel={note ? "Save Changes" : "Save Note"}
        pending={mutation.isPending}
      />
    </form>
  );
}
