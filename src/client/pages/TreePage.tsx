import { useQuery } from "@tanstack/react-query";
import {
  FilePlus2,
  HelpCircle,
  Home,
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
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useSearchParams } from "react-router-dom";
import { api, type TreeData } from "../api";
import { AddNoteDialog } from "../components/AddNoteDialog";
import { CommandSearch } from "../components/CommandSearch";
import { FloatingNavPill } from "../components/NavigationChrome";
import { PersonFormDialog } from "../components/PersonFormDialog";
import { Button } from "../components/ui/primitives";
import { cn } from "../lib/utils";
import {
  computeTreeLayout,
  type LayoutNode,
  NODE_HEIGHT,
  NODE_WIDTH,
  type TreeLayout,
} from "../tree/layout";
import { PersonInspectorSheet } from "../tree/PersonInspectorSheet";
import {
  buildTreeGraph,
  createFocusHistory,
  createInitialTreeViewState,
  getLineageIds,
  jumpFocusHistory,
  pickDefaultFocusId,
  pruneFocusHistory,
  pushFocusHistory,
  type TreeFocusHistory,
  type TreeViewState,
  toggleNodeChildren,
  toggleNodeParents,
  toggleNodeSiblings,
  togglePersonSpouse,
} from "../tree/state";
import { TreeBreadcrumbs } from "../tree/TreeBreadcrumbs";
import { TreeEdgesSvg, TreePersonCard } from "../tree/TreeCanvasNodes";
import {
  applyPinchZoom,
  applyWheelZoom,
  type Camera,
  clampScale,
  getVisibleNodes,
  type Point,
  type ViewportSize,
} from "../tree/viewport";

const EMPTY_LAYOUT: TreeLayout = {
  nodes: [],
  nodeByKey: new Map(),
  positions: new Map(),
  coupleBars: [],
  familyBuses: [],
  bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
};

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === "INPUT" ||
    target.tagName === "TEXTAREA" ||
    target.tagName === "SELECT" ||
    target.isContentEditable
  );
}

function getValidFocusParam(
  searchParams: URLSearchParams,
  peopleById: Map<number, unknown>,
): number | null {
  const raw = Number(searchParams.get("focus"));
  return raw && peopleById.has(raw) ? raw : null;
}

function syncHistoryToUrlFocus(
  history: TreeFocusHistory,
  treeData: TreeData,
  urlFocus: number,
): TreeFocusHistory {
  const currentView = history.entries[history.index].viewState;
  if (history.entries[history.index - 1]?.focusId === urlFocus) {
    return jumpFocusHistory(history, currentView, history.index - 1);
  }
  if (history.entries[history.index + 1]?.focusId === urlFocus) {
    return jumpFocusHistory(history, currentView, history.index + 1);
  }
  return pushFocusHistory(
    history,
    currentView,
    createInitialTreeViewState(treeData, urlFocus),
  );
}

