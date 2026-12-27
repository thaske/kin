import { useQuery } from "@tanstack/react-query";
import { api } from "../api";
import { HintCard } from "../components/HintCard";
import { LoadError } from "../components/ui/primitives";

export function ReviewPage() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["review"],
    queryFn: api.getReview,
  });
  const items = data?.items ?? [];

  return (
    <>
      <div className="border-b border-line bg-page">
        <h1 className="mx-auto flex max-w-4xl items-center gap-2.5 px-4 py-6 text-2xl font-bold tracking-tight text-ink sm:px-6">
          Hints
          {items.length > 0 ? (
            <span className="text-sm font-normal tracking-normal tabular-nums text-ink-subtle">
              {items.length}
            </span>
          ) : null}
        </h1>
      </div>

      <main className="mx-auto max-w-4xl px-4 pt-6 sm:px-6">
        {isPending ? (
          <p className="py-12 text-center text-sm text-ink-subtle">
            Loading hints...
          </p>
        ) : !data ? (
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
          </div>
        )}
      </main>
    </>
  );
}
