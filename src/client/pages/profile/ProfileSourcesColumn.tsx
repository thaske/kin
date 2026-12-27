import { useMutation } from "@tanstack/react-query";
import { Link2, Pencil } from "lucide-react";
import type { FactWithNotes, Note } from "../../../shared/types";
import { api } from "../../api";
import { NoteAttachments } from "../../components/NoteAttachments";
import { NoteBody } from "../../components/NoteBody";
import { NoteDetails } from "../../components/NoteDetails";
import { LoadMore } from "../../components/ui/LoadMore";
import { AddButton } from "../../components/ui/primitives";
import { useLazyItems } from "../../lib/lazyList";
import { cn } from "../../lib/utils";
import { ProfileSection } from "./ProfileSection";

function SourceNote({
  note,
  selectedFact,
  isLinked,
  dimmed,
  onLink,
  onEdit,
}: {
  note: Note;
  selectedFact: FactWithNotes | null;
  isLinked: boolean;
  dimmed: boolean;
  onLink: () => void;
  onEdit: () => void;
}) {
  return (
    <article
      className={cn(
        "group -mx-2.5 rounded-lg px-2.5 py-2 transition",
        isLinked && "bg-leaf-wash",
        dimmed && "opacity-55",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-sm font-medium text-ink leading-snug [overflow-wrap:anywhere]">
          {note.title || `Note #${note.id}`}
        </h3>
        <button
          type="button"
          onClick={onEdit}
          className="shrink-0 rounded p-1 text-ink-faint reveal-on-hover hover:bg-surface hover:text-leaf cursor-pointer"
          title="Edit note"
        >
          <Pencil className="h-3 w-3" />
        </button>
      </div>
      <NoteDetails note={note} />

      <div className="mt-1.5 text-xs leading-relaxed text-ink-soft line-clamp-4">
        <NoteBody text={note.body} />
      </div>
      <NoteAttachments note={note} />

      {selectedFact && !isLinked ? (
        <div className="mt-1.5">
          <button
            type="button"
            onClick={onLink}
            className="inline-flex items-center gap-1 text-xs font-medium text-leaf hover:underline cursor-pointer"
          >
            <Link2 className="h-3 w-3" />
            Link as evidence for "{selectedFact.type}"
          </button>
        </div>
      ) : null}
    </article>
  );
}

export function ProfileSourcesColumn({
  notes,
  selectedFact,
  onAddNote,
  onEditNote,
}: {
  notes: Note[];
  selectedFact: FactWithNotes | null;
  onAddNote: () => void;
  onEditNote: (note: Note) => void;
}) {
  const linkMutation = useMutation({
    mutationFn: ({ factId, noteId }: { factId: number; noteId: number }) =>
      api.linkFactToNote(factId, noteId),
  });

  const linkedNoteIds = new Set(selectedFact?.notes.map((n) => n.id) ?? []);
  const { items, more } = useLazyItems(notes, (n) => linkedNoteIds.has(n.id));

  return (
    <ProfileSection
      title={`Sources & Notes (${notes.length})`}
      remark={selectedFact ? `Linked to "${selectedFact.type}"` : undefined}
      action={<AddButton label="Add note" onClick={onAddNote} />}
    >
      <div className="space-y-2">
        {notes.length === 0 ? (
          <p className="text-xs text-ink-subtle">No linked notes.</p>
        ) : (
          items.map((note) => {
            const isLinked = linkedNoteIds.has(note.id);
            const dimmed =
              selectedFact !== null && linkedNoteIds.size > 0 && !isLinked;
            return (
              <SourceNote
                key={note.id}
                note={note}
                selectedFact={selectedFact}
                isLinked={isLinked}
                dimmed={dimmed}
                onEdit={() => onEditNote(note)}
                onLink={() => {
                  if (selectedFact) {
                    linkMutation.mutate({
                      factId: selectedFact.id,
                      noteId: note.id,
                    });
                  }
                }}
              />
            );
          })
        )}
        <LoadMore more={more} />
      </div>
    </ProfileSection>
  );
}
