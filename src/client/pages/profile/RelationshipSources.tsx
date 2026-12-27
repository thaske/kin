import { useMutation } from "@tanstack/react-query";
import { Link2 } from "lucide-react";
import { useState } from "react";
import type {
  InboxNote,
  RelatedPerson,
  RelationKind,
  RelationshipEvidence,
  RelationshipNoteInput,
} from "../../../shared/types";
import { api } from "../../api";
import { FormActions } from "../../components/FormActions";
import { NoteAttachments } from "../../components/NoteAttachments";
import { NoteBody } from "../../components/NoteBody";
import { NoteDetails } from "../../components/NoteDetails";
import { NotePicker } from "../../components/NotePicker";
import {
  Dialog,
  ErrorAlert,
  Field,
  Textarea,
} from "../../components/ui/primitives";
import { INLINE_ERROR } from "../../lib/queryClient";
import { useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { fullName } from "../../lib/utils";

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
    explanation: note.explanation,
  };
}

function LinkSourceDialog({
  personId,
  relative,
  relation,
  onClose,
}: RelationshipProps & { onClose: () => void }) {
  const [notes, setNotes] = useState<InboxNote[]>([]);
  const [explanation, setExplanation] = useState("");
  const selected = notes[0];
  const mutation = useMutation({
    meta: INLINE_ERROR,
    mutationFn: () =>
      api.linkNoteToRelationship({
        person_id: personId,
        relative_id: relative.id,
        relation,
        note_id: selected.id,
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
        <ErrorAlert message={mutation.error?.message} />
        <Field label="Note" group>
          <NotePicker
            value={notes}
            onChange={setNotes}
            excludeIds={relative.evidence?.map((note) => note.id)}
          />
        </Field>
        {selected ? (
          <div className="max-h-40 overflow-y-auto text-xs text-ink-soft [overflow-wrap:anywhere]">
            <NoteDetails note={selected} />
            <NoteBody text={selected.body} />
            <NoteAttachments note={selected} />
          </div>
        ) : null}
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
              {note.title || `Note #${note.id}`}
            </summary>
            <NoteDetails note={note} />
            <NoteBody text={note.body} />
            <NoteAttachments note={note} />
            <button
              type="button"
              className="cursor-pointer text-danger hover:underline"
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
