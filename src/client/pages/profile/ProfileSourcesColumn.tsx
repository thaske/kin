import { useMutation } from "@tanstack/react-query";
import { ChevronRight, Link2, Link2Off, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import type { FactWithNotes, Note } from "../../../shared/types";
import { api } from "../../api";
import { NoteAttachments } from "../../components/NoteAttachments";
import { NoteBody } from "../../components/NoteBody";
import { NoteDetails } from "../../components/NoteDetails";
import { LoadMore } from "../../components/ui/LoadMore";
import { AddButton } from "../../components/ui/primitives";
import { useLazyItems } from "../../lib/lazyList";
import { useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { formatFactType } from "../../lib/utils";
import { ProfileSection } from "./ProfileSection";

const noteTitle = (note: Pick<Note, "id" | "title">) =>
  note.title || `Note #${note.id}`;

function EditNoteButton({ onEdit }: { onEdit: () => void }) {
  return (
    <button
      type="button"
      onClick={onEdit}
      className="shrink-0 rounded p-1 text-ink-faint reveal-on-hover hover:bg-surface hover:text-leaf cursor-pointer"
      title="Edit note"
    >
      <Pencil className="h-3 w-3" />
    </button>
  );
}

function NoteContent({ note }: { note: Note }) {
  return (
    <>
      <NoteDetails note={note} />
      <div className="mt-1.5 text-xs leading-relaxed text-ink-soft line-clamp-4">
        <NoteBody text={note.body} />
      </div>
      <NoteAttachments note={note} />
    </>
  );
}

function UnlinkButton({
  title,
  factLabel,
  onUnlink,
}: {
  title: string;
  factLabel: string;
  onUnlink: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onUnlink}
      aria-label={`Unlink "${title}" from ${factLabel}`}
      className="inline-flex shrink-0 items-center gap-1 text-xs font-medium leading-5 text-ink-subtle hover:text-ink hover:underline cursor-pointer"
    >
      <Link2Off className="h-3 w-3" />
      Unlink
    </button>
  );
}

function SourceNote({
  note,
  onEdit,
  action,
}: {
  note: Note;
  onEdit: () => void;
  action?: ReactNode;
}) {
  return (
    <article className="group py-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 flex-1 text-sm font-medium text-ink leading-snug [overflow-wrap:anywhere]">
          {noteTitle(note)}
        </h3>
        <div className="flex shrink-0 items-start gap-1">
          <EditNoteButton onEdit={onEdit} />
          {action}
        </div>
      </div>
      <NoteContent note={note} />
    </article>
  );
}

/** A note the selected fact does not cite: its title, opening to the rest. */
function UnlinkedNote({
  note,
  factLabel,
  onLink,
  onEdit,
}: {
  note: Note;
  factLabel: string;
  onLink: () => void;
  onEdit: () => void;
}) {
  return (
    <li className="group flex items-start gap-1">
      <details className="group/note min-w-0 flex-1">
        <summary className="flex cursor-pointer list-none items-start gap-1.5 py-1 text-xs leading-5 text-ink-muted hover:text-ink group-open/note:text-ink [&::-webkit-details-marker]:hidden">
          <ChevronRight className="mt-1 h-3 w-3 shrink-0 text-ink-faint transition-transform group-open/note:rotate-90" />
          <span className="min-w-0 [overflow-wrap:anywhere]">
            {noteTitle(note)}
          </span>
        </summary>
        <div className="pb-3 pl-4.5">
          <NoteContent note={note} />
        </div>
      </details>
      <EditNoteButton onEdit={onEdit} />
      <button
        type="button"
        onClick={onLink}
        aria-label={`Link "${noteTitle(note)}" as evidence for ${factLabel}`}
        className="inline-flex shrink-0 items-center gap-1 py-1 text-xs font-medium leading-5 text-leaf hover:underline cursor-pointer"
      >
        <Link2 className="h-3 w-3" />
        Link
      </button>
    </li>
  );
}

/** What backs the selected fact, then everything else it could be linked to. */
function FactSources({
  notes,
  fact,
  inline,
  onEditNote,
}: {
  notes: Note[];
  fact: FactWithNotes;
  inline: boolean;
  onEditNote: (note: Note) => void;
}) {
  const linkMutation = useMutation({
    mutationFn: (noteId: number) => api.linkFactToNote(fact.id, noteId),
  });
  const removal = useUndoableRemoval();
  const factLabel = formatFactType(fact.type);
  const unlinkButton = (note: Pick<Note, "id" | "title">) => (
    <UnlinkButton
      title={noteTitle(note)}
      factLabel={factLabel}
      onUnlink={() =>
        removal.mutate({
          message: `Unlinked from ${factLabel}`,
          remove: () => api.unlinkFactFromNote(fact.id, note.id),
          restore: () => api.linkFactToNote(fact.id, note.id),
        })
      }
    />
  );
  const linkedIds = new Set(fact.notes.map((n) => n.id));
  const linked = notes.filter((n) => linkedIds.has(n.id));
  // A fact can cite a note that is not linked to the person.
  const personNoteIds = new Set(notes.map((n) => n.id));
  const citedOnly = fact.notes.filter((n) => !personNoteIds.has(n.id));
  const unlinked = notes.filter((n) => !linkedIds.has(n.id));
  const { items, more } = useLazyItems(unlinked);

  return (
    <>
      {fact.notes.length > 0 ? (
        <div className="space-y-2">
          {linked.map((note) => (
            <SourceNote
              key={note.id}
              note={note}
              onEdit={() => onEditNote(note)}
              action={unlinkButton(note)}
            />
          ))}
          {citedOnly.map((note) => (
            <div
              key={note.id}
              className="flex items-start justify-between gap-2 py-2"
            >
              <h3 className="min-w-0 text-sm font-medium text-ink leading-snug [overflow-wrap:anywhere]">
                {noteTitle(note)}
              </h3>
              {unlinkButton(note)}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-ink-subtle">No source linked yet.</p>
      )}
      {unlinked.length > 0 ? (
        <details open={!inline} className="group/others mt-4">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1 text-xs leading-5 text-ink-subtle hover:text-ink [&::-webkit-details-marker]:hidden">
            <ChevronRight className="h-3 w-3 shrink-0 text-ink-faint transition-transform group-open/others:rotate-90" />
            Other notes ({unlinked.length})
          </summary>
          <ul>
            {items.map((note) => (
              <UnlinkedNote
                key={note.id}
                note={note}
                factLabel={factLabel}
                onEdit={() => onEditNote(note)}
                onLink={() => linkMutation.mutate(note.id)}
              />
            ))}
          </ul>
          <LoadMore more={more} />
        </details>
      ) : null}
    </>
  );
}

function AllSources({
  notes,
  onEditNote,
}: {
  notes: Note[];
  onEditNote: (note: Note) => void;
}) {
  const { items, more } = useLazyItems(notes);
  if (notes.length === 0) {
    return <p className="text-xs text-ink-subtle">No linked notes.</p>;
  }
  return (
    <div className="space-y-2">
      {items.map((note) => (
        <SourceNote key={note.id} note={note} onEdit={() => onEditNote(note)} />
      ))}
      <LoadMore more={more} />
    </div>
  );
}

export function ProfileSourcesColumn({
  notes,
  selectedFact,
  inline = false,
  onAddNote,
  onEditNote,
}: {
  notes: Note[];
  selectedFact: FactWithNotes | null;
  /** Shown inside the timeline, so the other notes start closed. */
  inline?: boolean;
  onAddNote: () => void;
  onEditNote: (note: Note) => void;
}) {
  return (
    <ProfileSection
      title={
        selectedFact
          ? `Sources for ${formatFactType(selectedFact.type)}`
          : `Sources & Notes (${notes.length})`
      }
      action={<AddButton label="Add note" onClick={onAddNote} />}
    >
      {selectedFact ? (
        <FactSources
          inline={inline}
          notes={notes}
          fact={selectedFact}
          onEditNote={onEditNote}
        />
      ) : (
        <AllSources notes={notes} onEditNote={onEditNote} />
      )}
    </ProfileSection>
  );
}
