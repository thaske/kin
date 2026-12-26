import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GitFork,
  Leaf,
  Users,
} from "lucide-react";
import { Avatar } from "../components/ui/primitives";
import { cn, formatLifespan, fullName } from "../lib/utils";
import {
  type LayoutNode,
  NODE_HEIGHT,
  NODE_WIDTH,
  type TreeLayout,
} from "./layout";

export function TreeEdgesSvg({
  layout,
  lineage,
}: {
  layout: TreeLayout;
  lineage: Set<number> | null;
}) {
  return (
    <svg
      className="pointer-events-none overflow-visible"
      style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1 }}
      aria-hidden="true"
    >
      {/* Parent-child orthogonal buses */}
      {layout.familyBuses.map((bus) => {
        const busHighlighted =
          !lineage ||
          bus.parentIds.some((id) => lineage.has(id)) ||
          bus.drops.some((d) => lineage.has(d.childId));

        return (
          <g
            key={bus.id}
            opacity={busHighlighted ? 1 : 0.22}
            className="transition-opacity duration-200"
          >
            {/* Subtle canvas-colored halo so crossing lines stay visually distinct */}
            <line
              x1={bus.originX}
              y1={bus.originY}
              x2={bus.originX}
              y2={bus.railY}
              stroke="#FAF9F6"
              strokeWidth={5}
            />
            {bus.railMaxX > bus.railMinX ? (
              <line
                x1={bus.railMinX}
                y1={bus.railY}
                x2={bus.railMaxX}
                y2={bus.railY}
                stroke="#FAF9F6"
                strokeWidth={5}
              />
            ) : null}
            {bus.drops.map((drop) => (
              <line
                key={`halo-${bus.id}-${drop.childKey}`}
                x1={drop.x}
                y1={bus.railY}
                x2={drop.x}
                y2={drop.topY}
                stroke="#FAF9F6"
                strokeWidth={5}
              />
            ))}

            <line
              x1={bus.originX}
              y1={bus.originY}
              x2={bus.originX}
              y2={bus.railY}
              stroke="#9C9488"
              strokeWidth={2}
            />
            {bus.railMaxX > bus.railMinX ? (
              <line
                x1={bus.railMinX}
                y1={bus.railY}
                x2={bus.railMaxX}
                y2={bus.railY}
                stroke="#9C9488"
                strokeWidth={2}
              />
            ) : null}
            {bus.drops.map((drop) => {
              const dropHighlighted = !lineage || lineage.has(drop.childId);
              return (
                <line
                  key={`${bus.id}-${drop.childKey}`}
                  x1={drop.x}
                  y1={bus.railY}
                  x2={drop.x}
                  y2={drop.topY}
                  stroke={dropHighlighted ? "#78716C" : "#C7C0B2"}
                  strokeWidth={2}
                  strokeDasharray={
                    drop.type === "biological" ? undefined : "5 4"
                  }
                />
              );
            })}
          </g>
        );
      })}

      {/* Couple / partnership horizontal connectors */}
      {layout.coupleBars.map((bar) => {
        const highlighted =
          !lineage || lineage.has(bar.personAId) || lineage.has(bar.personBId);
        return (
          <g
            key={bar.id}
            opacity={highlighted ? 1 : 0.22}
            className="transition-opacity duration-200"
          >
            <line
              x1={bar.x1}
              y1={bar.y}
              x2={bar.x2}
              y2={bar.y}
              stroke="#B57B6E"
              strokeWidth={2.5}
              strokeDasharray={bar.type === "married" ? undefined : "5 4"}
            />
            <circle
              cx={bar.midX}
              cy={bar.y}
              r={4}
              fill="#FAF9F6"
              stroke="#B57B6E"
              strokeWidth={2}
            />
          </g>
        );
      })}
    </svg>
  );
}

const EXPANDER_BASE =
  "absolute z-20 flex items-center justify-center gap-0.5 rounded-full border border-[#D6D0C4] bg-[#FAF9F6] text-[10px] font-semibold text-[#57534E] shadow-xs transition-colors hover:border-[#2D6A4F] hover:bg-[#E6F4EC] hover:text-[#1B4332] cursor-pointer";

