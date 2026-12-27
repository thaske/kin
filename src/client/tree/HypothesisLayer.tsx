import type { TreePerson } from "../../shared/types";
import { Avatar } from "../components/ui/primitives";
import { cn, fullName } from "../lib/utils";
import type { layoutHypotheses } from "./hypothesisLayout";
import { NODE_HEIGHT, NODE_WIDTH } from "./layout";

export function HypothesisLayer({
  overlay,
  people,
  lineage,
  revealedId,
  onReview,
}: {
  overlay: ReturnType<typeof layoutHypotheses>;
  people: Map<number, TreePerson>;
  /** While someone is selected, connections away from their line recede. */
  lineage: ReadonlySet<number> | null;
  /** The one just asked for, which stands out until the tree is clicked. */
  revealedId: number | null;
  onReview: (id: number) => void;
}) {
  if (!overlay.connections.length) return null;
  const dimmed = new Set(
    overlay.connections
      .filter(
        ({ item }) =>
          lineage &&
          !lineage.has(item.person_id) &&
          !lineage.has(item.relative_id),
      )
      .map(({ item }) => item.id),
  );
  return (
    <>
      <svg
        aria-hidden="true"
        className="absolute overflow-visible pointer-events-none"
        width="1"
        height="1"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="2.5"
        strokeDasharray="1 6"
        style={{ color: "var(--color-status-researching)" }}
      >
        {overlay.connections.map(({ item, path }) => (
          <path
            key={item.id}
            d={path}
            strokeWidth={item.id === revealedId ? 4.5 : undefined}
            opacity={dimmed.has(item.id) ? 0.35 : undefined}
          />
        ))}
      </svg>
      {[...overlay.candidates.values()].map(
        ({ person, x, y, label, hypothesisId }) => (
          <button
            key={person.id}
            type="button"
            onClick={() => onReview(hypothesisId)}
            title={`Possible ${label.toLowerCase()}: ${fullName(person)}`}
            className={cn(
              "absolute flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dotted border-status-researching bg-surface px-1 text-center text-ink hover:bg-status-researching-wash cursor-pointer",
              dimmed.has(hypothesisId) && "opacity-35",
              hypothesisId === revealedId &&
                "bg-status-researching-wash ring-4 ring-status-researching/25",
            )}
            style={{
              left: x - NODE_WIDTH / 2,
              top: y - NODE_HEIGHT / 2,
              width: NODE_WIDTH,
              height: NODE_HEIGHT,
            }}
          >
            <Avatar person={person} className="size-12 rounded-lg text-sm" />
            <span className="w-full text-[11.5px] font-semibold leading-tight">
              <span className="block truncate">{person.first_name}</span>
              <span className="block truncate">{person.last_name}</span>
            </span>
            <span className="text-[10px] font-medium text-status-researching">
              {label}?
            </span>
          </button>
        ),
      )}
      {overlay.connections.map(({ item, badge }) => {
        const person = people.get(item.person_id),
          relative = people.get(item.relative_id);
        if (!person || !relative) return null;
        const title = `Review hypothesis: ${fullName(person)} and ${fullName(relative)} (${item.confidence} confidence)`;
        return (
          <button
            type="button"
            key={item.id}
            aria-label={title}
            title={title}
            onClick={() => onReview(item.id)}
            style={{ left: badge.x, top: badge.y }}
            className={cn(
              "absolute z-10 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-status-researching bg-status-researching-wash text-sm font-bold text-status-researching cursor-pointer hover:scale-110",
              dimmed.has(item.id) && "opacity-35",
              item.id === revealedId &&
                "scale-125 bg-status-researching text-surface ring-4 ring-status-researching/25",
            )}
          >
            ?
          </button>
        );
      })}
    </>
  );
}
