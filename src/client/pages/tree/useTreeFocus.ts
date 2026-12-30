import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { TreeData } from "../../../shared/types";
import {
  createInitialTreeViewState,
  pickDefaultFocusId,
  type TreeViewState,
} from "./state";

const MAX_BACK_STACK = 25;

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}

/**
 * Who the tree is centred on, who is selected, and a simple back stack,
 * kept in step with the `?focus=<id>` URL parameter.
 */
export function useTreeFocus(treeData: TreeData | undefined) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [viewState, setViewState] = useState<TreeViewState | null>(null);
  const [backStack, setBackStack] = useState<number[]>([]);
  const [selection, setSelectedId] = useState<number | null>(null);
  // Goes up each time the tree is re-centred, so the camera knows to refit.
  const [fitRequest, setFitRequest] = useState(0);
  // The URL lags behind our own moves, so only a change in it is news.
  const seenUrlFocusRef = useRef<number | null>(null);
  const seenDefaultRef = useRef<number | null>(null);
  const goingBackRef = useRef(false);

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
    (next: TreeViewState, selectId: number | null) => {
      setViewState(next);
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
    if (!treeData || viewState || urlFocus === null) return;
    seenUrlFocusRef.current = urlFocus;
    seenDefaultRef.current = defaultFocusId;
    recentre(createInitialTreeViewState(treeData, urlFocus), focusParam);
  }, [treeData, viewState, urlFocus, focusParam, defaultFocusId, recentre]);

  // A bare URL means the default person. When that becomes someone else, as
  // after "This is me", name the current person instead of moving the tree.
  useEffect(() => {
    if (!viewState || defaultFocusId === seenDefaultRef.current) return;
    seenDefaultRef.current = defaultFocusId;
    // Bare URLs in the history now lead somewhere else.
    setBackStack([]);
    if (!peopleById.has(viewState.focusId)) return;
    seenUrlFocusRef.current = urlFocus;
    syncUrl(viewState.focusId, true);
  }, [viewState, peopleById, defaultFocusId, urlFocus, syncUrl]);

  // Move off someone who no longer exists, and forget a way back through them.
  useEffect(() => {
    if (!treeData || !viewState) return;
    if (backStack.some((id) => !peopleById.has(id))) {
      setBackStack([]);
    }
    if (peopleById.has(viewState.focusId)) return;
    if (defaultFocusId === null) {
      setViewState(null);
      return;
    }
    setViewState(createInitialTreeViewState(treeData, defaultFocusId));
    syncUrl(defaultFocusId, true);
  }, [treeData, viewState, backStack, peopleById, defaultFocusId, syncUrl]);

  // Follow browser Back/Forward and links to `?focus=<id>`.
  useEffect(() => {
    if (!treeData || !viewState || urlFocus === null) return;
    if (urlFocus === seenUrlFocusRef.current) return;
    seenUrlFocusRef.current = urlFocus;
    goingBackRef.current = false;
    if (viewState.focusId === urlFocus) return;

    // The browser can go back several steps at once.
    const backTo = backStack.lastIndexOf(urlFocus);
    const wentBack = backTo >= 0;
    if (wentBack) {
      setBackStack((prev) => prev.slice(0, backTo));
    } else {
      setBackStack((prev) =>
        [...prev, viewState.focusId].slice(-MAX_BACK_STACK),
      );
    }
    recentre(
      createInitialTreeViewState(treeData, urlFocus),
      wentBack ? null : focusParam,
    );
  }, [treeData, viewState, backStack, urlFocus, focusParam, recentre]);

  const centerTreeOn = useCallback(
    (personId: number, select = false) => {
      if (!treeData || !peopleById.has(personId)) return;
      if (viewState && viewState.focusId !== personId) {
        setBackStack((prev) =>
          [...prev, viewState.focusId].slice(-MAX_BACK_STACK),
        );
      }
      recentre(
        createInitialTreeViewState(treeData, personId),
        select ? personId : null,
      );
      syncUrl(personId, viewState?.focusId === personId);
    },
    [treeData, peopleById, viewState, recentre, syncUrl],
  );

  const goBack = useCallback(() => {
    // The effect above moves the tree once the URL has changed.
    if (backStack.length === 0 || goingBackRef.current) return;
    goingBackRef.current = true;
    navigate(-1);
  }, [backStack.length, navigate]);

  const updateView = useCallback(
    (updater: (view: TreeViewState) => TreeViewState) => {
      setViewState((prev) => (prev ? updater(prev) : prev));
    },
    [],
  );

  // Alt+Left returns to the previous focus person.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        backStack.length === 0 ||
        !e.altKey ||
        e.key !== "ArrowLeft" ||
        isEditableTarget(e.target)
      )
        return;
      e.preventDefault();
      goBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [backStack.length, goBack]);

  return {
    peopleById,
    defaultFocusId,
    viewState,
    canGoBack: backStack.length > 0,
    goBack,
    selectedId,
    setSelectedId,
    fitRequest,
    centerTreeOn,
    updateView,
  };
}