function ParentsExpanderButton({
  expanded,
  onClick,
}: {
  expanded: boolean;
  onClick: () => void;
}) {
  const label = expanded ? "Hide parents" : "Show parents";
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-expanded={expanded}
      aria-label={label}
      title={label}
      className={cn(
        EXPANDER_BASE,
        "-top-3 left-1/2 h-5 min-w-6 -translate-x-1/2 px-1",
      )}
    >
      {expanded ? (
        <ChevronDown className="h-3 w-3" />
      ) : (
        <ChevronUp className="h-3 w-3" />
      )}
    </button>
  );
}

function FocusTreeButton({
  personName,
  onClick,
}: {
  personName: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={`View ${personName}'s tree`}
      title={`Center tree on ${personName}`}
      className={cn(
        EXPANDER_BASE,
        "-top-3 left-1/2 h-5 -translate-x-1/2 px-1.5",
      )}
    >
      <GitFork className="h-2.5 w-2.5 rotate-180" />
    </button>
  );
}

function ChildrenExpanderButton({
  expanded,
  count,
  onClick,
}: {
  expanded: boolean;
  count: number;
  onClick: () => void;
}) {
  const label = expanded
    ? "Hide children"
    : `Show ${count} ${count === 1 ? "child" : "children"}`;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-expanded={expanded}
      aria-label={label}
      title={label}
      className={cn(
        EXPANDER_BASE,
        "-bottom-3 left-1/2 h-5 min-w-6 -translate-x-1/2 px-1.5 tabular-nums",
      )}
    >
      {expanded ? (
        <ChevronUp className="h-3 w-3" />
      ) : (
        <>
          <ChevronDown className="h-3 w-3" />
          <span>{count}</span>
        </>
      )}
    </button>
  );
}

function SiblingsExpanderButton({
  expanded,
  count,
  side,
  onClick,
}: {
  expanded: boolean;
  count: number;
  side: "left" | "right";
  onClick: () => void;
}) {
  const label = expanded
    ? "Hide siblings"
    : `Show ${count} ${count === 1 ? "sibling" : "siblings"}`;
  const pointsLeft =
    (side === "left" && !expanded) || (side === "right" && expanded);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-expanded={expanded}
      aria-label={label}
      title={label}
      className={cn(
        EXPANDER_BASE,
        "top-1/2 h-6 min-w-5 -translate-y-1/2 px-1 tabular-nums",
        side === "left" ? "-left-3" : "-right-3",
      )}
    >
      {!expanded && side === "right" ? <span>{count}</span> : null}
      {pointsLeft ? (
        <ChevronLeft className="h-3 w-3" />
      ) : (
        <ChevronRight className="h-3 w-3" />
      )}
      {!expanded && side === "left" ? <span>{count}</span> : null}
    </button>
  );
}

function ExtraSpousesButton({
  totalCount,
  hiddenCount,
  onClick,
}: {
  totalCount: number;
  hiddenCount: number;
  onClick: () => void;
}) {
  const label =
    hiddenCount > 0
      ? `Show ${hiddenCount} more partner${hiddenCount > 1 ? "s" : ""}`
      : "Hide extra partners";
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
      className={cn(
        EXPANDER_BASE,
        "-bottom-2.5 right-2 h-5 px-1.5 tabular-nums",
      )}
    >
      <Users className="h-2.5 w-2.5" />
      <span>{totalCount}</span>
    </button>
  );
}

function NodeExpanderButtons({
  node,
  onToggleParents,
  onToggleChildren,
  onToggleSiblings,
  onFocusTree,
  onToggleExtraSpouses,
}: {
  node: LayoutNode;
  onToggleParents: (node: LayoutNode) => void;
  onToggleChildren: (node: LayoutNode) => void;
  onToggleSiblings: (node: LayoutNode) => void;
  onFocusTree: (personId: number) => void;
  onToggleExtraSpouses: (node: LayoutNode) => void;
}) {
  const { parents, children, siblings, focusTree, extraSpouses } =
    node.expanders;
  const hiddenSpouseCount =
    extraSpouses?.filter((sp) => !sp.visible).length ?? 0;

  return (
    <>
      {parents ? (
        <ParentsExpanderButton
          expanded={parents.expanded}
          onClick={() => onToggleParents(node)}
        />
      ) : null}
      {!parents && focusTree ? (
        <FocusTreeButton
          personName={fullName(node.person)}
          onClick={() => onFocusTree(node.personId)}
        />
      ) : null}
      {children ? (
        <ChildrenExpanderButton
          expanded={children.expanded}
          count={children.count}
          onClick={() => onToggleChildren(node)}
        />
      ) : null}
      {siblings ? (
        <SiblingsExpanderButton
          expanded={siblings.expanded}
          count={siblings.count}
          side={siblings.side}
          onClick={() => onToggleSiblings(node)}
        />
      ) : null}
      {extraSpouses && extraSpouses.length > 1 ? (
        <ExtraSpousesButton
          totalCount={extraSpouses.length}
          hiddenCount={hiddenSpouseCount}
          onClick={() => onToggleExtraSpouses(node)}
        />
      ) : null}
    </>
  );
}

