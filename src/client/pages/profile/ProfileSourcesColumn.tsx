import { useMutation } from "@tanstack/react-query";
import { ChevronRight, Link2, Link2Off, Pencil } from "lucide-react";
import type { ReactNode } from "react";
import type { FactWithNotes, Note, ResearchBrief } from "../../../shared/types";
import { api } from "../../api";
import { NoteAttachments } from "../../components/NoteAttachments";
import { NoteBody } from "../../components/NoteBody";
import { NoteCategoryLabel, NoteDetails } from "../../components/NoteDetails";
import { LoadMore } from "../../components/ui/LoadMore";
import { AddButton } from "../../components/ui/primitives";
import { ShowMore } from "../../components/ui/ShowMore";
import { useLazyItems } from "../../lib/lazyList";
import { useUndoableRemoval } from "../../lib/useUndoableRemoval";
import { cn, formatFactType } from "../../lib/utils";
import { ProfileSection } from "./ProfileSection";

const noteTitle = (note: Pick<Note, "id" | "title">) =>
  note.title || `Note #${note.id}`;

const actionClass =
  "shrink-0 cursor-pointer rounded p-1 text-ink-faint hover:bg-surface";

function EditNoteButton({ onEdit }: { onEdit: () => void }) {
  return (
    <button
      type="button"
      onClick={onEdit}
      className={cn(actionClass, "hover:text-leaf")}
      title="Edit note"
    >
      <Pencil className="h-3 w-3" />
    </button>
  );
}

function NoteContent({
  note,
  full = false,
}: {
  note: Note;
  /** Shows the whole text, where the note was already opened by hand. */
  full?: boolean;
}) {
  const textClass = "text-xs leading-relaxed text-ink-soft";
  return (
    <>
      <NoteDetails note={note} />
      <div className="mt-1.5">
        {full ? (
          <div className={textClass}>
            <NoteBody text={note.body} />
          </div>
        ) : (
          <ShowMore key={note.body} clamp="line-clamp-4" className={textClass}>
            <NoteBody text={note.body} />
          </ShowMore>
        )}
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
      title={`Unlink from ${factLabel}`}
      className={cn(actionClass, "hover:text-ink")}
    >
      <Link2Off className="h-3 w-3" />
    </button>
  );
}

/** The note's type, trading places with the note's actions on hover. */
function CategoryOrActions({
  category,
  children,
}: {
  category?: Note["category"];
  children: ReactNode;
}) {
  return (
    <div className="relative ml-1 flex shrink-0 items-center gap-1">
      {category ? (
        <span className="hide-on-hover text-xs leading-5">
          <NoteCategoryLabel category={category} />
        </span>
      ) : null}
      <div
        className={cn(
          "reveal-on-hover -mr-1 flex",
          category &&
            "[@media(hover:hover)]:absolute [@media(hover:hover)]:right-0",
        )}
      >
        {children}
      </div>
    </div>
  );
}

