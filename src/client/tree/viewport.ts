import { type LayoutNode, NODE_HEIGHT, NODE_WIDTH } from "./layout";

export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

const MIN_CAMERA_SCALE = 0.25;
const MAX_CAMERA_SCALE = 2.2;

export function clampScale(scale: number): number {
  return Math.max(MIN_CAMERA_SCALE, Math.min(MAX_CAMERA_SCALE, scale));
}

/**
 * Computes the next camera for a wheel/trackpad scroll event using continuous
 * exponential scaling (proportional to deltaY) anchored around the cursor.
 */
export function applyWheelZoom(
  camera: Camera,
  cursor: Point,
  deltaY: number,
  deltaMode: number,
): Camera {
  let normalizedDelta = deltaY;
  if (deltaMode === 1) normalizedDelta *= 18;
  else if (deltaMode === 2) normalizedDelta *= 300;

  // Clamp extreme deltas from fast mouse wheels while keeping trackpad pinches fluid
  const clampedDelta = Math.max(-240, Math.min(240, normalizedDelta));
  const factor = 2 ** (-0.0022 * clampedDelta);
  const nextScale = clampScale(camera.scale * factor);
  const ratio = nextScale / camera.scale;

  return {
    x: cursor.x - (cursor.x - camera.x) * ratio,
    y: cursor.y - (cursor.y - camera.y) * ratio,
    scale: nextScale,
  };
}

/**
 * Computes the camera for a two-finger pinch gesture given the initial
 * pinch state and the current two pointer positions (in container-local coords).
 */
export function applyPinchZoom(
  startCamera: Camera,
  startP1: Point,
  startP2: Point,
  currP1: Point,
  currP2: Point,
): Camera {
  const startDist = Math.hypot(startP2.x - startP1.x, startP2.y - startP1.y);
  if (startDist < 1) return startCamera;

  const currDist = Math.hypot(currP2.x - currP1.x, currP2.y - currP1.y);
  const nextScale = clampScale(startCamera.scale * (currDist / startDist));
  const ratio = nextScale / startCamera.scale;

  const startMidX = (startP1.x + startP2.x) / 2;
  const startMidY = (startP1.y + startP2.y) / 2;
  const currMidX = (currP1.x + currP2.x) / 2;
  const currMidY = (currP1.y + currP2.y) / 2;

  return {
    x: currMidX - (startMidX - startCamera.x) * ratio,
    y: currMidY - (startMidY - startCamera.y) * ratio,
    scale: nextScale,
  };
}

/**
 * Returns nodes whose bounding boxes intersect the visible viewport (plus a
 * generous screen-space margin so panning and animated transitions never pop).
 */
export function getVisibleNodes(
  nodes: LayoutNode[],
  camera: Camera,
  viewport: ViewportSize,
  selectedPersonId: number | null,
  marginPx = 220,
): LayoutNode[] {
  if (viewport.width <= 0 || viewport.height <= 0 || camera.scale <= 0) {
    return nodes;
  }

  const worldMinX = (-marginPx - camera.x) / camera.scale;
  const worldMaxX = (viewport.width + marginPx - camera.x) / camera.scale;
  const worldMinY = (-marginPx - camera.y) / camera.scale;
  const worldMaxY = (viewport.height + marginPx - camera.y) / camera.scale;

  const halfW = NODE_WIDTH / 2 + 24;
  const halfH = NODE_HEIGHT / 2 + 24;

  return nodes.filter((node) => {
    if (selectedPersonId !== null && node.personId === selectedPersonId) {
      return true;
    }
    return (
      node.x + halfW >= worldMinX &&
      node.x - halfW <= worldMaxX &&
      node.y + halfH >= worldMinY &&
      node.y - halfH <= worldMaxY
    );
  });
}

/**
 * Computes zoom-adaptive SVG stroke widths so connector lines remain legible
 * when zoomed out without looking bulky at 100% scale.
 */
export function getConnectorStrokeWidths(scale: number): {
  bus: number;
  couple: number;
  halo: number;
  ringRadius: number;
} {
  const safeScale = Math.max(MIN_CAMERA_SCALE, scale);
  const bus = Math.min(5.5, Math.max(2, 1.5 / safeScale));
  const couple = Math.min(6, Math.max(2.5, 1.8 / safeScale));
  const halo = bus + 3;
  const ringRadius = Math.min(6.5, Math.max(4, 2.8 / safeScale));
  return { bus, couple, halo, ringRadius };
}
