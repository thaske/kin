import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GitFork,
  Link2,
  Plus,
  Users,
} from "lucide-react";
import { Avatar } from "../../components/ui/primitives";
import { cn, formatLifespan, fullName } from "../../lib/utils";
import {
  type FamilyBus,
  type LayoutNode,
  NODE_HEIGHT,
  NODE_WIDTH,
  type ParentSlot,
  type TreeLayout,
} from "./layout";
import { getConnectorStrokeWidths } from "./viewport";

const BUS_CORNER_RADIUS = 8;
/** Lines leading to a parent nobody has recorded yet. */
const MISSING_STROKE = "var(--color-ink-faint)";

export interface BusSvgGeometry {
  stemPath: string;
  railPath: string | null;
  dropPaths: Array<{
    childId: number;
    childKey: string;
    type: FamilyBus["drops"][number]["type"];
    d: string;
  }>;
}

export function buildBusPaths(bus: FamilyBus): BusSvgGeometry {
  const { originX, originY, railY, railMinX, railMaxX, drops } = bus;
  const railSpan = railMaxX - railMinX;

  if (railSpan < 0.5) {
    return {
      stemPath: `M ${originX} ${originY} V ${railY}`,
      railPath: null,
      dropPaths: drops.map((drop) => ({
        childId: drop.childId,
        childKey: drop.childKey,
        type: drop.type,
        d: `M ${drop.x} ${railY} V ${drop.topY}`,
      })),
    };
  }

  const originAtLeft = Math.abs(originX - railMinX) < 0.5;
  const originAtRight = Math.abs(originX - railMaxX) < 0.5;
  const stemVert = Math.max(0, railY - originY);

  let railStartX = railMinX;
  let railEndX = railMaxX;
  let stemPath = `M ${originX} ${originY} V ${railY}`;

  if (originAtLeft) {
    const r = Math.min(BUS_CORNER_RADIUS, railSpan / 2, stemVert);
    if (r > 0.5) {
      stemPath = `M ${originX} ${originY} V ${railY - r} Q ${originX} ${railY} ${originX + r} ${railY}`;
      railStartX = Math.max(railStartX, railMinX + r);
    }
  } else if (originAtRight) {
    const r = Math.min(BUS_CORNER_RADIUS, railSpan / 2, stemVert);
    if (r > 0.5) {
      stemPath = `M ${originX} ${originY} V ${railY - r} Q ${originX} ${railY} ${originX - r} ${railY}`;
      railEndX = Math.min(railEndX, railMaxX - r);
    }
  }

  const dropPaths = drops.map((drop) => {
    const dropVert = Math.max(0, drop.topY - railY);
    const atLeft = !originAtLeft && Math.abs(drop.x - railMinX) < 0.5;
    const atRight = !originAtRight && Math.abs(drop.x - railMaxX) < 0.5;

    if (atLeft) {
      const r = Math.min(BUS_CORNER_RADIUS, railSpan / 2, dropVert);
      if (r > 0.5) {
        railStartX = Math.max(railStartX, railMinX + r);
        return {
          childId: drop.childId,
          childKey: drop.childKey,
          type: drop.type,
          d: `M ${railMinX + r} ${railY} Q ${railMinX} ${railY} ${railMinX} ${railY + r} V ${drop.topY}`,
        };
      }
    } else if (atRight) {
      const r = Math.min(BUS_CORNER_RADIUS, railSpan / 2, dropVert);
      if (r > 0.5) {
        railEndX = Math.min(railEndX, railMaxX - r);
        return {
          childId: drop.childId,
          childKey: drop.childKey,
          type: drop.type,
          d: `M ${railMaxX - r} ${railY} Q ${railMaxX} ${railY} ${railMaxX} ${railY + r} V ${drop.topY}`,
        };
      }
    }

    return {
      childId: drop.childId,
      childKey: drop.childKey,
      type: drop.type,
      d: `M ${drop.x} ${railY} V ${drop.topY}`,
    };
  });

  const railPath =
    railEndX - railStartX > 0.1
      ? `M ${railStartX} ${railY} H ${railEndX}`
      : null;

  return { stemPath, railPath, dropPaths };
}

