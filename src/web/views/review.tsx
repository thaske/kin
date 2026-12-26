import type { FC } from "hono/jsx";
import type { PendingReviewItem } from "../../domain/review";
import { Layout } from "./layout";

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

export const ReviewPage: FC<{
  items: PendingReviewItem[];
  pendingCount: number;
}> = ({ items, pendingCount }) => (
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

export const ReviewStatusCard: FC<{ message: string }> = ({ message }) => (
  <article class="card" style="opacity: 0.7;">
    <p style="margin: 0;">{message}</p>
  </article>
);

export function renderReviewPage(props: Parameters<typeof ReviewPage>[0]) {
  return <ReviewPage {...props} />;
}

export function renderReviewStatusCard(message: string) {
  return <ReviewStatusCard message={message} />;
}
