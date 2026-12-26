import { useQuery } from "@tanstack/react-query";
import {
  FilePlus2,
  HelpCircle,
  Leaf,
  Maximize2,
  Minus,
  Plus,
  UserPlus,
} from "lucide-react";
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "react-router-dom";
import { api, type TreePerson } from "../api";
import { AddNoteDialog } from "../components/AddNoteDialog";
import { CommandSearch } from "../components/CommandSearch";
import { FloatingNavPill } from "../components/NavigationChrome";
import { PersonFormDialog } from "../components/PersonFormDialog";
import { Avatar, Button } from "../components/ui/primitives";
import { cn, formatLifespan, fullName } from "../lib/utils";
import {
  computeTreeLayout,
  getLineageIds,
  NODE_HEIGHT,
  NODE_WIDTH,
  type TreeLayout,
} from "../tree/layout";
import { PersonInspectorSheet } from "../tree/PersonInspectorSheet";

interface Camera {
  x: number;
  y: number;
  scale: number;
}

function TreeEdgesSvg({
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
            {/* Vertical stem from parent/couple origin to sibling rail */}
            <line
              x1={bus.originX}
              y1={bus.originY}
              x2={bus.originX}
              y2={bus.railY}
              stroke="#9C9488"
              strokeWidth={2}
            />
            {/* Horizontal sibling rail */}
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
            {/* Vertical drops to each child */}
            {bus.drops.map((drop) => {
              const dropHighlighted = !lineage || lineage.has(drop.childId);
              return (
                <line
                  key={`${bus.id}-${drop.childId}`}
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

function TreePersonCard({
  person,
  x,
  y,
  selected,
  dimmed,
  onSelect,
}: {
  person: TreePerson;
  x: number;
  y: number;
  selected: boolean;
  dimmed: boolean;
  onSelect: (id: number) => void;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onSelect(person.id);
      }}
      style={{
        position: "absolute",
        left: x - NODE_WIDTH / 2,
        top: y - NODE_HEIGHT / 2,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
      }}
      className={cn(
        "group flex items-center gap-3 rounded-2xl border bg-white px-3.5 text-left transition-all duration-200 cursor-pointer select-none",
        selected
          ? "border-[#2D6A4F] ring-4 ring-[#2D6A4F]/15 shadow-lg z-10"
          : "border-[#DDD7CB] shadow-sm hover:border-[#2D6A4F]/60 hover:shadow-md",
        dimmed && "opacity-35",
      )}
    >
      <Avatar person={person} size="md" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13.5px] font-semibold text-[#1C1917] leading-snug">
          {fullName(person)}
        </div>
        <div className="mt-0.5 truncate text-[11px] text-[#78716C]">
          {formatLifespan(person.birth_date, person.death_date)}
        </div>
        <div className="mt-1 flex items-center gap-2 text-[10px] text-[#A8A29E]">
          <span>{person.fact_count} facts</span>
          <span>·</span>
          <span>{person.note_count} notes</span>
        </div>
      </div>

      {person.pending_hint_count > 0 ? (
        <span
          title={`${person.pending_hint_count} pending hint${person.pending_hint_count > 1 ? "s" : ""}`}
          className="absolute -right-2 -top-2 flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-full border border-[#B7DEC8] bg-[#E6F4EC] px-1.5 text-[10px] font-bold text-[#1B4332] shadow-xs"
        >
          <Leaf className="h-3 w-3" />
          {person.pending_hint_count}
        </span>
      ) : null}
    </button>
  );
}

export function TreePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const containerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    camX: number;
    camY: number;
    moved: boolean;
  }>({ active: false, startX: 0, startY: 0, camX: 0, camY: 0, moved: false });

  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const [animating, setAnimating] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [addPersonOpen, setAddPersonOpen] = useState(false);
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);
  const initializedRef = useRef(false);

  const { data: treeData, isLoading } = useQuery({
    queryKey: ["tree"],
    queryFn: api.getTree,
  });

  const layout = useMemo(
    () =>
      treeData
        ? computeTreeLayout(treeData)
        : {
            positions: new Map(),
            coupleBars: [],
            familyBuses: [],
            bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
          },
    [treeData],
  );

  const lineage = useMemo(() => {
    if (!treeData || selectedId === null) return null;
    return getLineageIds(treeData, selectedId);
  }, [treeData, selectedId]);

  const animateCamera = useCallback((next: Camera) => {
    setAnimating(true);
    setCamera(next);
    window.setTimeout(() => setAnimating(false), 280);
  }, []);

  const fitView = useCallback(
    (animate = true) => {
      const el = containerRef.current;
      if (!el || layout.positions.size === 0) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      const { minX, minY, maxX, maxY } = layout.bounds;
      const bw = Math.max(maxX - minX, NODE_WIDTH);
      const bh = Math.max(maxY - minY, NODE_HEIGHT);
      const pad = 110;
      const scale = Math.max(
        0.35,
        Math.min(1.05, (w - pad * 2) / bw, (h - pad * 2) / bh),
      );
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      const next = { x: w / 2 - cx * scale, y: h / 2 - cy * scale, scale };
      if (animate) {
        animateCamera(next);
      } else {
        setCamera(next);
      }
    },
    [layout, animateCamera],
  );

  const focusPerson = useCallback(
    (personId: number) => {
      setSelectedId(personId);
      const el = containerRef.current;
      const pos = layout.positions.get(personId);
      if (!el || !pos) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      // Offset slightly left so the right-hand inspector sheet doesn't cover the node
      const targetScreenX = w > 900 ? (w - 390) / 2 : w / 2;
      const scale = Math.max(camera.scale, 0.95);
      animateCamera({
        x: targetScreenX - pos.x * scale,
        y: h / 2 - pos.y * scale,
        scale,
      });
    },
    [layout.positions, camera.scale, animateCamera],
  );

  // Initial fit or URL ?focus=id
  useEffect(() => {
    if (layout.positions.size === 0) return;
    const focusParam = Number(searchParams.get("focus"));
    if (focusParam && layout.positions.has(focusParam)) {
      initializedRef.current = true;
      focusPerson(focusParam);
      setSearchParams({}, { replace: true });
      return;
    }
    if (!initializedRef.current) {
      initializedRef.current = true;
      fitView(false);
    }
  }, [layout, searchParams, setSearchParams, focusPerson, fitView]);

  // Global ⌘K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Wheel zoom around cursor
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursorX = e.clientX - rect.left;
      const cursorY = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;

      setCamera((prev) => {
        const nextScale = Math.max(0.25, Math.min(2.2, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          x: cursorX - (cursorX - prev.x) * ratio,
          y: cursorY - (cursorY - prev.y) * ratio,
          scale: nextScale,
        };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      camX: camera.x,
      camY: camera.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragRef.current.moved = true;
    setCamera((prev) => ({
      ...prev,
      x: dragRef.current.camX + dx,
      y: dragRef.current.camY + dy,
    }));
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!dragRef.current.active) return;
    const wasClick = !dragRef.current.moved;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (wasClick) setSelectedId(null);
  }

  function zoomBy(factor: number) {
    const el = containerRef.current;
    if (!el) return;
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    const nextScale = Math.max(0.25, Math.min(2.2, camera.scale * factor));
    const ratio = nextScale / camera.scale;
    animateCamera({
      x: cx - (cx - camera.x) * ratio,
      y: cy - (cy - camera.y) * ratio,
      scale: nextScale,
    });
  }

  const peopleCount = treeData?.people.length ?? 0;

  return (
    <div className="relative h-screen w-screen overflow-hidden tree-dot-grid select-none">
      {/* Floating Top-Left Navigation & Search Pill */}
      <FloatingNavPill onOpenSearch={() => setSearchOpen(true)} />

      {/* Interactive Full-Bleed Canvas */}
      <div
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        className="h-full w-full cursor-grab active:cursor-grabbing"
      >
        {isLoading ? (
          <div className="flex h-full items-center justify-center text-sm text-[#78716C]">
            Loading family tree...
          </div>
        ) : peopleCount === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
            <div className="max-w-sm rounded-2xl border border-[#DDD7CB] bg-white/95 p-8 shadow-lg">
              <h1 className="font-serif text-2xl font-bold text-[#1C1917]">
                Start your family tree
              </h1>
              <p className="mt-2 text-sm text-[#57534E]">
                Add the first person to begin mapping generations, life facts,
                and research notes.
              </p>
              <Button
                variant="primary"
                className="mt-5"
                onClick={() => setAddPersonOpen(true)}
              >
                <UserPlus className="h-4 w-4" />
                Add First Person
              </Button>
            </div>
          </div>
        ) : (
          <div
            style={{
              transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
              transformOrigin: "0 0",
            }}
            className={cn(
              "relative h-0 w-0",
              animating && "transition-transform duration-300 ease-out",
            )}
          >
            <TreeEdgesSvg layout={layout} lineage={lineage} />
            {treeData?.people.map((person) => {
              const pos = layout.positions.get(person.id);
              if (!pos) return null;
              return (
                <TreePersonCard
                  key={person.id}
                  person={person}
                  x={pos.x}
                  y={pos.y}
                  selected={selectedId === person.id}
                  dimmed={Boolean(lineage && !lineage.has(person.id))}
                  onSelect={focusPerson}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Bottom-Left Status & Legend Tray */}
      <div className="fixed bottom-4 left-4 z-30 flex items-end gap-2">
        <div className="relative">
          {legendOpen ? (
            <div className="mb-2 w-60 rounded-2xl border border-[#DDD7CB] bg-white/95 backdrop-blur-md p-3.5 text-xs text-[#44403C] shadow-xl space-y-2">
              <div className="font-semibold text-[#1C1917]">Tree Legend</div>
              <div className="flex items-center gap-2">
                <span className="h-0.5 w-6 bg-[#78716C] inline-block" />
                <span>Biological parent–child</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-0.5 w-6 border-t-2 border-dashed border-[#78716C] inline-block" />
                <span>Adoptive / step</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="h-0.5 w-6 bg-[#B57B6E] inline-block" />
                <span>Married / partner</span>
              </div>
              <div className="flex items-center gap-2">
                <Leaf className="h-3.5 w-3.5 text-[#2D6A4F]" />
                <span>Pending agent hints</span>
              </div>
              <p className="pt-1 text-[11px] text-[#78716C] border-t border-[#EFECE4]">
                Drag to pan · Scroll to zoom · Click a person for Quick View
              </p>
            </div>
          ) : null}

          <div className="flex items-center gap-1 rounded-2xl border border-[#DDD7CB] bg-white/92 backdrop-blur-md px-2.5 py-1.5 shadow-lg text-xs text-[#57534E]">
            <span className="font-medium text-[#1C1917]">
              {peopleCount} {peopleCount === 1 ? "person" : "people"}
            </span>
            <span className="text-[#D6D0C4] mx-1">·</span>
            <button
              type="button"
              onClick={() => setLegendOpen((o) => !o)}
              className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 hover:bg-[#F2EFE9] hover:text-[#1C1917] cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Legend</span>
            </button>
          </div>
        </div>
      </div>

      {/* Floating Bottom-Right Controls & Quick Actions */}
      <div
        className={cn(
          "fixed bottom-4 z-30 flex items-center gap-2 transition-all duration-200",
          selectedId !== null ? "right-[418px]" : "right-4",
        )}
      >
        <div className="flex items-center gap-1 rounded-2xl border border-[#DDD7CB] bg-white/92 backdrop-blur-md p-1.5 shadow-lg">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setAddNoteOpen(true)}
            title="Quick capture research note"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Note</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setAddPersonOpen(true)}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Add Person</span>
          </Button>
        </div>

        <div className="flex items-center gap-0.5 rounded-2xl border border-[#DDD7CB] bg-white/92 backdrop-blur-md p-1.5 shadow-lg">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => zoomBy(0.82)}
            aria-label="Zoom out"
          >
            <Minus className="h-3.5 w-3.5" />
          </Button>
          <button
            type="button"
            onClick={() => fitView(true)}
            className="px-2 text-[11px] font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
            title="Fit tree to view"
          >
            {Math.round(camera.scale * 100)}%
          </button>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => zoomBy(1.22)}
            aria-label="Zoom in"
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
          <div className="h-4 w-px bg-[#E5E0D5] mx-0.5" />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => fitView(true)}
            aria-label="Fit to view"
            title="Fit to view"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {/* Slide-over Inspector Tray */}
      <PersonInspectorSheet
        personId={selectedId}
        onClose={() => setSelectedId(null)}
        onFocusPerson={focusPerson}
      />

      {/* Modals */}
      <CommandSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectOnTree={focusPerson}
      />
      <PersonFormDialog
        open={addPersonOpen}
        onClose={() => setAddPersonOpen(false)}
        onSaved={(created) => {
          setTimeout(() => focusPerson(created.id), 150);
        }}
      />
      <AddNoteDialog
        open={addNoteOpen}
        onClose={() => setAddNoteOpen(false)}
        defaultPersonId={selectedId ?? undefined}
      />
    </div>
  );
}
