import {
  type PointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  type LayoutNode,
  NODE_HEIGHT,
  NODE_WIDTH,
  type TreeLayout,
} from "./layout";
import {
  applyPinchZoom,
  applyWheelPan,
  applyWheelZoom,
  type Camera,
  type Point,
  panCardIntoView,
  type ViewportSize,
  zoomAround,
} from "./viewport";

const ANIMATION_MS = 300;
const CLICK_SLOP_PX = 3;
const FIT_PADDING_PX = 110;
const INSPECTOR_WIDTH_PX = 390;
/** Zoomed out further than this, names on cards are hard to read. */
const READABLE_SCALE = 0.7;
/** Below this the inspector covers most of the tree, so nothing avoids it. */
const INSPECTOR_BESIDE_TREE_PX = 900;

/** How much of the canvas' right side an open inspector takes up. */
function inspectorInset(canvasWidth: number): number {
  return canvasWidth > INSPECTOR_BESIDE_TREE_PX ? INSPECTOR_WIDTH_PX + 16 : 0;
}

/** Room for the floating toolbars above and below the tree. */
const CARD_INSETS = { top: 76, right: 24, bottom: 76, left: 24 };

type Gesture =
  | { mode: "none" }
  | { mode: "pan"; moved: boolean; camera: Camera; start: Point }
  | { mode: "pinch"; camera: Camera; start: [Point, Point] };

/** Safari reports trackpad pinches as these instead of ctrl+wheel. */
interface SafariGestureEvent extends Event {
  scale: number;
  clientX: number;
  clientY: number;
}

/**
 * Pan, zoom and fit for the tree canvas. Refits whenever `fitRequest` changes;
 * `onBackgroundClick` fires for a press on the canvas that did not drag.
 */
