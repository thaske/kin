import { raw } from "hono/html";
import type { FC, PropsWithChildren } from "hono/jsx";
import {
  fullName,
  type FactWithNotes,
  type InboxNote,
  type Note,
  type NoteStatus,
  type PendingReviewItem,
  type Person,
  type PersonProfile,
  type PersonSummary,
  type RelatedPerson,
} from "./service";

const NOTE_STATUSES: NoteStatus[] = [
  "inbox",
  "researching",
  "processed",
  "disproved",
];

const APP_STYLES = `
  :root { --pico-font-size: 95%; }
  body > header {
    padding-block: 0.75rem;
    border-bottom: 1px solid var(--pico-muted-border-color);
    margin-bottom: 1.25rem;
  }
  nav.top-nav { align-items: center; flex-wrap: wrap; gap: 0.5rem; }
  nav.top-nav a.active { font-weight: 700; text-decoration: underline; text-underline-offset: 4px; }
  .badge {
    display: inline-block;
    padding: 0.15rem 0.5rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.3;
    vertical-align: middle;
  }
  .badge-green { background: #dcfce7; color: #166534; }
  .badge-blue  { background: #dbeafe; color: #1e40af; }
  .badge-amber { background: #fef3c7; color: #92400e; }
  .badge-red   { background: #fee2e2; color: #991b1b; }
  .badge-gray  { background: #f3f4f6; color: #374151; }
  .card {
    border: 1px solid var(--pico-muted-border-color);
    border-radius: var(--pico-border-radius);
    padding: 1rem;
    margin-bottom: 1rem;
    background: var(--pico-card-background-color);
  }
  .card-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-bottom: 0.5rem;
  }
  .meta { font-size: 0.85rem; color: var(--pico-muted-color); }
  .status-bar { display: flex; gap: 0.35rem; flex-wrap: wrap; margin-top: 0.75rem; }
  .status-bar button { padding: 0.25rem 0.6rem; font-size: 0.78rem; margin: 0; width: auto; }
  .pill-grid { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem; }
  .pill-check {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.65rem;
    border: 1px solid var(--pico-muted-border-color);
    border-radius: 999px;
    font-size: 0.85rem;
    cursor: pointer;
    margin: 0;
  }
  .pill-check input { margin: 0; width: auto; }
  .inline-form { display: inline; }
  .btn-sm { padding: 0.25rem 0.6rem; font-size: 0.8rem; width: auto; margin: 0; }
  .note-snippet {
    background: var(--pico-code-background-color);
    border-left: 3px solid var(--pico-primary);
    padding: 0.65rem 0.85rem;
    border-radius: 4px;
    font-size: 0.9rem;
    margin: 0.5rem 0;
    white-space: pre-wrap;
  }
  .review-actions { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-top: 0.75rem; }
  .review-actions button { width: auto; margin: 0; padding: 0.4rem 0.85rem; font-size: 0.85rem; }
  .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 1rem; }
  .error-banner {
    background: #fee2e2;
    color: #991b1b;
    padding: 0.75rem 1rem;
    border-radius: var(--pico-border-radius);
    margin-bottom: 1rem;
  }
  .tree-container {
    width: 100%;
    height: 70vh;
    min-height: 460px;
    border: 1px solid var(--pico-muted-border-color);
    border-radius: var(--pico-border-radius);
    background: #fafafa;
    overflow: hidden;
    position: relative;
  }
  .tree-controls { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; margin-bottom: 0.75rem; }
  .tree-controls button { width: auto; margin: 0; padding: 0.35rem 0.75rem; font-size: 0.85rem; }
`;

function badgeClass(value: string): string {
  switch (value) {
    case "evidence":
    case "verified":
    case "processed":
      return "badge badge-green";
    case "lead":
    case "likely":
    case "researching":
      return "badge badge-blue";
    case "proposed":
    case "hearsay":
    case "inbox":
      return "badge badge-amber";
    case "disproved":
      return "badge badge-red";
    default:
      return "badge badge-gray";
  }
}

