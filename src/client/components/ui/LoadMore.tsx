import { useEffect, useEffectEvent, useRef } from "react";
import type { MoreItems } from "../../lib/lazyList";
import { Button } from "./primitives";

/** Goes after a list: brings in the rest as the reader nears the end. */
export function LoadMore({ more }: { more: MoreItems }) {
  const { count, hasMore, loading, failed } = more;
  const sentinel = useRef<HTMLDivElement>(null);
  const load = useEffectEvent(more.load);
  const ready = hasMore && !loading && !failed;

  // Watching afresh after each load keeps going until the end is out of reach.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `count` restarts it
  useEffect(() => {
    if (!ready || !sentinel.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) load();
    });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [ready, count]);

  if (!hasMore) return null;
  return (
    <div className="relative py-2 text-center">
      {/* Reaches up over the list, so loading starts before its end shows.
          A root margin would not work inside a scrolling panel. */}
      <div
        ref={sentinel}
        aria-hidden
        className="pointer-events-none invisible absolute bottom-0 left-0 h-[600px] w-px"
      />
      <Button variant="ghost" size="sm" disabled={loading} onClick={more.load}>
        {loading ? "Loading..." : failed ? "Try again" : "Show more"}
      </Button>
    </div>
  );
}