export function useTreeCamera(
  layout: TreeLayout,
  fitRequest: number,
  inspectorOpen: boolean,
  onBackgroundClick: () => void,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, scale: 1 });
  const [viewport, setViewport] = useState<ViewportSize>({
    width: 0,
    height: 0,
  });
  const [animating, setAnimating] = useState(false);
  const animationTimer = useRef<number | undefined>(undefined);
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  const pointersRef = useRef(new Map<number, Point>());
  const gestureRef = useRef<Gesture>({ mode: "none" });
  const anchorRef = useRef<LayoutNode | null>(null);
  const revealSlotOfRef = useRef<string | null>(null);
  const fittedRequestRef = useRef<number | null>(null);

  const stopAnimating = useCallback(() => {
    window.clearTimeout(animationTimer.current);
    setAnimating(false);
  }, []);

  const animateTo = useCallback((next: Camera) => {
    window.clearTimeout(animationTimer.current);
    setAnimating(true);
    setCamera(next);
    animationTimer.current = window.setTimeout(
      () => setAnimating(false),
      ANIMATION_MS,
    );
  }, []);

  useEffect(() => () => window.clearTimeout(animationTimer.current), []);

  const fitView = useCallback(
    (animate = true) => {
      const el = containerRef.current;
      if (!el || layout.nodes.length === 0) return;
      const h = el.clientHeight;
      const w =
        el.clientWidth - (inspectorOpen ? inspectorInset(el.clientWidth) : 0);
      const { minX, minY, maxX, maxY } = layout.bounds;
      const scale = Math.max(
        0.35,
        Math.min(
          1,
          (w - FIT_PADDING_PX * 2) / Math.max(maxX - minX, NODE_WIDTH),
          (h - FIT_PADDING_PX * 2) / Math.max(maxY - minY, NODE_HEIGHT),
        ),
      );
      const next = {
        x: w / 2 - ((minX + maxX) / 2) * scale,
        y: h / 2 - ((minY + maxY) / 2) * scale,
        scale,
      };
      if (animate) animateTo(next);
      else setCamera(next);
    },
    [layout, inspectorOpen, animateTo],
  );

  // Fit when the tree is re-centred; the very first fit should not slide in.
  useEffect(() => {
    if (layout.nodes.length === 0) return;
    if (fittedRequestRef.current === fitRequest) return;
    const isFirst = fittedRequestRef.current === null;
    fittedRequestRef.current = fitRequest;
    fitView(!isFirst);
  }, [layout, fitRequest, fitView]);

  // Keep the toggled node still on screen while the tree reflows around it.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    anchorRef.current = null;
    const moved = anchor && layout.nodeByKey.get(anchor.key);
    if (!anchor || !moved) return;
    setCamera((prev) => ({
      ...prev,
      x: prev.x + (anchor.x - moved.x) * prev.scale,
      y: prev.y + (anchor.y - moved.y) * prev.scale,
    }));
  }, [layout]);

  const anchorNode = useCallback((node: LayoutNode) => {
    anchorRef.current = node;
  }, []);

  /** Once the tree reflows, brings the empty parent slot above a node in view. */
  const revealSlotOf = useCallback((node: LayoutNode) => {
    revealSlotOfRef.current = node.key;
  }, []);

  /** Centres a point, leaving room for the inspector on wide screens. */
  const centerOn = useCallback(
    (pos: Point) => {
      const el = containerRef.current;
      if (!el) return;
      const { clientWidth: w, clientHeight: h } = el;
      const centerX =
        w > INSPECTOR_BESIDE_TREE_PX ? (w - INSPECTOR_WIDTH_PX) / 2 : w / 2;
      const scale = Math.max(cameraRef.current.scale, 0.92);
      animateTo({
        x: centerX - pos.x * scale,
        y: h / 2 - pos.y * scale,
        scale,
      });
    },
    [animateTo],
  );

  /** Moves only as far as needed to show a card next to the inspector. */
  const bringIntoView = useCallback(
    (pos: Point) => {
      const el = containerRef.current;
      if (!el) return;
      const { clientWidth: width, clientHeight: height } = el;
      const next = panCardIntoView(cameraRef.current, { width, height }, pos, {
        ...CARD_INSETS,
        right: CARD_INSETS.right + inspectorInset(width),
      });
      if (next !== cameraRef.current) animateTo(next);
    },
    [animateTo],
  );

  /** Shows cards together, zooming out only if they would not otherwise fit. */
  const showTogether = useCallback(
    (cards: Point[]) => {
      const el = containerRef.current;
      if (!el || cards.length === 0) return;
      const left = CARD_INSETS.left;
      const top = CARD_INSETS.top;
      const width = el.clientWidth - left - CARD_INSETS.right;
      const height = el.clientHeight - top - CARD_INSETS.bottom;
      const xs = cards.map((card) => card.x);
      const ys = cards.map((card) => card.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const scale = Math.min(
        Math.max(cameraRef.current.scale, READABLE_SCALE),
        width / (maxX - minX + NODE_WIDTH * 2),
        height / (maxY - minY + NODE_HEIGHT * 2),
      );
      animateTo({
        x: left + width / 2 - ((minX + maxX) / 2) * scale,
        y: top + height / 2 - ((minY + maxY) / 2) * scale,
        scale,
      });
    },
    [animateTo],
  );

  useEffect(() => {
    const childKey = revealSlotOfRef.current;
    revealSlotOfRef.current = null;
    const slot = layout.parentSlots.find((s) => s.childKey === childKey);
    if (!slot) return;
    // Waits a frame so it starts from where the anchoring above left the view.
    const frame = requestAnimationFrame(() => bringIntoView(slot));
    return () => cancelAnimationFrame(frame);
  }, [layout, bringIntoView]);

  const zoomBy = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      if (!el) return;
      const center = { x: el.clientWidth / 2, y: el.clientHeight / 2 };
      animateTo(zoomAround(cameraRef.current, center, factor));
    },
    [animateTo],
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setViewport({ width: el.clientWidth, height: el.clientHeight }),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Two-finger scroll pans; pinch or Ctrl/Cmd+scroll zooms around the cursor.
  // Listeners are attached by hand because React's wheel events are passive.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const toLocal = (e: { clientX: number; clientY: number }): Point => {
      const rect = el.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopAnimating();
      const cursor = toLocal(e);
      setCamera((prev) =>
        e.ctrlKey || e.metaKey
          ? applyWheelZoom(
              prev,
              cursor,
              // Browsers send trackpad pinches as ctrl+wheel with tiny deltas.
              e.ctrlKey ? e.deltaY * 5 : e.deltaY,
              e.deltaMode,
            )
          : applyWheelPan(prev, e.deltaX, e.deltaY, e.deltaMode),
      );
    };

    let lastScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      stopAnimating();
      lastScale = 1;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      // On touch screens the pointer handlers already deal with the pinch.
      if (pointersRef.current.size > 0) return;
      const e = event as SafariGestureEvent;
      const factor = e.scale / lastScale;
      lastScale = e.scale;
      const cursor = toLocal(e);
      setCamera((prev) => zoomAround(prev, cursor, factor));
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, [stopAnimating]);

  function localPoint(e: PointerEvent<HTMLDivElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;

    const start = localPoint(e);
    pointersRef.current.set(e.pointerId, start);
    e.currentTarget.setPointerCapture(e.pointerId);
    stopAnimating();

    const points = [...pointersRef.current.values()];
    if (points.length === 1) {
      gestureRef.current = {
        mode: "pan",
        moved: false,
        camera: cameraRef.current,
        start,
      };
    } else if (points.length === 2) {
      gestureRef.current = {
        mode: "pinch",
        camera: cameraRef.current,
        start: [points[0], points[1]],
      };
    }
  }

  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(e.pointerId)) return;
    const point = localPoint(e);
    pointersRef.current.set(e.pointerId, point);

    const gesture = gestureRef.current;
    if (gesture.mode === "pinch") {
      const [p1, p2] = pointersRef.current.values();
      setCamera(applyPinchZoom(gesture.camera, ...gesture.start, p1, p2));
    } else if (gesture.mode === "pan") {
      const dx = point.x - gesture.start.x;
      const dy = point.y - gesture.start.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > CLICK_SLOP_PX) {
        gesture.moved = true;
      }
      setCamera({
        ...gesture.camera,
        x: gesture.camera.x + dx,
        y: gesture.camera.y + dy,
      });
    }
  }

  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.delete(e.pointerId)) return;
    const gesture = gestureRef.current;
    const [remaining] = pointersRef.current.values();

    if (pointersRef.current.size === 1) {
      // One finger lifted from a pinch: carry on as a pan.
      gestureRef.current = {
        mode: "pan",
        moved: true,
        camera: cameraRef.current,
        start: remaining,
      };
    } else if (pointersRef.current.size === 0) {
      gestureRef.current = { mode: "none" };
      if (gesture.mode === "pan" && !gesture.moved && e.type === "pointerup") {
        onBackgroundClick();
      }
    }
  }

  return {
    containerRef,
    camera,
    viewport,
    animating,
    fitView,
    zoomBy,
    centerOn,
    bringIntoView,
    showTogether,
    anchorNode,
    revealSlotOf,
    pointerHandlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
    },
  };
}