const Layout: FC<
  PropsWithChildren<{ title: string; activeNav: string; pendingCount?: number }>
> = ({ title, activeNav, pendingCount = 0, children }) => (
  <html lang="en" data-theme="light">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{title} — Kin</title>
      <link
        rel="stylesheet"
        href="https://cdn.jsdelivr.net/npm/@picocss/pico@2/css/pico.min.css"
      />
      <script src="https://unpkg.com/htmx.org@2.0.4"></script>
      <style>{raw(APP_STYLES)}</style>
    </head>
    <body>
      <header class="container">
        <nav class="top-nav">
          <ul>
            <li>
              <a
                href="/"
                style="font-weight: 800; font-size: 1.15rem; text-decoration: none;"
              >
                Kin
              </a>
            </li>
          </ul>
          <ul>
            <li>
              <a href="/" class={activeNav === "inbox" ? "active" : ""}>
                Inbox
              </a>
            </li>
            <li>
              <a href="/people" class={activeNav === "people" ? "active" : ""}>
                People
              </a>
            </li>
            <li>
              <a href="/tree" class={activeNav === "tree" ? "active" : ""}>
                Tree
              </a>
            </li>
            <li>
              <a href="/review" class={activeNav === "review" ? "active" : ""}>
                Review{" "}
                {pendingCount > 0 ? (
                  <span class="badge badge-amber">{pendingCount}</span>
                ) : null}
              </a>
            </li>
          </ul>
        </nav>
      </header>
      <main class="container">{children}</main>
    </body>
  </html>
);

// ---------- Inbox ----------

