import type { FC } from "hono/jsx";
import type { InboxNote, NoteStatus } from "../../domain/notes";
import { fullName, type PersonSummary } from "../../domain/people";
import { badgeClass, Layout } from "./layout";

const NOTE_STATUSES: NoteStatus[] = [
  "inbox",
  "researching",
  "processed",
  "disproved",
];

export const NoteCard: FC<{ note: InboxNote }> = ({ note }) => (
  <article class="card" id={`note-${note.id}`}>
    <div class="card-header">
      <div>
        <strong>{note.title || `Note #${note.id}`}</strong>{" "}
        <span class={badgeClass(note.kind)}>{note.kind}</span>{" "}
        <span class={badgeClass(note.status)}>{note.status}</span>
      </div>
      <span class="meta">{note.created_at}</span>
    </div>
    <p style="white-space: pre-wrap; margin-bottom: 0.5rem;">{note.body}</p>
    <div class="meta">
      {note.source ? (
        <span>
          Source: <em>{note.source}</em>
        </span>
      ) : null}
      {note.source && note.tagged_people ? " · " : null}
      {note.tagged_people ? <span>People: {note.tagged_people}</span> : null}
      {note.file_path ? (
        <>
          {note.source || note.tagged_people ? " · " : null}
          <a
            href={`/uploads/${encodeURIComponent(note.file_path)}`}
            target="_blank"
            rel="noopener"
          >
            Attachment ({note.file_path})
          </a>
        </>
      ) : null}
    </div>
    <div class="status-bar">
      {NOTE_STATUSES.map((status) => (
        <button
          type="button"
          class={note.status === status ? "" : "secondary outline"}
          hx-post={`/notes/${note.id}/status`}
          hx-vals={JSON.stringify({ status })}
          hx-target={`#note-${note.id}`}
          hx-swap="outerHTML"
        >
          {status}
        </button>
      ))}
    </div>
  </article>
);

export const NotesList: FC<{ notes: InboxNote[]; query?: string }> = ({
  notes,
  query,
}) => {
  if (notes.length === 0) {
    return (
      <p class="meta">
        {query
          ? `No notes matched "${query}".`
          : "No open notes in the research inbox."}
      </p>
    );
  }
  return (
    <div>
      {notes.map((note) => (
        <NoteCard note={note} />
      ))}
    </div>
  );
};

const QuickCaptureForm: FC<{ people: PersonSummary[] }> = ({ people }) => (
  <section class="card">
    <h3 style="margin-bottom: 0.75rem;">Quick Capture</h3>
    <form action="/notes" method="post" enctype="multipart/form-data">
      <div class="grid">
        <label>
          Title
          <input
            type="text"
            name="title"
            placeholder="e.g. Grandma's story about Chicago"
          />
        </label>
        <label>
          Kind
          <select name="kind">
            <option value="hearsay">Hearsay</option>
            <option value="lead">Lead</option>
            <option value="evidence">Evidence</option>
          </select>
        </label>
      </div>
      <label>
        Note *
        <textarea
          name="body"
          rows={3}
          required
          placeholder="Dump raw details, quotes, census clues, or family lore..."
        ></textarea>
      </label>
      <div class="grid">
        <label>
          Source
          <input
            type="text"
            name="source"
            placeholder="e.g. Aunt Cora phone call, 1940 Census"
          />
        </label>
        <label>
          Attachment (optional)
          <input type="file" name="file" />
        </label>
      </div>
      {people.length > 0 ? (
        <details>
          <summary>Tag people ({people.length})</summary>
          <div class="pill-grid">
            {people.map((person) => (
              <label class="pill-check">
                <input
                  type="checkbox"
                  name="person_ids"
                  value={String(person.id)}
                />
                <span>{fullName(person)}</span>
              </label>
            ))}
          </div>
        </details>
      ) : null}
      <button type="submit">Save Note</button>
    </form>
  </section>
);

export const InboxPage: FC<{
  notes: InboxNote[];
  people: PersonSummary[];
  pendingCount: number;
  error?: string;
}> = ({ notes, people, pendingCount, error }) => (
  <Layout title="Research Inbox" activeNav="inbox" pendingCount={pendingCount}>
    {error ? <div class="error-banner">{error}</div> : null}
    <QuickCaptureForm people={people} />
    <section>
      <div class="card-header" style="align-items: center;">
        <h3 style="margin: 0;">Research Inbox</h3>
        <input
          type="search"
          name="q"
          placeholder="Search all notes (FTS5)..."
          hx-get="/notes/search"
          hx-trigger="input changed delay:250ms, search"
          hx-target="#notes-list"
          style="max-width: 320px; margin: 0;"
        />
      </div>
      <div id="notes-list">
        <NotesList notes={notes} />
      </div>
    </section>
  </Layout>
);

export function renderInboxPage(props: Parameters<typeof InboxPage>[0]) {
  return <InboxPage {...props} />;
}

export function renderNotesList(props: Parameters<typeof NotesList>[0]) {
  return <NotesList {...props} />;
}

export function renderNoteCard(props: Parameters<typeof NoteCard>[0]) {
  return <NoteCard {...props} />;
}