function SourceNote({
  note,
  onEdit,
  action,
  showCategory = false,
}: {
  note: Note;
  onEdit: () => void;
  action?: ReactNode;
  showCategory?: boolean;
}) {
  return (
    <article className="group py-2">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 flex-1 text-sm font-medium text-ink leading-snug text-pretty [overflow-wrap:anywhere]">
          {noteTitle(note)}
        </h3>
        <CategoryOrActions category={showCategory ? note.category : null}>
          <EditNoteButton onEdit={onEdit} />
          {action}
        </CategoryOrActions>
      </div>
      <NoteContent note={{ ...note, category: null }} />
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
          <NoteContent note={note} full />
        </div>
      </details>
      <div className="reveal-on-hover">
        <EditNoteButton onEdit={onEdit} />
      </div>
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
              showCategory
              onEdit={() => onEditNote(note)}
              action={unlinkButton(note)}
            />
          ))}
          {citedOnly.map((note) => (
            <div
              key={note.id}
              className="group flex items-start justify-between gap-2 py-2"
            >
              <h3 className="min-w-0 text-sm font-medium text-ink leading-snug [overflow-wrap:anywhere]">
                {noteTitle(note)}
              </h3>
              <CategoryOrActions category={note.category}>
                {unlinkButton(note)}
              </CategoryOrActions>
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

function NoteGroup({
  heading,
  notes,
  onEditNote,
}: {
  heading?: string;
  notes: Note[];
  onEditNote: (note: Note) => void;
}) {
  const { items, more } = useLazyItems(notes);
  if (notes.length === 0) return null;
  return (
    <div>
      {heading ? (
        <h3 className="mb-1 text-xs font-semibold text-ink-subtle">
          {heading}
        </h3>
      ) : null}
      <div className="space-y-1">
        {items.map((note) => (
          <SourceNote
            key={note.id}
            note={note}
            onEdit={() => onEditNote(note)}
          />
        ))}
        <LoadMore more={more} />
      </div>
    </div>
  );
}

function ResearchDisclosure({ briefs }: { briefs: ResearchBrief[] }) {
  if (briefs.length === 0) return null;
  return (
    <details className="group/research pt-3 border-t border-line-soft">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1 text-xs font-medium leading-5 text-ink-subtle hover:text-ink [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3 w-3 shrink-0 text-ink-faint transition-transform group-open/research:rotate-90" />
        Research ({briefs.length})
      </summary>
      <div className="mt-2 space-y-3 pl-4.5">
        {briefs.map((brief) => (
          <details key={brief.id} className="group/brief">
            <summary className="flex cursor-pointer list-none items-start gap-1.5 py-0.5 text-xs font-medium leading-5 text-ink-muted hover:text-ink group-open/brief:text-ink [&::-webkit-details-marker]:hidden">
              <ChevronRight className="mt-1 h-3 w-3 shrink-0 text-ink-faint transition-transform group-open/brief:rotate-90" />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {brief.title}
              </span>
            </summary>
            <div className="pt-1.5 pb-2 pl-4.5 text-xs leading-relaxed text-ink-soft">
              <NoteBody text={brief.body} />
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}

function AllSources({
  notes,
  researchBriefs,
  citedNoteIds,
  onEditNote,
}: {
  notes: Note[];
  researchBriefs: ResearchBrief[];
  citedNoteIds?: Set<number>;
  onEditNote: (note: Note) => void;
}) {
  if (notes.length === 0 && researchBriefs.length === 0) {
    return <p className="text-xs text-ink-subtle">No notes yet.</p>;
  }

  const memories = notes.filter((n) => n.category === "memory");
  const sources = notes
    .filter((n) => n.category !== "memory")
    .sort((a, b) => {
      const aCited = citedNoteIds?.has(a.id) ? 1 : 0;
      const bCited = citedNoteIds?.has(b.id) ? 1 : 0;
      return bCited - aCited;
    });
  const showHeadings = memories.length > 0 && sources.length > 0;

  return (
    <div className="space-y-5">
      <NoteGroup
        heading={showHeadings ? "Memories" : undefined}
        notes={memories}
        onEditNote={onEditNote}
      />
      <NoteGroup
        heading={showHeadings ? "Sources" : undefined}
        notes={sources}
        onEditNote={onEditNote}
      />
      <ResearchDisclosure briefs={researchBriefs} />
    </div>
  );
}

export function ProfileSourcesColumn({
  notes,
  researchBriefs = [],
  citedNoteIds,
  selectedFact,
  inline = false,
  onAddNote,
  onEditNote,
}: {
  notes: Note[];
  researchBriefs?: ResearchBrief[];
  citedNoteIds?: Set<number>;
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
          : `Memories & Sources (${notes.length})`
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
        <AllSources
          notes={notes}
          researchBriefs={researchBriefs}
          citedNoteIds={citedNoteIds}
          onEditNote={onEditNote}
        />
      )}
    </ProfileSection>
  );
}