function cardSurfaceClass(isFocus: boolean, selected: boolean): string {
  if (isFocus) {
    return selected
      ? "border-[#1B4332] bg-[#1B4332] text-white ring-4 ring-[#2D6A4F]/25 shadow-lg"
      : "border-[#1B4332] bg-[#1B4332] text-white shadow-md hover:bg-[#24533E]";
  }
  return selected
    ? "border-[#2D6A4F] bg-white ring-4 ring-[#2D6A4F]/15 shadow-lg"
    : "border-[#DDD7CB] bg-white shadow-xs hover:border-[#2D6A4F]/70 hover:shadow-md";
}

export function TreePersonCard({
  node,
  selected,
  dimmed,
  onSelect,
  onToggleParents,
  onToggleChildren,
  onToggleSiblings,
  onFocusTree,
  onToggleExtraSpouses,
}: {
  node: LayoutNode;
  selected: boolean;
  dimmed: boolean;
  onSelect: (id: number) => void;
  onToggleParents: (node: LayoutNode) => void;
  onToggleChildren: (node: LayoutNode) => void;
  onToggleSiblings: (node: LayoutNode) => void;
  onFocusTree: (personId: number) => void;
  onToggleExtraSpouses: (node: LayoutNode) => void;
}) {
  const { person, x, y } = node;
  const isFocus = node.role === "focus";
  const lifespan = formatLifespan(person.birth_date, person.death_date);

  return (
    <div
      style={{
        position: "absolute",
        left: x - NODE_WIDTH / 2,
        top: y - NODE_HEIGHT / 2,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      }}
      className={cn("select-none", selected && "z-10", dimmed && "opacity-35")}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(person.id);
        }}
        title={fullName(person)}
        className={cn(
          "group flex h-full w-full flex-col items-center rounded-xl border p-1.5 text-center transition-all duration-200 cursor-pointer",
          cardSurfaceClass(isFocus, selected),
        )}
      >
        <Avatar
          person={person}
          className={cn(
            "h-[78px] w-[78px] rounded-lg text-lg",
            isFocus && "border-white/15",
          )}
        />
        <div className="mt-1.5 flex w-full min-w-0 flex-1 flex-col justify-center px-0.5">
          <div
            className={cn(
              "truncate text-[11.5px] font-semibold leading-tight",
              isFocus ? "text-white" : "text-[#1C1917]",
            )}
          >
            {person.first_name}
          </div>
          {person.last_name ? (
            <div
              className={cn(
                "truncate text-[11.5px] font-semibold leading-tight",
                isFocus ? "text-white/95" : "text-[#1C1917]",
              )}
            >
              {person.last_name}
            </div>
          ) : null}
          {lifespan ? (
            <div
              className={cn(
                "mt-0.5 truncate text-[10px] leading-tight tabular-nums",
                isFocus ? "text-[#CDE5D7]" : "text-[#78716C]",
              )}
            >
              {lifespan}
            </div>
          ) : null}
        </div>
      </button>

      {person.pending_hint_count > 0 ? (
        <span
          title={`${person.pending_hint_count} pending hint${person.pending_hint_count > 1 ? "s" : ""}`}
          className="pointer-events-none absolute -right-2 -top-2 z-20 flex h-5 min-w-5 items-center justify-center gap-0.5 rounded-full border border-[#B7DEC8] bg-[#E6F4EC] px-1 text-[10px] font-bold text-[#1B4332] shadow-xs"
        >
          <Leaf className="h-2.5 w-2.5" />
          {person.pending_hint_count}
        </span>
      ) : null}

      <NodeExpanderButtons
        node={node}
        onToggleParents={onToggleParents}
        onToggleChildren={onToggleChildren}
        onToggleSiblings={onToggleSiblings}
        onFocusTree={onFocusTree}
        onToggleExtraSpouses={onToggleExtraSpouses}
      />
    </div>
  );
}
