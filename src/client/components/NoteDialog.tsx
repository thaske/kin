import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NOTE_CATEGORIES, type Note } from "../../shared/types";
import { api } from "../api";
import { INLINE_ERROR } from "../lib/queryClient";
import { changedFields } from "../lib/utils";
import { FormActions } from "./FormActions";
import { PersonPicker } from "./PersonSearch";
import { Dropdown, type DropdownOption } from "./ui/Dropdown";
import { Dialog, ErrorAlert, Field, Input, Textarea } from "./ui/primitives";

const NOTE_TYPE_OPTIONS: readonly DropdownOption[] = [
  { value: "", label: "None" },
  ...NOTE_CATEGORIES.map((value) => ({
    value,
    label: value[0].toUpperCase() + value.slice(1),
  })),
];

interface NoteFormProps {
  onClose: () => void;
  onSaved?: (note: Note) => void;
  /** Edit this note instead of adding one. */
  note?: Note;
  defaultPersonId?: number;
  defaultCategory?: "source" | "memory";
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

/** The fields as the form shows them; all blank for a new note. */
function openedFields(note?: Note) {
  return {
    title: note?.title ?? "",
    body: note?.body ?? "",
    source: note?.source ?? "",
    category: (note?.category ?? "") as string,
  };
}

function NoteForm({
  onClose,
  onSaved,
  note,
  defaultPersonId,
  defaultCategory,
}: NoteFormProps) {
  const opened = openedFields(note);
  const [title, setTitle] = useState(opened.title);
  const [body, setBody] = useState(opened.body);
  const [source, setSource] = useState(opened.source);
  const [category, setCategory] = useState(
    opened.category || (defaultCategory ?? ""),
  );
  const [files, setFiles] = useState<File[]>([]);
  const [personIds, setPersonIds] = useState<number[]>(
    defaultPersonId ? [defaultPersonId] : [],
  );

  const [citation, setCitation] = useState<Record<string, string | null>>();
  const mutation = useMutation<Note>({
    meta: INLINE_ERROR,
    mutationFn: () => {
      const form = new FormData();
      const fields = {
        title: title.trim(),
        body,
        source: source.trim(),
        category,
      };
      for (const [name, value] of Object.entries(changedFields(opened, fields)))
        form.set(name, value);
      appendCitation(form, category, citation, Boolean(note));
      for (const file of files) form.append("file", file);
      if (note) return api.updateNote(note.id, form);
      for (const id of personIds) form.append("person_ids", String(id));
      return api.createNote(form);
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        // Skipped once cancelled, when another form may already be open.
        mutation.mutate(undefined, {
          onSuccess: (saved) => {
            onClose();
            onSaved?.(saved);
          },
        });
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

      <Field label="Source">
        <Input value={source} onChange={(e) => setSource(e.target.value)} />
      </Field>

      <Field label="Type">
        <Dropdown
          variant="field"
          label="Type"
          value={category}
          options={NOTE_TYPE_OPTIONS}
          onChange={setCategory}
        />
      </Field>

      {category === "source" && (
        <CitationFields id={note?.id} draft={citation} change={setCitation} />
      )}
      <Field
        label={note ? "Add attachments" : "Attachments"}
        hint="Any type of file, up to 300 MB each."
      >
        <input
          type="file"
          multiple
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          className="block w-full text-xs text-ink-muted file:mr-3 file:rounded-lg file:border file:border-line-strong file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-ink hover:file:bg-page dark:hover:file:bg-hover"
        />
      </Field>
      {note ? null : (
        <Field label="People" group>
          <PersonPicker
            multiple
            popover
            value={personIds}
            onChange={setPersonIds}
          />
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

const citationLabels = {
  title: "Work or collection",
  author: "Author or agency",
  publication: "Publication",
  locator: "Page, act or reference",
  url: "Record URL",
  accessed: "Access date",
  identifier: "Record identifier",
  kind: "Record type",
};
type CitationDraft = Record<string, string | null>;
function appendCitation(
  form: FormData,
  category: string,
  citation: CitationDraft | undefined,
  isEditing: boolean,
) {
  if (category !== "source" || !citation) return;
  const hasValues = Object.values(citation).some((v) => v?.trim());
  if (hasValues) form.set("citation", JSON.stringify(citation));
  else if (isEditing) form.set("citation", "null");
}
function CitationFields({
  id,
  draft,
  change,
}: {
  id?: number;
  draft?: CitationDraft;
  change: (d: CitationDraft) => void;
}) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["evidence", "note", id],
    queryFn: () => api.evidence("note", Number(id)),
    enabled: !!id,
  });
  const fields = draft ?? data?.citation ?? {};
  return (
    <details>
      <summary className="cursor-pointer py-1 text-sm text-ink-soft hover:text-leaf">
        Source citation
      </summary>
      {error ? (
        <p role="alert">Could not load the citation.</p>
      ) : (
        <div className="grid gap-2 py-2 sm:grid-cols-2">
          {Object.entries(citationLabels).map(([key, label]) => (
            <Field key={key} label={label}>
              <Input
                disabled={isLoading}
                value={fields[key] ?? ""}
                onChange={(e) => change({ ...fields, [key]: e.target.value })}
              />
            </Field>
          ))}
        </div>
      )}
    </details>
  );
}