export function TreePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const containerRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, Point>>(new Map());
  const gestureRef = useRef<{
    mode: "none" | "pan" | "pinch";
    moved: boolean;
    startCam: Camera;
    panStart: Point;
    pinchStart: [Point, Point];
  }>({
    mode: "none",
    moved: false,
    startCam: { x: 0, y: 0, scale: 1 },
    panStart: { x: 0, y: 0 },
    pinchStart: [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
  });
  const fixedNodeRef = useRef<{ key: string; x: number; y: number } | null>(
    null,
  );
  const pendingFitRef = useRef(false);
  const initializedRef = useRef(false);
  const lastSyncedFocusRef = useRef<number | null>(null);

  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const [viewport, setViewport] = useState<ViewportSize>({
    width: 0,
    height: 0,
  });
  const [animating, setAnimating] = useState(false);
  const [focusHistory, setFocusHistory] = useState<TreeFocusHistory | null>(
    null,
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [addPersonOpen, setAddPersonOpen] = useState(false);
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);

  const { data: treeData, isLoading } = useQuery({
    queryKey: ["tree"],
    queryFn: api.getTree,
  });

  const defaultFocusId = useMemo(
    () => (treeData ? pickDefaultFocusId(treeData) : null),
    [treeData],
  );

  const peopleById = useMemo(
    () => new Map((treeData?.people ?? []).map((p) => [p.id, p])),
    [treeData],
  );

  const viewState = focusHistory
    ? (focusHistory.entries[focusHistory.index]?.viewState ?? null)
    : null;

  const syncUrlFocus = useCallback(
    (personId: number, replace: boolean) => {
      lastSyncedFocusRef.current = personId;
      if (personId === defaultFocusId) {
        setSearchParams({}, { replace });
      } else {
        setSearchParams({ focus: String(personId) }, { replace });
      }
    },
    [defaultFocusId, setSearchParams],
  );

  const updateCurrentViewState = useCallback(
    (updater: (prev: TreeViewState) => TreeViewState) => {
      setFocusHistory((prev) => {
        if (!prev) return prev;
        const current = prev.entries[prev.index];
        if (!current) return prev;
        const nextView = updater(current.viewState);
        const entries = [...prev.entries];
        entries[prev.index] = {
          focusId: nextView.focusId,
          viewState: nextView,
        };
        return { ...prev, entries };
      });
    },
    [],
  );

  // Initialize focus history once treeData loads
  useEffect(() => {
    if (!treeData || focusHistory) return;
    const focusParam = getValidFocusParam(searchParams, peopleById);
    const initialId = focusParam ?? defaultFocusId;
    if (initialId === null) return;

    lastSyncedFocusRef.current = initialId;
    setFocusHistory(
      createFocusHistory(createInitialTreeViewState(treeData, initialId)),
    );
    if (focusParam) {
      setSelectedId(focusParam);
      pendingFitRef.current = true;
    }
  }, [treeData, focusHistory, searchParams, peopleById, defaultFocusId]);

  // Prune focus history if a person is deleted
  useEffect(() => {
    if (!treeData || !focusHistory) return;
    const hasDeleted = focusHistory.entries.some(
      (entry) => !peopleById.has(entry.focusId),
    );
    if (!hasDeleted) return;

    const validIds = new Set(peopleById.keys());
    const fallback =
      defaultFocusId !== null
        ? createInitialTreeViewState(treeData, defaultFocusId)
        : null;
    const pruned = pruneFocusHistory(focusHistory, validIds, fallback);
    setFocusHistory(pruned);
    const currentId = pruned?.entries[pruned.index]?.focusId ?? null;
    if (currentId !== null) lastSyncedFocusRef.current = currentId;
  }, [treeData, focusHistory, peopleById, defaultFocusId]);

  // Sync browser Back/Forward or external ?focus=<id> URL changes
  useEffect(() => {
    if (!treeData || !focusHistory) return;
    const focusParam = getValidFocusParam(searchParams, peopleById);
    const urlFocus = focusParam ?? defaultFocusId;
    if (urlFocus === null || urlFocus === lastSyncedFocusRef.current) return;

    lastSyncedFocusRef.current = urlFocus;
    const current = focusHistory.entries[focusHistory.index];
    if (current?.focusId === urlFocus) return;

    const isAdjacent =
      focusHistory.entries[focusHistory.index - 1]?.focusId === urlFocus ||
      focusHistory.entries[focusHistory.index + 1]?.focusId === urlFocus;
    pendingFitRef.current = true;
    setFocusHistory((prev) =>
      prev ? syncHistoryToUrlFocus(prev, treeData, urlFocus) : prev,
    );
    setSelectedId(isAdjacent ? null : focusParam);
  }, [treeData, peopleById, defaultFocusId, searchParams, focusHistory]);

  const layout = useMemo(() => {
    if (!treeData || !viewState) return EMPTY_LAYOUT;
    return computeTreeLayout(treeData, viewState);
  }, [treeData, viewState]);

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
      if (!el || layout.nodes.length === 0) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      const { minX, minY, maxX, maxY } = layout.bounds;
      const bw = Math.max(maxX - minX, NODE_WIDTH);
      const bh = Math.max(maxY - minY, NODE_HEIGHT);
      const pad = 110;
      const scale = Math.max(
        0.35,
        Math.min(1.0, (w - pad * 2) / bw, (h - pad * 2) / bh),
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

  // Keep the toggled node anchored in place on screen after expand/collapse
  useLayoutEffect(() => {
    const fixed = fixedNodeRef.current;
    if (!fixed) return;
    fixedNodeRef.current = null;
    const nextNode = layout.nodeByKey.get(fixed.key);
    if (!nextNode) return;
    const dx = fixed.x - nextNode.x;
    const dy = fixed.y - nextNode.y;
    if (dx === 0 && dy === 0) return;
    setCamera((prev) => ({
      ...prev,
      x: prev.x + dx * prev.scale,
      y: prev.y + dy * prev.scale,
    }));
  }, [layout]);

  // Initial fit or fit after re-centering on a new focus person
  useEffect(() => {
    if (layout.nodes.length === 0) return;
    if (pendingFitRef.current) {
      pendingFitRef.current = false;
      fitView(true);
      return;
    }
    if (!initializedRef.current) {
      initializedRef.current = true;
      fitView(false);
    }
  }, [layout, fitView]);

  const centerTreeOn = useCallback(
    (personId: number, keepSelected = false) => {
      if (!treeData) return;
      if (!treeData.people.some((p) => p.id === personId)) return;
      const nextView = createInitialTreeViewState(treeData, personId);
      pendingFitRef.current = true;
      setFocusHistory((prev) =>
        prev
          ? pushFocusHistory(prev, prev.entries[prev.index].viewState, nextView)
          : createFocusHistory(nextView),
      );
      setSelectedId(keepSelected ? personId : null);
      syncUrlFocus(personId, false);
    },
    [treeData, syncUrlFocus],
  );

  const jumpToHistoryIndex = useCallback(
    (targetIndex: number) => {
      if (!focusHistory) return;
      const target = focusHistory.entries[targetIndex];
      if (!target || targetIndex === focusHistory.index) return;
      pendingFitRef.current = true;
      setFocusHistory((prev) =>
        prev
          ? jumpFocusHistory(
              prev,
              prev.entries[prev.index].viewState,
              targetIndex,
            )
          : prev,
      );
      setSelectedId(null);
      syncUrlFocus(target.focusId, true);
    },
    [focusHistory, syncUrlFocus],
  );

  const handleHistoryBack = useCallback(() => {
    if (!focusHistory || focusHistory.index <= 0) return;
    jumpToHistoryIndex(focusHistory.index - 1);
  }, [focusHistory, jumpToHistoryIndex]);

  const handleHistoryForward = useCallback(() => {
    if (!focusHistory || focusHistory.index >= focusHistory.entries.length - 1)
      return;
    jumpToHistoryIndex(focusHistory.index + 1);
  }, [focusHistory, jumpToHistoryIndex]);

  const focusPerson = useCallback(
    (personId: number) => {
      setSelectedId(personId);
      const pos = layout.positions.get(personId);
      if (!pos) {
        // Person is currently collapsed/hidden — re-center the Family View on them
        centerTreeOn(personId, true);
        return;
      }
      const el = containerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      const h = el.clientHeight;
      const targetScreenX = w > 900 ? (w - 390) / 2 : w / 2;
      const scale = Math.max(camera.scale, 0.92);
      animateCamera({
        x: targetScreenX - pos.x * scale,
        y: h / 2 - pos.y * scale,
        scale,
      });
    },
    [layout.positions, camera.scale, animateCamera, centerTreeOn],
  );

  const handleToggleParents = useCallback(
    (node: LayoutNode) => {
      fixedNodeRef.current = { key: node.key, x: node.x, y: node.y };
      updateCurrentViewState((prev) =>
        toggleNodeParents(prev, node.personId, node.generation),
      );
    },
    [updateCurrentViewState],
  );

  const handleToggleChildren = useCallback(
    (node: LayoutNode) => {
      fixedNodeRef.current = { key: node.key, x: node.x, y: node.y };
      updateCurrentViewState((prev) =>
        toggleNodeChildren(prev, node.personId, node.generation),
      );
    },
    [updateCurrentViewState],
  );

  const handleToggleSiblings = useCallback(
    (node: LayoutNode) => {
      fixedNodeRef.current = { key: node.key, x: node.x, y: node.y };
      updateCurrentViewState((prev) =>
        toggleNodeSiblings(prev, node.personId, node.generation),
      );
    },
    [updateCurrentViewState],
  );

  const handleToggleExtraSpouses = useCallback(
    (node: LayoutNode) => {
      if (!treeData || !node.expanders.extraSpouses) return;
      fixedNodeRef.current = { key: node.key, x: node.x, y: node.y };
      const graph = buildTreeGraph(treeData);
      const currentVisibleIds = node.expanders.extraSpouses
        .filter((sp) => sp.visible)
        .map((sp) => sp.person.id);
      const hidden = node.expanders.extraSpouses.filter((sp) => !sp.visible);
      const targets =
        hidden.length > 0 ? hidden : node.expanders.extraSpouses.slice(1);
      updateCurrentViewState((prev) => {
        let next = prev;
        let visibleIds = currentVisibleIds;
        for (const sp of targets) {
          next = togglePersonSpouse(
            next,
            graph,
            node.personId,
            sp.person.id,
            visibleIds,
          );
          visibleIds = next.visibleSpouses.get(node.personId) ?? visibleIds;
        }
        return next;
      });
    },
    [treeData, updateCurrentViewState],
  );

  const handleResetHome = useCallback(() => {
    if (defaultFocusId === null) return;
    centerTreeOn(defaultFocusId, false);
  }, [defaultFocusId, centerTreeOn]);

  // Global ⌘K search and Alt+← / Alt+→ focus history shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (!e.altKey || isEditableTarget(e.target)) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handleHistoryBack();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleHistoryForward();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleHistoryBack, handleHistoryForward]);

  // Track canvas container size for viewport culling
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      setViewport({ width: el.clientWidth, height: el.clientHeight });
    };
    updateSize();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Proportional wheel / trackpad zoom around cursor
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cursor: Point = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
      setCamera((prev) => applyWheelZoom(prev, cursor, e.deltaY, e.deltaMode));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function getLocalPoint(e: PointerEvent<HTMLDivElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;

    const pt = getLocalPoint(e);
    pointersRef.current.set(e.pointerId, pt);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (pointersRef.current.size === 1) {
      gestureRef.current = {
        mode: "pan",
        moved: false,
        startCam: cameraRef.current,
        panStart: pt,
        pinchStart: [pt, pt],
      };
    } else if (pointersRef.current.size === 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      gestureRef.current = {
        mode: "pinch",
        moved: true,
        startCam: cameraRef.current,
        panStart: pt,
        pinchStart: [p1, p2],
      };
    }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(e.pointerId)) return;
    const pt = getLocalPoint(e);
    pointersRef.current.set(e.pointerId, pt);

    const gesture = gestureRef.current;
    if (gesture.mode === "pinch" && pointersRef.current.size >= 2) {
      const [p1, p2] = Array.from(pointersRef.current.values());
      setCamera(
        applyPinchZoom(
          gesture.startCam,
          gesture.pinchStart[0],
          gesture.pinchStart[1],
          p1,
          p2,
        ),
      );
      return;
    }

    if (gesture.mode === "pan" && pointersRef.current.size === 1) {
      const dx = pt.x - gesture.panStart.x;
      const dy = pt.y - gesture.panStart.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) gesture.moved = true;
      setCamera((prev) => ({
        ...prev,
        x: gesture.startCam.x + dx,
        y: gesture.startCam.y + dy,
      }));
    }
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const gesture = gestureRef.current;
    if (pointersRef.current.size === 1) {
      const [remaining] = Array.from(pointersRef.current.values());
      gestureRef.current = {
        mode: "pan",
        moved: true,
        startCam: cameraRef.current,
        panStart: remaining,
        pinchStart: [remaining, remaining],
      };
      return;
    }

    if (pointersRef.current.size === 0) {
      const wasClick =
        gesture.mode === "pan" && !gesture.moved && e.type === "pointerup";
      gesture.mode = "none";
      if (wasClick) setSelectedId(null);
    }
  }

  function zoomBy(factor: number) {
    const el = containerRef.current;
    if (!el) return;
    const cx = el.clientWidth / 2;
    const cy = el.clientHeight / 2;
    const nextScale = clampScale(camera.scale * factor);
    const ratio = nextScale / camera.scale;
    animateCamera({
      x: cx - (cx - camera.x) * ratio,
      y: cy - (cy - camera.y) * ratio,
      scale: nextScale,
    });
  }

  const renderedNodes = useMemo(
    () =>
      animating
        ? layout.nodes
        : getVisibleNodes(layout.nodes, camera, viewport, selectedId),
    [animating, layout.nodes, camera, viewport, selectedId],
  );

  const peopleCount = treeData?.people.length ?? 0;
  const visibleCount = layout.positions.size;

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
        onPointerCancel={onPointerUp}
        className="h-full w-full touch-none cursor-grab active:cursor-grabbing"
      >
        {isLoading ? (
          <div className="flex h-full items-center justify-center text-sm text-[#78716C]">
            Loading family tree...
          </div>
        ) : peopleCount === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
            <div className="max-w-xs rounded-2xl border border-[#DDD7CB] bg-white/95 p-7 shadow-lg">
              <h1 className="text-lg font-semibold tracking-tight text-[#1C1917]">
                No people yet
              </h1>
              <Button
                variant="primary"
                className="mt-4"
                onClick={() => setAddPersonOpen(true)}
              >
                <UserPlus className="h-4 w-4" />
                Add Person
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
            <TreeEdgesSvg
              layout={layout}
              lineage={lineage}
              scale={camera.scale}
            />
            {renderedNodes.map((node) => (
              <TreePersonCard
                key={node.key}
                node={node}
                selected={selectedId === node.personId}
                dimmed={Boolean(lineage && !lineage.has(node.personId))}
                onSelect={focusPerson}
                onToggleParents={handleToggleParents}
                onToggleChildren={handleToggleChildren}
                onToggleSiblings={handleToggleSiblings}
                onFocusTree={(id) => centerTreeOn(id, false)}
                onToggleExtraSpouses={handleToggleExtraSpouses}
              />
            ))}
          </div>
        )}
      </div>

      {/* Focus History Breadcrumbs & Back/Forward Controls */}
      <TreeBreadcrumbs
        history={focusHistory}
        peopleById={peopleById}
        inspectorOpen={selectedId !== null}
        onBack={handleHistoryBack}
        onForward={handleHistoryForward}
        onJump={jumpToHistoryIndex}
      />

      {/* Floating Bottom-Left Status & Legend Tray */}
      <div className="fixed bottom-4 left-4 z-30 flex items-end gap-2">
        <div className="relative">
          {legendOpen ? (
            <div className="absolute bottom-full left-0 mb-2 w-60 rounded-xl border border-[#DDD7CB] bg-white/95 backdrop-blur-md p-3 text-xs text-[#44403C] shadow-xl space-y-2">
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
                <span>Pending hints</span>
              </div>
            </div>
          ) : null}

          <div className="flex items-center gap-1 rounded-2xl border border-[#DDD7CB] bg-white/92 backdrop-blur-md px-2.5 py-1.5 shadow-lg text-xs text-[#57534E]">
            <span className="font-medium text-[#1C1917] tabular-nums">
              {visibleCount < peopleCount
                ? `${visibleCount} of ${peopleCount} shown`
                : `${peopleCount} ${peopleCount === 1 ? "person" : "people"}`}
            </span>
            {defaultFocusId !== null ? (
              <>
                <span className="text-[#D6D0C4] mx-1">|</span>
                <button
                  type="button"
                  onClick={handleResetHome}
                  className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 hover:bg-[#F2EFE9] hover:text-[#1C1917] cursor-pointer"
                  title="Reset to home person"
                >
                  <Home className="h-3.5 w-3.5" />
                  <span>Home</span>
                </button>
              </>
            ) : null}
            <span className="text-[#D6D0C4] mx-1">|</span>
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
            className="px-2 text-[11px] font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer tabular-nums"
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
        focusPersonId={viewState?.focusId ?? null}
        onClose={() => setSelectedId(null)}
        onFocusPerson={focusPerson}
        onSetFocusTree={(id) => centerTreeOn(id, true)}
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
