import { useMutation, useQuery } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { useState } from "react";
import {
  RELATIONSHIP_QUALIFIERS,
  type RelatedPerson,
  type RelationKind,
  type RelationshipEvidence,
  type RelationshipNoteInput,
  type RelationshipQualifier,
} from "../../../shared/types";
import { api } from "../../api";
import { FormActions } from "../../components/FormActions";
import { NoteAttachments } from "../../components/NoteAttachments";
import { NoteBody } from "../../components/NoteBody";
import { NoteDetails } from "../../components/NoteDetails";
import {
  Dialog,
  ErrorAlert,
  Field,
  Select,
  Textarea,
} from "../../components/ui/primitives";
import { INLINE_ERROR } from "../../lib/queryClient";
import { useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { fullName } from "../../lib/utils";

const qualifierLabels: Record<RelationshipQualifier, string> = {
  context: "Context",
  supports: "Supports",
  questions: "Questions",
};

interface RelationshipProps {
  personId: number;
  relative: RelatedPerson;
  relation: RelationKind;
}

export function relationshipNoteForUndo(
  { personId, relative, relation }: RelationshipProps,
  note: RelationshipEvidence,
): RelationshipNoteInput {
  return {
    person_id: personId,
    relative_id: relative.id,
    relation,
    note_id: note.id,
    qualifier: note.qualifier,
    explanation: note.explanation,
  };
}

function LinkSourceDialog({
  personId,
  relative,
  relation,
  onClose,
}: RelationshipProps & { onClose: () => void }) {
  const [noteId, setNoteId] = useState("");
  const [qualifier, setQualifier] = useState<RelationshipQualifier>("context");
  const [explanation, setExplanation] = useState("");
  const {
    data: notes = [],
    isPending,
    error,
  } = useQuery({ queryKey: ["notes"], queryFn: api.listNotes });
  const available = notes.filter(
    (n) => !relative.evidence?.some((e) => e.id === n.id),
  );
  const selected = available.find((n) => n.id === Number(noteId));
  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () =>
      api.linkNoteToRelationship({
        person_id: personId,
        relative_id: relative.id,
        relation,
        note_id: Number(noteId),
        qualifier,
        explanation,
      }),
    onSuccess: onClose,
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title="Link evidence"
      subtitle={`${fullName(relative)} (${relation})`}
    >
      <form
        className="space-y-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
      >
        <ErrorAlert message={error?.message ?? mutation.error?.message} />
        <Field label="Note">
          <Select
            required
            value={noteId}
            onChange={(e) => setNoteId(e.target.value)}
          >
            <option value="">
              {isPending
                ? "Loading notes…"
                : available.length
                  ? "Choose an existing note"
                  : "No unlinked notes available"}
            </option>
            {available.map((note) => (
              <option key={note.id} value={note.id}>
                {note.title || note.body.slice(0, 80)}
              </option>
            ))}
          </Select>
        </Field>
        {selected ? (
          <div className="max-h-40 overflow-y-auto text-xs text-ink-soft [overflow-wrap:anywhere]">
            <NoteDetails note={selected} />
            <NoteBody text={selected.body} />
            <NoteAttachments note={selected} />
          </div>
        ) : null}
        <Field label="Evidence for this relationship">
          <Select
            value={qualifier}
            onChange={(e) =>
              setQualifier(e.target.value as RelationshipQualifier)
            }
          >
            {RELATIONSHIP_QUALIFIERS.map((value) => (
              <option key={value} value={value}>
                {qualifierLabels[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Explanation (optional)">
          <Textarea
            rows={3}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="What does this note establish? What remains uncertain?"
          />
        </Field>
        <FormActions
          onCancel={onClose}
          submitLabel="Link note"
          pending={mutation.isPending}
          disabled={!selected}
        />
      </form>
    </Dialog>
  );
}

export function RelationshipSources(props: RelationshipProps) {
  const { relative, relation } = props;
  const [open, setOpen] = useState(false);
  const removal = useUndoableRemoval();
  return (
    <div className="ml-10 space-y-1 pb-1 text-xs text-ink-soft [overflow-wrap:anywhere]">
      {relative.evidence?.map((note) => (
        <article key={note.link_id} className="border-l-2 border-line pl-2">
          <details>
            <summary className="cursor-pointer font-medium text-leaf">
              {qualifierLabels[note.qualifier]}:{" "}
              {note.title || `Note #${note.id}`}
            </summary>
            <NoteDetails note={note} />
            <NoteBody text={note.body} />
            <NoteAttachments note={note} />
            <button
              type="button"
              className="cursor-pointer text-red-700 hover:underline"
              onClick={() =>
                removal.mutate({
                  message: "Unlinked relationship note",
                  remove: () => api.unlinkRelationshipNote(note.link_id),
                  restore: () =>
                    api.linkNoteToRelationship(
                      relationshipNoteForUndo(props, note),
                    ),
                })
              }
            >
              Unlink note
            </button>
          </details>
          {note.explanation ? (
            <p className="whitespace-pre-wrap">{note.explanation}</p>
          ) : null}
        </article>
      ))}
      <button
        type="button"
        className="inline-flex cursor-pointer items-center gap-1 text-leaf hover:underline"
        aria-label={`Link evidence for ${fullName(relative)} (${relation})`}
        onClick={() => setOpen(true)}
      >
        <Link2 className="h-3 w-3" /> Link evidence
      </button>
      {open ? (
        <LinkSourceDialog {...props} onClose={() => setOpen(false)} />
      ) : null}
    </div>
  );
}
