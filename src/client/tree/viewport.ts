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

function clampScale(scale: number): number {
  return Math.max(MIN_CAMERA_SCALE, Math.min(MAX_CAMERA_SCALE, scale));
}

/** Zooms by `factor` while keeping `point` still on screen. */
export function zoomAround(
  camera: Camera,
  point: Point,
  factor: number,
): Camera {
  const scale = clampScale(camera.scale * factor);
  const ratio = scale / camera.scale;
  return {
    x: point.x - (point.x - camera.x) * ratio,
    y: point.y - (point.y - camera.y) * ratio,
    scale,
  };
}

/** Wheel deltas may be in pixels, lines or pages; returns pixels. */
function wheelPixels(delta: number, deltaMode: number): number {
  if (deltaMode === 1) return delta * 18;
  if (deltaMode === 2) return delta * 300;
  return delta;
}

/** Moves the camera with a two-finger scroll or mouse wheel. */
export function applyWheelPan(
  camera: Camera,
  deltaX: number,
  deltaY: number,
  deltaMode: number,
): Camera {
  return {
    ...camera,
    x: camera.x - wheelPixels(deltaX, deltaMode),
    y: camera.y - wheelPixels(deltaY, deltaMode),
  };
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
  // Clamp extreme deltas from fast mouse wheels while keeping trackpad pinches fluid
  const delta = Math.max(-240, Math.min(240, wheelPixels(deltaY, deltaMode)));
  return zoomAround(camera, cursor, 2 ** (-0.0022 * delta));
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

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** The smallest shift that puts `size` around `center` between the bounds. */
function shiftInto(
  center: number,
  size: number,
  min: number,
  max: number,
): number {
  // Something larger than the space can only be centred in it.
  if (size > max - min) return (min + max) / 2 - center;
  if (center - size / 2 < min) return min - (center - size / 2);
  if (center + size / 2 > max) return max - (center + size / 2);
  return 0;
}

/**
 * Pans just enough to bring a person's card fully into the part of the screen
 * that `insets` leave free. Returns the same camera when it is already there.
 */
export function panCardIntoView(
  camera: Camera,
  viewport: ViewportSize,
  position: Point,
  insets: Insets,
): Camera {
  const dx = shiftInto(
    camera.x + position.x * camera.scale,
    NODE_WIDTH * camera.scale,
    insets.left,
    viewport.width - insets.right,
  );
  const dy = shiftInto(
    camera.y + position.y * camera.scale,
    NODE_HEIGHT * camera.scale,
    insets.top,
    viewport.height - insets.bottom,
  );
  if (dx === 0 && dy === 0) return camera;
  return { ...camera, x: camera.x + dx, y: camera.y + dy };
}
