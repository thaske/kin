import { useMutation } from "@tanstack/react-query";
import {
  ExternalLink,
  FileText,
  Link2,
  Paperclip,
  Pencil,
  Plus,
} from "lucide-react";
import type { FactWithNotes, Note } from "../../../shared/types";
import { api } from "../../api";
import {
  Badge,
  Button,
  LinkedText,
  toneForValue,
} from "../../components/ui/primitives";
import { cn, isImageFile } from "../../lib/utils";

function SourceNoteCard({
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
        "group rounded-xl border p-3.5 transition-all",
        isLinked
          ? "border-leaf bg-leaf-mist ring-2 ring-leaf/15"
          : "border-line bg-panel/60",
        dimmed && "opacity-55",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink leading-snug">
          {note.title || `Note #${note.id}`}
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          <Badge tone={toneForValue(note.kind)}>{note.kind}</Badge>
          <Badge tone={toneForValue(note.status)}>{note.status}</Badge>
          <button
            type="button"
            onClick={onEdit}
            className="rounded p-1 text-ink-faint reveal-on-hover hover:bg-leaf-wash hover:text-leaf cursor-pointer"
            title="Edit note"
          >
            <Pencil className="h-3 w-3" />
          </button>
        </div>
      </div>

      {note.source ? (
        <p className="mt-1 text-[11px] font-medium text-ink-subtle [overflow-wrap:anywhere]">
          Source: <LinkedText text={note.source} />
        </p>
      ) : null}

      <p className="mt-2 text-xs leading-relaxed text-ink-soft whitespace-pre-wrap line-clamp-4 [overflow-wrap:anywhere]">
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white px-2.5 py-1 text-xs font-medium text-leaf hover:bg-page"
            >
              <Paperclip className="h-3 w-3" />
              View attachment
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      ) : null}

      {selectedFact && !isLinked ? (
        <div className="mt-2.5 pt-2 border-t border-line-soft">
          <button
            type="button"
            onClick={onLink}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-leaf hover:underline cursor-pointer"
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
    <section className="rounded-2xl border border-line bg-white shadow-2xs overflow-hidden">
      <div className="flex items-center justify-between border-b border-line-soft px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">
            Sources & Notes ({notes.length})
          </h2>
          {selectedFact ? (
            <p className="text-[11px] text-leaf">
              Linked to "{selectedFact.type}"
            </p>
          ) : null}
        </div>
        <Button variant="outline" size="sm" onClick={onAddNote}>
          <Plus className="h-3.5 w-3.5" />
          Add Note
        </Button>
      </div>

      <div className="p-4 space-y-3">
        {notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line-strong bg-panel p-6 text-center">
            <FileText className="mx-auto h-6 w-6 text-ink-faint" />
            <p className="mt-2 text-xs text-ink-subtle">No linked notes.</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={onAddNote}
            >
              Add First Source
            </Button>
          </div>
        ) : (
          notes.map((note) => {
            const isLinked = linkedNoteIds.has(note.id);
            const dimmed =
              selectedFact !== null && linkedNoteIds.size > 0 && !isLinked;
            return (
              <SourceNoteCard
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
    </section>
  );
}