export function TreeEdgesSvg({
  layout,
  lineage,
  scale = 1,
}: {
  layout: TreeLayout;
  lineage: Set<number> | null;
  scale?: number;
}) {
  const widths = getConnectorStrokeWidths(scale);

  return (
    <svg
      className="pointer-events-none overflow-visible"
      style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1 }}
      aria-hidden="true"
    >
      {/* Parent-child orthogonal buses with rounded corners */}
      {layout.familyBuses.map((bus) => {
        const busHighlighted =
          !lineage ||
          bus.parentIds.some((id) => lineage.has(id)) ||
          bus.drops.some((d) => lineage.has(d.childId));
        const geom = buildBusPaths(bus);
        const stroke = bus.missing ? MISSING_STROKE : "var(--color-ink-subtle)";
        const dash = bus.missing ? "5 4" : undefined;

        return (
          <g
            key={bus.id}
            opacity={busHighlighted ? 1 : 0.22}
            className="transition-opacity duration-200"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            {/* Subtle canvas-colored halo so crossing lines stay visually distinct */}
            <path
              d={geom.stemPath}
              stroke="var(--color-panel)"
              strokeWidth={widths.halo}
            />
            {geom.railPath ? (
              <path
                d={geom.railPath}
                stroke="var(--color-panel)"
                strokeWidth={widths.halo}
              />
            ) : null}
            {geom.dropPaths.map((drop) => (
              <path
                key={`halo-${bus.id}-${drop.childKey}`}
                d={drop.d}
                stroke="var(--color-panel)"
                strokeWidth={widths.halo}
              />
            ))}

            <path
              d={geom.stemPath}
              stroke={stroke}
              strokeWidth={widths.bus}
              strokeDasharray={dash}
            />
            {geom.railPath ? (
              <path
                d={geom.railPath}
                stroke={stroke}
                strokeWidth={widths.bus}
                strokeDasharray={dash}
              />
            ) : null}
            {geom.dropPaths.map((drop) => {
              const dropHighlighted = !lineage || lineage.has(drop.childId);
              return (
                <path
                  key={`${bus.id}-${drop.childKey}`}
                  d={drop.d}
                  stroke={dropHighlighted ? stroke : "var(--color-line-bold)"}
                  strokeWidth={widths.bus}
                  strokeDasharray={drop.type === "biological" ? dash : "5 4"}
                />
              );
            })}
          </g>
        );
      })}

      {/* From a known parent to the empty slot beside them */}
      {layout.parentSlots.map((slot) =>
        slot.bar ? (
          <line
            key={slot.key}
            x1={slot.bar.x1}
            y1={slot.y}
            x2={slot.bar.x2}
            y2={slot.y}
            stroke={MISSING_STROKE}
            strokeWidth={widths.couple}
            strokeDasharray="5 4"
            opacity={!lineage || lineage.has(slot.childId) ? 1 : 0.22}
            className="transition-opacity duration-200"
          />
        ) : null,
      )}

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
              stroke="var(--color-union)"
              strokeWidth={widths.couple}
              strokeDasharray={bar.type === "partner" ? "5 4" : undefined}
            />
            <circle
              cx={bar.midX}
              cy={bar.y}
              r={widths.ringRadius}
              fill="var(--color-panel)"
              stroke="var(--color-union)"
              strokeWidth={widths.bus}
            />
            {bar.type === "divorced" ? (
              // Two strokes across the line, as family charts mark a divorce.
              <path
                d={[-2, 2]
                  .map((dx) => {
                    const x = (bar.midX + widths.ringRadius + bar.x2) / 2 + dx;
                    return `M ${x - 2} ${bar.y + 5} L ${x + 2} ${bar.y - 5}`;
                  })
                  .join(" ")}
                stroke="var(--color-union)"
                strokeWidth={widths.bus}
              />
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

const EXPANDER_BASE =
  "absolute z-20 flex items-center justify-center gap-0.5 rounded-full border border-line-strong bg-panel text-[10px] font-semibold text-ink-muted shadow-xs transition-colors hover:border-leaf hover:bg-leaf-wash hover:text-leaf-dark cursor-pointer";

function ParentsExpanderButton({
  expanded,
  known,
  onClick,
}: {
  expanded: boolean;
  /** Whether any parent is recorded; if not, this reveals the empty slot. */
  known: boolean;
  onClick: () => void;
}) {
  const label = expanded
    ? "Hide parents"
    : known
      ? "Show parents"
      : "Add parents";
  const CollapsedIcon = known ? ChevronUp : Plus;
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
        <CollapsedIcon className="h-3 w-3" />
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
        "-bottom-3.5 left-1/2 h-5 min-w-6 -translate-x-1/2 px-1.5 leading-none tabular-nums",
      )}
    >
      {expanded ? (
        <ChevronUp className="h-3 w-3 shrink-0" />
      ) : (
        <>
          <ChevronDown className="-mx-0.5 h-3 w-3 shrink-0" />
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
        "top-1/2 h-6 min-w-5 -translate-y-1/2 px-1.5 leading-none tabular-nums",
        side === "left" ? "-left-3" : "-right-3",
      )}
    >
      {!expanded && side === "right" ? <span>{count}</span> : null}
      {pointsLeft ? (
        <ChevronLeft className="-mx-1 h-3 w-3 shrink-0" />
      ) : (
        <ChevronRight className="-mx-1 h-3 w-3 shrink-0" />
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
        "-bottom-3.5 right-2 h-5 px-1.5 tabular-nums",
      )}
    >
      <Users className="h-2.5 w-2.5" />
      <span>{totalCount}</span>
    </button>
  );
}

