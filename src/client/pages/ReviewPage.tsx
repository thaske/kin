import { api } from "../api";
import { HintCard } from "../components/HintCard";
import { LoadMore } from "../components/ui/LoadMore";
import { LoadError } from "../components/ui/primitives";
import { usePagedList } from "../lib/lazyList";

export function ReviewPage() {
  const { items, page, isPending, error, refetch, more } = usePagedList({
    queryKey: ["review", "list"],
    fetchPage: api.getReview,
    idOf: (item) => item.fact_id,
  });

  return (
    <>
      <title>
        {page?.total ? `Hints (${page.total}) - kin` : "Hints - kin"}
      </title>
      <div className="border-b border-line bg-page">
        <h1 className="mx-auto flex max-w-4xl items-center gap-2.5 px-4 py-6 text-2xl font-bold tracking-tight text-ink sm:px-6">
          Hints
          {page?.total ? (
            <span className="text-sm font-normal tracking-normal tabular-nums text-ink-subtle">
              {page.total}
            </span>
          ) : null}
        </h1>
      </div>

      <main className="mx-auto max-w-4xl px-4 pt-6 sm:px-6">
        {isPending ? (
          <p className="py-12 text-center text-sm text-ink-subtle">
            Loading hints...
          </p>
        ) : error && !page ? (
          <LoadError error={error} onRetry={refetch} />
        ) : items.length === 0 ? (
          <p className="py-12 text-center text-sm text-ink-muted">
            No pending hints.
          </p>
        ) : (
          <div className="divide-y divide-line-soft">
            {items.map((item) => (
              <HintCard
                key={item.fact_id}
                factId={item.fact_id}
                fact={item}
                notes={item.notes}
                vitals={item}
                person={{ slug: item.person_slug, name: item.person_name }}
                flat
              />
            ))}
            <LoadMore more={more} />
          </div>
        )}
      </main>
    </>
  );
}
