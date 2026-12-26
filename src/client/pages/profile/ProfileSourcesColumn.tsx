import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, FileText, Link2, Paperclip, Plus } from "lucide-react";
import { api, type FactWithNotes, type Note } from "../../api";
import { Badge, Button, toneForValue } from "../../components/ui/primitives";
import { cn, isImageFile } from "../../lib/utils";

function SourceNoteCard({
  note,
  selectedFact,
  isLinked,
  dimmed,
  onLink,
}: {
  note: Note;
  selectedFact: FactWithNotes | null;
  isLinked: boolean;
  dimmed: boolean;
  onLink: () => void;
}) {
  return (
    <article
      className={cn(
        "rounded-xl border p-3.5 transition-all",
        isLinked
          ? "border-[#2D6A4F] bg-[#F3F9F5] ring-2 ring-[#2D6A4F]/15"
          : "border-[#E8E3D9] bg-[#FAF9F6]/60",
        dimmed && "opacity-55",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#1C1917] leading-snug">
          {note.title || `Note #${note.id}`}
        </h3>
        <div className="flex items-center gap-1 shrink-0">
          <Badge tone={toneForValue(note.kind)}>{note.kind}</Badge>
          <Badge tone={toneForValue(note.status)}>{note.status}</Badge>
        </div>
      </div>

      {note.source ? (
        <p className="mt-1 text-[11px] font-medium text-[#78716C]">
          Source: {note.source}
        </p>
      ) : null}

      <p className="mt-2 text-xs leading-relaxed text-[#44403C] whitespace-pre-wrap line-clamp-4">
        {note.body}
      </p>

      {note.file_path ? (
        <div className="mt-2.5">
          {isImageFile(note.file_path) ? (
            <a
              href={`/uploads/${note.file_path}`}
              target="_blank"
              rel="noreferrer"
              className="block overflow-hidden rounded-lg border border-[#E5E0D5]"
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD7CB] bg-white px-2.5 py-1 text-xs font-medium text-[#2D6A4F] hover:bg-[#F7F5F0]"
            >
              <Paperclip className="h-3 w-3" />
              View attachment
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      ) : null}

      {selectedFact && !isLinked ? (
        <div className="mt-2.5 pt-2 border-t border-[#EFECE4]">
          <button
            type="button"
            onClick={onLink}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2D6A4F] hover:underline cursor-pointer"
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
  personId,
  notes,
  selectedFact,
  onAddNote,
}: {
  personId: number;
  notes: Note[];
  selectedFact: FactWithNotes | null;
  onAddNote: () => void;
}) {
  const qc = useQueryClient();

  const linkMutation = useMutation({
    mutationFn: ({ factId, noteId }: { factId: number; noteId: number }) =>
      api.linkFactToNote(factId, noteId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["person", personId] });
    },
  });

  const linkedNoteIds = new Set(selectedFact?.notes.map((n) => n.id) ?? []);

  return (
    <section className="rounded-2xl border border-[#E5E0D5] bg-white shadow-2xs overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#EFECE4] px-4 py-3">
        <div>
          <h2 className="font-serif text-base font-semibold text-[#1C1917]">
            Sources & Notes ({notes.length})
          </h2>
          <p className="text-[11px] text-[#78716C]">
            {selectedFact
              ? `Highlighting sources for "${selectedFact.type}"`
              : "Documents, census leads, and family stories"}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={onAddNote}>
          <Plus className="h-3.5 w-3.5" />
          Add Note
        </Button>
      </div>

      <div className="p-4 space-y-3">
        {notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#DDD7CB] bg-[#FAF9F6] p-6 text-center">
            <FileText className="mx-auto h-6 w-6 text-[#A8A29E]" />
            <p className="mt-2 text-xs text-[#78716C]">
              No sources or notes linked to this person yet.
            </p>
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
