import { useMutation } from "@tanstack/react-query";
import { ExternalLink, Link2, Paperclip, Pencil } from "lucide-react";
import type { FactWithNotes, Note } from "../../../shared/types";
import { api } from "../../api";
import { AddButton, LinkedText, Remarks } from "../../components/ui/primitives";
import { cn, isImageFile } from "../../lib/utils";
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
          className="shrink-0 rounded p-1 text-ink-faint reveal-on-hover hover:bg-white hover:text-leaf cursor-pointer"
          title="Edit note"
        >
          <Pencil className="h-3 w-3" />
        </button>
      </div>
      <Remarks items={[note.kind, note.status]} />

      {note.source ? (
        <p className="mt-0.5 text-xs text-ink-subtle [overflow-wrap:anywhere]">
          Source: <LinkedText text={note.source} />
        </p>
      ) : null}

      <p className="mt-1 text-xs leading-relaxed text-ink-soft whitespace-pre-wrap line-clamp-4 [overflow-wrap:anywhere]">
        <LinkedText text={note.body} />
      </p>

      {note.file_path ? (
        <div className="mt-2.5">
          {isImageFile(note.file_path) ? (
            <a
              href={`/uploads/${note.file_path}`}
              target="_blank"
              rel="noreferrer"
              className="block overflow-hidden rounded-lg border border-line"
            >
              <img
                src={`/uploads/${note.file_path}`}
                alt={note.title ?? "Attachment"}
                className="max-h-36 w-full object-cover hover:opacity-95"
              />
            </a>
          ) : (
            <a
              href={`/uploads/${note.file_path}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-leaf hover:underline"
            >
              <Paperclip className="h-3 w-3" />
              View attachment
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      ) : null}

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
          notes.map((note) => {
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
      </div>
    </ProfileSection>
  );
}
