import { useQuery } from "@tanstack/react-query";
import { Upload, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { useAppActions } from "../components/AppLayout";
import { NoteDialog } from "../components/NoteDialog";
import { Button, LoadError } from "../components/ui/primitives";
import { cn } from "../lib/utils";
import {
  computeTreeLayout,
  type LayoutNode,
  type TreeLayout,
} from "../tree/layout";
import { PersonInspectorSheet } from "../tree/PersonInspectorSheet";
import {
  getLineageIds,
  type TreeViewState,
  toggleExtraSpouses,
  toggleNodeChildren,
  toggleNodeParents,
  toggleNodeSiblings,
} from "../tree/state";
import { TreeBreadcrumbs } from "../tree/TreeBreadcrumbs";
import { TreeEdgesSvg, TreePersonCard } from "../tree/TreeCanvasNodes";
import { TreeControls, TreeStatusTray } from "../tree/TreeOverlays";
import { useTreeCamera } from "../tree/useTreeCamera";
import { useTreeFocus } from "../tree/useTreeFocus";
import { getVisibleNodes, type Point } from "../tree/viewport";

const EMPTY_LAYOUT: TreeLayout = {
  nodes: [],
  nodeByKey: new Map(),
  positions: new Map(),
  coupleBars: [],
  familyBuses: [],
  bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
};

function EmptyTree() {
  const { addPerson, importGedcom } = useAppActions();
  return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <div className="max-w-xs rounded-2xl border border-line-strong bg-white/95 p-7 shadow-lg">
        <h1 className="text-lg font-semibold tracking-tight text-ink">
          No people yet
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Add someone, or import a GEDCOM file from another family tree app.
        </p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="primary" onClick={addPerson}>
            <UserPlus className="h-4 w-4" />
            Add Person
          </Button>
          <Button onClick={importGedcom}>
            <Upload className="h-4 w-4" />
            Import
          </Button>
        </div>
      </div>
    </div>
  );
}

export function TreePage() {
  const { addPerson, revealId, clearReveal } = useAppActions();
  const [addNoteOpen, setAddNoteOpen] = useState(false);
  const {
    data: treeData,
    error,
    refetch,
  } = useQuery({ queryKey: ["tree"], queryFn: api.getTree });

  const {
    peopleById,
    defaultFocusId,
    history,
    viewState,
    selectedId,
    setSelectedId,
    fitRequest,
    centerTreeOn,
    jumpTo,
    updateView,
  } = useTreeFocus(treeData);

  const layout = useMemo(
    () =>
      treeData && viewState
        ? computeTreeLayout(treeData, viewState)
        : EMPTY_LAYOUT,
    [treeData, viewState],
  );
  const lineage = useMemo(
    () =>
      treeData && selectedId !== null
        ? getLineageIds(treeData, selectedId)
        : null,
    [treeData, selectedId],
  );

  const {
    containerRef,
    camera,
    viewport,
    animating,
    fitView,
    zoomBy,
    centerOn,
    bringIntoView,
    anchorNode,
    pointerHandlers,
  } = useTreeCamera(layout, fitRequest, () => setSelectedId(null));

  /**
   * Selects someone, re-centring the tree if they are not currently shown.
   * The view otherwise stays put unless `move` has to bring their card in.
   */
  const showPerson = useCallback(
    (personId: number, move: (position: Point) => void) => {
      const position = layout.positions.get(personId);
      if (!position) {
        centerTreeOn(personId, true);
        return;
      }
      setSelectedId(personId);
      move(position);
    },
    [layout, centerTreeOn, setSelectedId],
  );
  const selectPerson = (personId: number) =>
    showPerson(personId, bringIntoView);

  // Someone was just added or picked in search; wait until the tree has them.
  useEffect(() => {
    if (revealId === null || !viewState || !peopleById.has(revealId)) return;
    clearReveal();
    showPerson(revealId, centerOn);
  }, [revealId, viewState, peopleById, clearReveal, showPerson, centerOn]);

  function toggle(
    node: LayoutNode,
    updater: (view: TreeViewState) => TreeViewState,
  ) {
    anchorNode(node);
    updateView(updater);
  }

  // Everything is drawn during camera animations so nothing pops in midway.
  const renderedNodes = useMemo(
    () =>
      animating
        ? layout.nodes
        : getVisibleNodes(layout.nodes, camera, viewport, selectedId),
    [animating, layout.nodes, camera, viewport, selectedId],
  );

  function renderCanvas() {
    if (!treeData) {
      return (
        <div className="flex h-full items-center justify-center text-sm text-ink-subtle">
          {error ? (
            <LoadError error={error} onRetry={refetch} />
          ) : (
            "Loading family tree..."
          )}
        </div>
      );
    }
    if (treeData.people.length === 0) return <EmptyTree />;
    return (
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
        <TreeEdgesSvg layout={layout} lineage={lineage} scale={camera.scale} />
        {renderedNodes.map((node) => (
          <TreePersonCard
            key={node.key}
            node={node}
            selected={selectedId === node.personId}
            dimmed={Boolean(lineage && !lineage.has(node.personId))}
            onSelect={selectPerson}
            onRecentre={(id) => centerTreeOn(id, true)}
            onFocusTree={centerTreeOn}
            onToggleParents={(n) =>
              toggle(n, (v) => toggleNodeParents(v, n.personId, n.generation))
            }
            onToggleChildren={(n) =>
              toggle(n, (v) => toggleNodeChildren(v, n.personId, n.generation))
            }
            onToggleSiblings={(n) =>
              toggle(n, (v) => toggleNodeSiblings(v, n.personId, n.generation))
            }
            onToggleExtraSpouses={(n) =>
              toggle(n, (v) =>
                toggleExtraSpouses(
                  v,
                  n.personId,
                  n.expanders.extraSpouses ?? [],
                ),
              )
            }
          />
        ))}
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden tree-dot-grid select-none">
      <div
        ref={containerRef}
        {...pointerHandlers}
        className="h-full w-full touch-none cursor-grab active:cursor-grabbing"
      >
        {renderCanvas()}
      </div>

      <TreeBreadcrumbs
        history={history}
        peopleById={peopleById}
        inspectorOpen={selectedId !== null}
        onBack={() => history && jumpTo(history.index - 1)}
        onForward={() => history && jumpTo(history.index + 1)}
        onJump={jumpTo}
      />
      <TreeStatusTray
        visibleCount={layout.positions.size}
        peopleCount={peopleById.size}
        onHome={
          defaultFocusId !== null
            ? () => centerTreeOn(defaultFocusId)
            : undefined
        }
      />
      <TreeControls
        scale={camera.scale}
        inspectorOpen={selectedId !== null}
        onAddNote={() => setAddNoteOpen(true)}
        onAddPerson={addPerson}
        onZoom={zoomBy}
        onFit={() => fitView()}
      />

      <PersonInspectorSheet
        treeData={treeData}
        personId={selectedId}
        focusPersonId={viewState?.focusId ?? null}
        onClose={() => setSelectedId(null)}
        onSelectPerson={selectPerson}
        onSetFocusTree={(id) => centerTreeOn(id, true)}
      />
      <NoteDialog
        open={addNoteOpen}
        onClose={() => setAddNoteOpen(false)}
        defaultPersonId={selectedId ?? undefined}
      />
    </div>
  );
}
