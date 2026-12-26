import type { FC } from "hono/jsx";
import type { FactWithNotes } from "../../domain/facts";
import type { Note, NoteOption } from "../../domain/notes";
import {
  fullName,
  type Person,
  type PersonOption,
  type PersonSummary,
} from "../../domain/people";
import type { PersonProfile } from "../../domain/profile";
import type { RelatedPerson } from "../../domain/relationships";
import { badgeClass, Layout } from "./layout";

export const PeopleListPage: FC<{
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
  candidates: PersonOption[];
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
  candidates: PersonOption[];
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
  allNotes: NoteOption[];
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
                rel="noopener"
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

export const PersonProfilePage: FC<{
  profile: PersonProfile;
  allPeople: PersonOption[];
  allNotes: NoteOption[];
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

export function renderPeopleListPage(
  props: Parameters<typeof PeopleListPage>[0],
) {
  return <PeopleListPage {...props} />;
}

export function renderPersonProfilePage(
  props: Parameters<typeof PersonProfilePage>[0],
) {
  return <PersonProfilePage {...props} />;
}