function DuplicateLinkButton({
  count,
  onClick,
}: {
  count: number;
  onClick: () => void;
}) {
  const label = `Appears ${count} times in this view — jump to next`;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      title={label}
      className={cn(EXPANDER_BASE, "-right-2 -top-2 h-5 w-5")}
    >
      <Link2 className="h-2.5 w-2.5" />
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
  onJumpToDuplicate,
}: {
  node: LayoutNode;
  onToggleParents: (node: LayoutNode) => void;
  onToggleChildren: (node: LayoutNode) => void;
  onToggleSiblings: (node: LayoutNode) => void;
  onFocusTree: (personId: number) => void;
  onToggleExtraSpouses: (node: LayoutNode) => void;
  onJumpToDuplicate: (node: LayoutNode) => void;
}) {
  const { parents, children, siblings, focusTree, extraSpouses } =
    node.expanders;
  const hiddenSpouseCount =
    extraSpouses?.filter((sp) => !sp.visible).length ?? 0;

  return (
    <>
      {node.duplicateCount > 1 ? (
        <DuplicateLinkButton
          count={node.duplicateCount}
          onClick={() => onJumpToDuplicate(node)}
        />
      ) : null}
      {parents ? (
        <ParentsExpanderButton
          expanded={parents.expanded}
          known={parents.count > 0}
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
      ? "border-leaf-fill-dark bg-leaf-fill-dark text-white ring-4 ring-leaf/25 tree-focus-depth"
      : "border-leaf-fill-dark bg-leaf-fill-dark text-white tree-focus-depth";
  }
  return selected
    ? "border-leaf bg-surface ring-4 ring-leaf/15 tree-card-depth-selected"
    : "border-line-strong bg-surface tree-card-depth hover:border-leaf/70";
}

export function TreePersonCard({
  node,
  selected,
  dimmed,
  onSelect,
  onRecentre,
  onToggleParents,
  onToggleChildren,
  onToggleSiblings,
  onFocusTree,
  onToggleExtraSpouses,
  onJumpToDuplicate,
}: {
  node: LayoutNode;
  selected: boolean;
  dimmed: boolean;
  onSelect: (node: LayoutNode) => void;
  /** Double-click: draw the tree around this person. */
  onRecentre: (id: number) => void;
  onToggleParents: (node: LayoutNode) => void;
  onToggleChildren: (node: LayoutNode) => void;
  onToggleSiblings: (node: LayoutNode) => void;
  onFocusTree: (personId: number) => void;
  onToggleExtraSpouses: (node: LayoutNode) => void;
  onJumpToDuplicate: (node: LayoutNode) => void;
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
          onSelect(node);
        }}
        onDoubleClick={() => onRecentre(person.id)}
        aria-label={fullName(person)}
        title={fullName(person)}
        className={cn(
          "group flex h-full w-full flex-col items-center rounded-xl border p-1 text-center transition-all duration-200 cursor-pointer",
          cardSurfaceClass(isFocus, selected),
        )}
      >
        <Avatar
          person={person}
          className={cn(
            "h-[78px] w-[78px] rounded-lg text-lg",
            isFocus && "outline-white/20",
          )}
        />
        <div className="mt-1 flex w-full min-w-0 flex-1 flex-col justify-center">
          <div
            className={cn(
              "truncate text-[11.5px] font-semibold leading-tight",
              isFocus ? "text-white" : "text-ink",
            )}
          >
            {person.first_name.length > 12 && person.last_name
              ? person.first_name.split(" ")[0]
              : person.first_name}
          </div>
          {person.last_name ? (
            <div
              className={cn(
                "truncate text-[11.5px] font-semibold leading-tight",
                isFocus ? "text-white/95" : "text-ink",
              )}
            >
              {person.last_name}
            </div>
          ) : null}
          {lifespan ? (
            <div
              className={cn(
                "mt-0.5 truncate text-[10px] leading-tight tabular-nums",
                isFocus ? "text-leaf-pale" : "text-ink-subtle",
              )}
            >
              {lifespan}
            </div>
          ) : null}
        </div>
      </button>

      <NodeExpanderButtons
        node={node}
        onToggleParents={onToggleParents}
        onToggleChildren={onToggleChildren}
        onToggleSiblings={onToggleSiblings}
        onFocusTree={onFocusTree}
        onToggleExtraSpouses={onToggleExtraSpouses}
        onJumpToDuplicate={onJumpToDuplicate}
      />
    </div>
  );
}

/** Empty place for an unrecorded parent; each button adds one. */
export function ParentSlotCard({
  slot,
  childName,
  dimmed,
  onAdd,
}: {
  slot: ParentSlot;
  childName: string;
  dimmed: boolean;
  onAdd: (slot: ParentSlot, missing: ParentSlot["missing"][number]) => void;
}) {
  return (
    <div
      style={{
        position: "absolute",
        left: slot.x - NODE_WIDTH / 2,
        top: slot.y - NODE_HEIGHT / 2,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      }}
      className={cn("flex select-none flex-col gap-2", dimmed && "opacity-35")}
    >
      {slot.missing.map((missing) => (
        <button
          key={missing}
          type="button"
          onClick={() => onAdd(slot, missing)}
          aria-label={`Add ${missing} of ${childName}`}
          title={`Add ${missing} of ${childName}`}
          className="flex w-full flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-panel/60 text-[11px] font-medium text-ink-muted transition-colors hover:border-leaf hover:bg-leaf-wash hover:text-leaf-dark cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add {missing}
        </button>
      ))}
    </div>
  );
}
