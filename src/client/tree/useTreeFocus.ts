import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { TreeData } from "../../shared/types";
import {
  createFocusHistory,
  createInitialTreeViewState,
  jumpFocusHistory,
  pickDefaultFocusId,
  pruneFocusHistory,
  pushFocusHistory,
  type TreeFocusHistory,
  type TreeViewState,
} from "./state";

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

function currentView(history: TreeFocusHistory): TreeViewState {
  return history.entries[history.index].viewState;
}

/** Steps to a neighbouring entry when it matches, otherwise pushes a new one. */
function moveHistoryTo(
  history: TreeFocusHistory,
  treeData: TreeData,
  personId: number,
): TreeFocusHistory {
  for (const index of [history.index - 1, history.index + 1]) {
    if (history.entries[index]?.focusId === personId) {
      return jumpFocusHistory(history, currentView(history), index);
    }
  }
  return pushFocusHistory(
    history,
    currentView(history),
    createInitialTreeViewState(treeData, personId),
  );
}

/**
 * Who the tree is centred on, who is selected, and the trail between them,
 * kept in step with the `?focus=<id>` URL parameter.
 */
export function useTreeFocus(treeData: TreeData | undefined) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [history, setHistory] = useState<TreeFocusHistory | null>(null);
  const [selection, setSelectedId] = useState<number | null>(null);
  // Goes up each time the tree is re-centred, so the camera knows to refit.
  const [fitRequest, setFitRequest] = useState(0);
  // The URL lags behind our own moves, so only a change in it is news.
  const seenUrlFocusRef = useRef<number | null>(null);
  const seenDefaultRef = useRef<number | null>(null);

  const peopleById = useMemo(
    () => new Map((treeData?.people ?? []).map((p) => [p.id, p])),
    [treeData],
  );
  const defaultFocusId = useMemo(
    () =>
      treeData ? (treeData.self_id ?? pickDefaultFocusId(treeData)) : null,
    [treeData],
  );
  const selectedId =
    selection !== null && peopleById.has(selection) ? selection : null;

  const rawFocus = Number(searchParams.get("focus"));
  const focusParam = peopleById.has(rawFocus) ? rawFocus : null;
  const urlFocus = focusParam ?? defaultFocusId;

  const recentre = useCallback(
    (next: TreeFocusHistory, selectId: number | null) => {
      setHistory(next);
      setSelectedId(selectId);
      setFitRequest((n) => n + 1);
    },
    [],
  );

  const syncUrl = useCallback(
    (personId: number, replace: boolean) => {
      setSearchParams(
        personId === defaultFocusId ? {} : { focus: String(personId) },
        { replace },
      );
    },
    [defaultFocusId, setSearchParams],
  );

  // Start on the person in the URL, or the default one, once people exist.
  useEffect(() => {
    if (!treeData || history || urlFocus === null) return;
    seenUrlFocusRef.current = urlFocus;
    seenDefaultRef.current = defaultFocusId;
    recentre(
      createFocusHistory(createInitialTreeViewState(treeData, urlFocus)),
      focusParam,
    );
  }, [treeData, history, urlFocus, focusParam, defaultFocusId, recentre]);

  // A bare URL means the default person. When that becomes someone else, as
  // after "This is me", name the current person instead of moving the tree.
  useEffect(() => {
    if (!history || defaultFocusId === seenDefaultRef.current) return;
    seenDefaultRef.current = defaultFocusId;
    const { focusId } = history.entries[history.index];
    if (!peopleById.has(focusId)) return;
    seenUrlFocusRef.current = urlFocus;
    syncUrl(focusId, true);
  }, [history, peopleById, defaultFocusId, urlFocus, syncUrl]);

  // Drop people who no longer exist from the trail.
  useEffect(() => {
    if (!treeData || !history) return;
    if (history.entries.every((entry) => peopleById.has(entry.focusId))) return;

    const pruned = pruneFocusHistory(
      history,
      new Set(peopleById.keys()),
      defaultFocusId === null
        ? null
        : createInitialTreeViewState(treeData, defaultFocusId),
    );
    setHistory(pruned);
    if (pruned) syncUrl(pruned.entries[pruned.index].focusId, true);
  }, [treeData, history, peopleById, defaultFocusId, syncUrl]);

  // Follow browser Back/Forward and links to `?focus=<id>`.
  useEffect(() => {
    if (!treeData || !history || urlFocus === null) return;
    if (urlFocus === seenUrlFocusRef.current) return;
    seenUrlFocusRef.current = urlFocus;
    if (history.entries[history.index].focusId === urlFocus) return;

    const next = moveHistoryTo(history, treeData, urlFocus);
    const steppedBackOrForward = next.entries.length === history.entries.length;
    recentre(next, steppedBackOrForward ? null : focusParam);
  }, [treeData, history, urlFocus, focusParam, recentre]);

  const centerTreeOn = useCallback(
    (personId: number, select = false) => {
      if (!treeData || !peopleById.has(personId)) return;
      const view = createInitialTreeViewState(treeData, personId);
      recentre(
        history
          ? pushFocusHistory(history, currentView(history), view)
          : createFocusHistory(view),
        select ? personId : null,
      );
      syncUrl(personId, false);
    },
    [treeData, peopleById, history, recentre, syncUrl],
  );

  const jumpTo = useCallback(
    (index: number) => {
      const target = history?.entries[index];
      if (!history || !target || index === history.index) return;
      recentre(jumpFocusHistory(history, currentView(history), index), null);
      syncUrl(target.focusId, true);
    },
    [history, recentre, syncUrl],
  );

  const updateView = useCallback(
    (updater: (view: TreeViewState) => TreeViewState) => {
      setHistory((prev) => {
        if (!prev) return prev;
        const viewState = updater(currentView(prev));
        return {
          ...prev,
          entries: prev.entries.with(prev.index, {
            focusId: viewState.focusId,
            viewState,
          }),
        };
      });
    },
    [],
  );

  // Alt+Left / Alt+Right walk the trail.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!history || !e.altKey || isEditableTarget(e.target)) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      jumpTo(history.index + (e.key === "ArrowLeft" ? -1 : 1));
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [history, jumpTo]);

  return {
    peopleById,
    defaultFocusId,
    history,
    viewState: history ? currentView(history) : null,
    selectedId,
    setSelectedId,
    fitRequest,
    centerTreeOn,
    jumpTo,
    updateView,
  };
}
