import { useQuery } from "@tanstack/react-query";
import { Leaf } from "lucide-react";
import { api } from "../api";
import { HintCard, NoHints } from "../components/HintCard";
import { LoadError } from "../components/ui/primitives";

export function ReviewPage() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["review"],
    queryFn: api.getReview,
  });
  const items = data?.items ?? [];

  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-8">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-leaf-wash text-leaf">
          <Leaf className="h-4 w-4" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight text-ink">Hints</h1>
        {items.length > 0 ? (
          <span className="rounded-full bg-leaf-wash px-2 py-0.5 text-xs font-medium tabular-nums text-leaf-dark">
            {items.length}
          </span>
        ) : null}
      </div>

      <div className="mt-6 space-y-4">
        {isPending ? (
          <div className="rounded-2xl border border-line bg-white p-12 text-center text-sm text-ink-subtle">
            Loading hints...
          </div>
        ) : !data ? (
          <LoadError error={error} onRetry={refetch} />
        ) : items.length === 0 ? (
          <NoHints />
        ) : (
          items.map((item) => (
            <HintCard
              key={item.fact_id}
              factId={item.fact_id}
              fact={item}
              notes={item.notes}
              vitals={item}
              person={{ id: item.person_id, name: item.person_name }}
            />
          ))
        )}
      </div>
    </main>
  );
}