const NoteCard: FC<{ note: InboxNote }> = ({ note }) => (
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

const NotesList: FC<{ notes: InboxNote[]; query?: string }> = ({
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

const InboxPage: FC<{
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

// ---------- People ----------

const PeopleListPage: FC<{
  people: PersonSummary[];
  search?: string;
  pendingCount: number;
  error?: string;
}> = ({ people, search, pendingCount, error }) => (
  <Layout title="People" activeNav="people" pendingCount={pendingCount}>
    {error ? <div class="error-banner">{error}</div> : null}

    <div class="card-header" style="align-items: center; margin-bottom: 1rem;">
      <h2 style="margin: 0;">People ({people.length})</h2>
      <form
        action="/people"
        method="get"
        style="display: flex; gap: 0.5rem; margin: 0;"
      >
        <input
          type="search"
          name="q"
          value={search || ""}
          placeholder="Filter by name or bio..."
          style="margin: 0; max-width: 240px;"
        />
        <button type="submit" class="secondary btn-sm">
          Filter
        </button>
      </form>
    </div>

    <details class="card">
      <summary>
        <strong>+ Add Person</strong>
      </summary>
      <form action="/people" method="post" style="margin-top: 0.75rem;">
        <div class="grid">
          <label>
            First Name *
            <input type="text" name="first_name" required />
          </label>
          <label>
            Last Name
            <input type="text" name="last_name" />
          </label>
        </div>
        <div class="grid">
          <label>
            Birth Date (YYYY, YYYY-MM, or YYYY-MM-DD)
            <input
              type="text"
              name="birth_date"
              placeholder="e.g. 1924-05-12"
            />
          </label>
          <label>
            Death Date
            <input type="text" name="death_date" placeholder="e.g. 2001" />
          </label>
        </div>
        <label>
          Bio
          <textarea name="bio" rows={2}></textarea>
        </label>
        <button type="submit">Create Person</button>
      </form>
    </details>

    {people.length === 0 ? (
      <p class="meta">No people found.</p>
    ) : (
      <figure>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Dates</th>
              <th>Facts</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <tr>
                <td>
                  <a href={`/people/${person.id}`}>
                    <strong>{fullName(person)}</strong>
                  </a>
                </td>
                <td class="meta">
                  {person.birth_date || "?"}
                  {person.death_date ? ` – ${person.death_date}` : ""}
                </td>
                <td>{person.fact_count}</td>
                <td>{person.note_count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
    )}
  </Layout>
);

const PersonHeader: FC<{ person: Person }> = ({ person }) => (
  <section class="card">
    <div class="card-header">
      <div>
        <h2 style="margin-bottom: 0.25rem;">{fullName(person)}</h2>
        <p class="meta" style="margin: 0;">
          {person.birth_date ? `b. ${person.birth_date}` : "Birth date unknown"}
          {person.death_date ? ` · d. ${person.death_date}` : ""}
          {" · "}
          <span class="badge badge-gray">created by {person.created_by}</span>
        </p>
      </div>
      {person.photo_path ? (
        <img
          src={`/uploads/${encodeURIComponent(person.photo_path)}`}
          alt={fullName(person)}
          style="width: 72px; height: 72px; object-fit: cover; border-radius: 8px;"
        />
      ) : null}
    </div>
    {person.bio ? <p style="white-space: pre-wrap;">{person.bio}</p> : null}

    <details style="margin-top: 0.75rem;">
      <summary>Edit Details</summary>
      <form
        action={`/people/${person.id}/edit`}
        method="post"
        enctype="multipart/form-data"
        style="margin-top: 0.75rem;"
      >
        <div class="grid">
          <label>
            First Name *
            <input
              type="text"
              name="first_name"
              value={person.first_name}
              required
            />
          </label>
          <label>
            Last Name
            <input
              type="text"
              name="last_name"
              value={person.last_name || ""}
            />
          </label>
        </div>
        <div class="grid">
          <label>
            Birth Date
            <input
              type="text"
              name="birth_date"
              value={person.birth_date || ""}
            />
          </label>
          <label>
            Death Date
            <input
              type="text"
              name="death_date"
              value={person.death_date || ""}
            />
          </label>
        </div>
        <label>
          Bio
          <textarea name="bio" rows={2}>
            {person.bio || ""}
          </textarea>
        </label>
        <label>
          Photo (optional)
          <input type="file" name="photo" accept="image/*" />
        </label>
        <button type="submit">Save Changes</button>
      </form>
    </details>
  </section>
);

const ParentChildCard: FC<{
  title: string;
  personId: number;
  relations: RelatedPerson[];
  candidates: PersonSummary[];
  actionPath: string;
  fieldName: string;
  placeholder: string;
  submitLabel: string;
}> = ({
  title,
  personId,
  relations,
  candidates,
  actionPath,
  fieldName,
  placeholder,
  submitLabel,
}) => (
  <div class="card">
    <h4>{title}</h4>
    {relations.length === 0 ? (
      <p class="meta">None linked.</p>
    ) : (
      <ul>
        {relations.map((rel) => (
          <li>
            <a href={`/people/${rel.id}`}>{fullName(rel)}</a>{" "}
            <span class="badge badge-gray">{rel.relation_type}</span>{" "}
            <form
              class="inline-form"
              action={`/people/${personId}/${actionPath}/${rel.id}/delete`}
              method="post"
            >
              <button type="submit" class="secondary outline btn-sm">
                &times;
              </button>
            </form>
          </li>
        ))}
      </ul>
    )}
    <form action={`/people/${personId}/${actionPath}`} method="post">
      <select name={fieldName} required>
        <option value="">{placeholder}</option>
        {candidates.map((candidate) => (
          <option value={String(candidate.id)}>{fullName(candidate)}</option>
        ))}
      </select>
      <select name="type">
        <option value="biological">Biological</option>
        <option value="adoptive">Adoptive</option>
        <option value="step">Step</option>
      </select>
      <button type="submit" class="secondary btn-sm">
        {submitLabel}
      </button>
    </form>
  </div>
);

const PartnersCard: FC<{
  personId: number;
  partners: RelatedPerson[];
  candidates: PersonSummary[];
}> = ({ personId, partners, candidates }) => (
  <div class="card">
    <h4>Partners</h4>
    {partners.length === 0 ? (
      <p class="meta">None linked.</p>
    ) : (
      <ul>
        {partners.map((partner) => (
          <li>
            <a href={`/people/${partner.id}`}>{fullName(partner)}</a>{" "}
            <span class="badge badge-gray">{partner.relation_type}</span>
            {partner.start_date ? (
              <span class="meta">
                {" "}
                ({partner.start_date}
                {partner.end_date ? `–${partner.end_date}` : ""})
              </span>
            ) : null}{" "}
            <form
              class="inline-form"
              action={`/people/${personId}/partners/${partner.partnership_id}/delete`}
              method="post"
            >
              <button type="submit" class="secondary outline btn-sm">
                &times;
              </button>
            </form>
          </li>
        ))}
      </ul>
    )}
    <form action={`/people/${personId}/partners`} method="post">
      <select name="partner_id" required>
        <option value="">Select partner...</option>
        {candidates.map((candidate) => (
          <option value={String(candidate.id)}>{fullName(candidate)}</option>
        ))}
      </select>
      <div class="grid">
        <select name="type">
          <option value="married">Married</option>
          <option value="partner">Partner</option>
        </select>
        <input type="text" name="start_date" placeholder="Start (YYYY)" />
      </div>
      <button type="submit" class="secondary btn-sm">
        Link Partner
      </button>
    </form>
  </div>
);

const FactsSection: FC<{
  personId: number;
  facts: FactWithNotes[];
  allNotes: InboxNote[];
}> = ({ personId, facts, allNotes }) => (
  <section class="card">
    <h3>Facts ({facts.length})</h3>
    {facts.length === 0 ? (
      <p class="meta">No facts recorded yet.</p>
    ) : (
      <figure>
        <table>
          <thead>
            <tr>
              <th>Type</th>
              <th>Value</th>
              <th>Date / Place</th>
              <th>Confidence</th>
              <th>Sources</th>
            </tr>
          </thead>
          <tbody>
            {facts.map((fact) => (
              <tr>
                <td>
                  <strong>{fact.type}</strong>
                </td>
                <td>{fact.value}</td>
                <td class="meta">
                  {[fact.date, fact.place].filter(Boolean).join(" · ") || "—"}
                </td>
                <td>
                  <span class={badgeClass(fact.confidence)}>
                    {fact.confidence}
                  </span>{" "}
                  {fact.created_by === "agent" ? (
                    <span class="badge badge-gray">agent</span>
                  ) : null}
                </td>
                <td class="meta">
                  {fact.notes.length > 0
                    ? fact.notes
                        .map((n) => n.title || `Note #${n.id}`)
                        .join(", ")
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </figure>
    )}

    <details>
      <summary>
        <strong>+ Add Fact</strong>
      </summary>
      <form
        action={`/people/${personId}/facts`}
        method="post"
        style="margin-top: 0.75rem;"
      >
        <div class="grid">
          <label>
            Type *
            <input
              type="text"
              name="type"
              required
              placeholder="e.g. occupation, residence, birth_place"
            />
          </label>
          <label>
            Value *
            <input
              type="text"
              name="value"
              required
              placeholder="e.g. Machinist"
            />
          </label>
        </div>
        <div class="grid">
          <label>
            Date (YYYY, YYYY-MM, YYYY-MM-DD)
            <input type="text" name="date" placeholder="e.g. 1952" />
          </label>
          <label>
            Place
            <input type="text" name="place" placeholder="e.g. Pittsburgh, PA" />
          </label>
          <label>
            Confidence
            <select name="confidence">
              <option value="unverified">Unverified</option>
              <option value="likely">Likely</option>
              <option value="verified">Verified</option>
            </select>
          </label>
        </div>
        {allNotes.length > 0 ? (
          <details>
            <summary>Link to existing notes</summary>
            <div class="pill-grid">
              {allNotes.map((note) => (
                <label class="pill-check">
                  <input
                    type="checkbox"
                    name="note_ids"
                    value={String(note.id)}
                  />
                  <span>{note.title || `Note #${note.id}`}</span>
                </label>
              ))}
            </div>
          </details>
        ) : null}
        <button type="submit">Add Fact</button>
      </form>
    </details>
  </section>
);

const TaggedNotesSection: FC<{ notes: Note[] }> = ({ notes }) => (
  <section class="card">
    <h3>Tagged Notes ({notes.length})</h3>
    {notes.length === 0 ? (
      <p class="meta">No notes tagged to this person yet.</p>
    ) : (
      notes.map((note) => (
        <article class="card" style="margin-bottom: 0.75rem;">
          <div class="card-header">
            <div>
              <strong>{note.title || `Note #${note.id}`}</strong>{" "}
              <span class={badgeClass(note.kind)}>{note.kind}</span>{" "}
              <span class={badgeClass(note.status)}>{note.status}</span>
            </div>
            <span class="meta">{note.created_at}</span>
          </div>
          <p style="white-space: pre-wrap; margin-bottom: 0.35rem;">
            {note.body}
          </p>
          {note.source ? <div class="meta">Source: {note.source}</div> : null}
          {note.file_path ? (
            <div class="meta">
              <a
                href={`/uploads/${encodeURIComponent(note.file_path)}`}
                target="_blank"
              >
                Attachment ({note.file_path})
              </a>
            </div>
          ) : null}
        </article>
      ))
    )}
  </section>
);

const PersonProfilePage: FC<{
  profile: PersonProfile;
  allPeople: PersonSummary[];
  allNotes: InboxNote[];
  pendingCount: number;
  error?: string;
}> = ({ profile, allPeople, allNotes, pendingCount, error }) => {
  const { person, parents, children, partners, facts, notes } = profile;
  const candidates = allPeople.filter((p) => p.id !== person.id);

  return (
    <Layout
      title={fullName(person)}
      activeNav="people"
      pendingCount={pendingCount}
    >
      <p class="meta">
        <a href="/people">&larr; Back to People</a>
      </p>
      {error ? <div class="error-banner">{error}</div> : null}

      <PersonHeader person={person} />

      <section class="grid-2">
        <ParentChildCard
          title="Parents"
          personId={person.id}
          relations={parents}
          candidates={candidates}
          actionPath="parents"
          fieldName="parent_id"
          placeholder="Select parent..."
          submitLabel="Link Parent"
        />
        <PartnersCard
          personId={person.id}
          partners={partners}
          candidates={candidates}
        />
        <ParentChildCard
          title="Children"
          personId={person.id}
          relations={children}
          candidates={candidates}
          actionPath="children"
          fieldName="child_id"
          placeholder="Select child..."
          submitLabel="Link Child"
        />
      </section>

      <FactsSection personId={person.id} facts={facts} allNotes={allNotes} />
      <TaggedNotesSection notes={notes} />
    </Layout>
  );
};

// ---------- Tree ----------

const TreePage: FC<{ pendingCount: number }> = ({ pendingCount }) => (
  <Layout title="Family Tree" activeNav="tree" pendingCount={pendingCount}>
    <div class="tree-controls">
      <h2 style="margin: 0; margin-right: auto;">Family Tree</h2>
      <button type="button" class="secondary outline" id="btn-zoom-in">
        + Zoom
      </button>
      <button type="button" class="secondary outline" id="btn-zoom-out">
        &minus; Zoom
      </button>
      <button type="button" class="secondary outline" id="btn-reset">
        Fit View
      </button>
    </div>
    <div class="meta" style="margin-bottom: 0.5rem;">
      Click any person to open their profile. Drag to pan, scroll to zoom. Solid
      line = biological, dashed = adoptive/step, pink line = partnership.
    </div>
    <div class="tree-container" id="tree-container"></div>

    <script src="https://cdn.jsdelivr.net/npm/d3@7"></script>
    <script src="/tree.js"></script>
  </Layout>
);

// ---------- Agent Review Queue ----------

const ReviewItemCard: FC<{ item: PendingReviewItem }> = ({ item }) => (
  <article class="card" id={`review-fact-${item.fact_id}`}>
    <div class="card-header">
      <div>
        <a href={`/people/${item.person_id}`}>
          <strong>{item.person_name}</strong>
        </a>{" "}
        &middot; <span class="badge badge-amber">proposed by agent</span>
      </div>
      <span class="meta">Fact #{item.fact_id}</span>
    </div>

    <p style="margin-bottom: 0.4rem;">
      <strong>{item.type}:</strong> {item.value}
      {item.date ? ` (${item.date})` : ""}
      {item.place ? ` — ${item.place}` : ""}
    </p>

    {item.note_id ? (
      <div class="note-snippet">
        <div class="meta" style="margin-bottom: 0.25rem;">
          Source Note #{item.note_id}:{" "}
          <strong>{item.note_title || "Untitled"}</strong>
          {item.note_source ? ` (${item.note_source})` : ""}
        </div>
        {item.note_body}
      </div>
    ) : (
      <p class="meta">No linked source note.</p>
    )}

    <div class="review-actions">
      <button
        type="button"
        hx-post={`/review/${item.fact_id}/approve`}
        hx-vals={JSON.stringify({ confidence: "likely" })}
        hx-target={`#review-fact-${item.fact_id}`}
        hx-swap="outerHTML"
      >
        Approve (Likely)
      </button>
      <button
        type="button"
        class="secondary"
        hx-post={`/review/${item.fact_id}/approve`}
        hx-vals={JSON.stringify({ confidence: "unverified" })}
        hx-target={`#review-fact-${item.fact_id}`}
        hx-swap="outerHTML"
      >
        Approve (Unverified)
      </button>
      <button
        type="button"
        class="contrast outline"
        hx-post={`/review/${item.fact_id}/reject`}
        hx-target={`#review-fact-${item.fact_id}`}
        hx-swap="outerHTML"
      >
        Reject
      </button>
    </div>
  </article>
);

const ReviewPage: FC<{ items: PendingReviewItem[]; pendingCount: number }> = ({
  items,
  pendingCount,
}) => (
  <Layout
    title="Agent Review Queue"
    activeNav="review"
    pendingCount={pendingCount}
  >
    <h2>Agent Review Queue</h2>
    <p class="meta">
      Facts proposed by an AI research agent appear here for human verification
      before becoming part of the family record.
    </p>
    {items.length === 0 ? (
      <article class="card">
        <p style="margin: 0;">
          All caught up! No agent-proposed facts are pending review.
        </p>
      </article>
    ) : (
      <div>
        {items.map((item) => (
          <ReviewItemCard item={item} />
        ))}
      </div>
    )}
  </Layout>
);

const ReviewStatusCard: FC<{ message: string }> = ({ message }) => (
  <article class="card" style="opacity: 0.7;">
    <p style="margin: 0;">{message}</p>
  </article>
);

// Public rendering surface for pure .ts route handlers
export const views = {
  inbox: (props: Parameters<typeof InboxPage>[0]) => <InboxPage {...props} />,
  noteCard: (props: Parameters<typeof NoteCard>[0]) => <NoteCard {...props} />,
  notesList: (props: Parameters<typeof NotesList>[0]) => (
    <NotesList {...props} />
  ),
  peopleList: (props: Parameters<typeof PeopleListPage>[0]) => (
    <PeopleListPage {...props} />
  ),
  personProfile: (props: Parameters<typeof PersonProfilePage>[0]) => (
    <PersonProfilePage {...props} />
  ),
  tree: (props: Parameters<typeof TreePage>[0]) => <TreePage {...props} />,
  review: (props: Parameters<typeof ReviewPage>[0]) => (
    <ReviewPage {...props} />
  ),
  reviewStatus: (message: string) => <ReviewStatusCard message={message} />,
};
