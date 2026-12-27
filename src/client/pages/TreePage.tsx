import { useQuery } from "@tanstack/react-query";
import { Upload, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Gender } from "../../shared/types";
import { api } from "../api";
import { AddRelativeDialog } from "../components/AddRelativeDialog";
import { useAppActions } from "../components/AppLayout";
import { NoteDialog } from "../components/NoteDialog";
import { Button, LoadError } from "../components/ui/primitives";
import { toastError } from "../lib/toast";
import { cn, fullName } from "../lib/utils";
import {
  computeTreeLayout,
  type LayoutNode,
  type ParentSlot,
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
import {
  ParentSlotCard,
  TreeEdgesSvg,
  TreePersonCard,
} from "../tree/TreeCanvasNodes";
import {
  MobileTreeBar,
  TreeControls,
  TreeStatusTray,
} from "../tree/TreeOverlays";
import { useTreeCamera } from "../tree/useTreeCamera";
import { useTreeFocus } from "../tree/useTreeFocus";
import { getVisibleNodes, type Point } from "../tree/viewport";

const EMPTY_LAYOUT: TreeLayout = {
  nodes: [],
  parentSlots: [],
  nodeByKey: new Map(),
  positions: new Map(),
  coupleBars: [],
  familyBuses: [],
  bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 },
};

const GENDER_OF_PARENT = {
  father: "male",
  mother: "female",
  parent: undefined,
} as const;

/** Adds a parent straight from the tree, without opening the child's panel. */
function AddParentDialog({
  childId,
  gender,
  onClose,
}: {
  childId: number;
  gender?: Gender;
  onClose: () => void;
}) {
  const { data: profile, error } = useQuery({
    queryKey: ["person", childId],
    queryFn: () => api.getPerson(childId),
  });
  const failed = !profile && error;
  useEffect(() => {
    if (!failed) return;
    toastError(failed.message);
    onClose();
  }, [failed, onClose]);

  return profile ? (
    <AddRelativeDialog
      profile={profile}
      relation="parent"
      gender={gender}
      onClose={onClose}
    />
  ) : null;
}

function EmptyTree() {
  const { addPerson, importGedcom } = useAppActions();
  return (
    <div className="flex h-full items-center justify-center p-8 text-center">
      <div className="max-w-xs rounded-2xl border border-line-strong bg-surface/95 p-7 shadow-lg">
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
  const [addingParent, setAddingParent] = useState<{
    childId: number;
    gender?: Gender;
  } | null>(null);
  const closeAddParent = useCallback(() => setAddingParent(null), []);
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
    revealSlotOf,
    pointerHandlers,
  } = useTreeCamera(layout, fitRequest, selectedId !== null, () =>
    setSelectedId(null),
  );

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

  function addParent(slot: ParentSlot, missing: ParentSlot["missing"][number]) {
    // The child stays put when the new parent makes the tree reflow.
    const child = layout.nodeByKey.get(slot.childKey);
    if (child) anchorNode(child);
    setAddingParent({
      childId: slot.childId,
      gender: GENDER_OF_PARENT[missing],
    });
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
        {layout.parentSlots.map((slot) => {
          const child = peopleById.get(slot.childId);
          return child ? (
            <ParentSlotCard
              key={slot.key}
              slot={slot}
              childName={fullName(child)}
              dimmed={Boolean(lineage && !lineage.has(slot.childId))}
              onAdd={addParent}
            />
          ) : null;
        })}
        {renderedNodes.map((node) => (
          <TreePersonCard
            key={node.key}
            node={node}
            selected={selectedId === node.personId}
            dimmed={Boolean(lineage && !lineage.has(node.personId))}
            onSelect={selectPerson}
            onRecentre={(id) => centerTreeOn(id, true)}
            onFocusTree={centerTreeOn}
            onToggleParents={(n) => {
              revealSlotOf(n);
              toggle(n, (v) => toggleNodeParents(v, n.personId, n.generation));
            }}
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

  const goHome =
    defaultFocusId !== null ? () => centerTreeOn(defaultFocusId) : undefined;

  return (
    <div className="relative h-dvh w-screen overflow-hidden tree-dot-grid select-none">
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
        inspectorOpen={selectedId !== null}
        onHome={goHome}
      />
      {/* On a phone the inspector covers the tree, and this with it. */}
      {selectedId === null ? (
        <MobileTreeBar
          onBack={
            history && history.index > 0
              ? () => jumpTo(history.index - 1)
              : undefined
          }
          onHome={goHome}
          onFit={() => fitView()}
        />
      ) : null}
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
      {addingParent ? (
        <AddParentDialog {...addingParent} onClose={closeAddParent} />
      ) : null}
      <NoteDialog
        open={addNoteOpen}
        onClose={() => setAddNoteOpen(false)}
        defaultPersonId={selectedId ?? undefined}
      />
    </div>
  );
}
