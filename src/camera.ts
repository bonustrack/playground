export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface WorldRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.2;
export const MAX_ZOOM = 3;
export const DEFAULT_ZOOM = 1;
export const DOT_SPACING = 24;
export const ZOOM_BUTTON_FACTOR = 1.25;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(screenX: number, screenY: number, camera: CameraState): Point {
  return { x: (screenX - camera.x) / camera.zoom, y: (screenY - camera.y) / camera.zoom };
}

export function worldToScreen(worldX: number, worldY: number, camera: CameraState): Point {
  return { x: worldX * camera.zoom + camera.x, y: worldY * camera.zoom + camera.y };
}

export function zoomAtPoint(camera: CameraState, nextZoom: number, pivotX: number, pivotY: number): CameraState {
  const clamped = clampZoom(nextZoom);
  const worldPivot = screenToWorld(pivotX, pivotY, camera);
  return { x: pivotX - worldPivot.x * clamped, y: pivotY - worldPivot.y * clamped, zoom: clamped };
}

export function centerCamera(width: number, height: number, zoom = DEFAULT_ZOOM): CameraState {
  const clamped = clampZoom(zoom);
  return { x: width / 2, y: height / 2, zoom: clamped };
}

export function focusWorldPoint(worldX: number, worldY: number, width: number, height: number, zoom: number): CameraState {
  const clamped = clampZoom(zoom);
  return { x: width / 2 - worldX * clamped, y: height / 2 - worldY * clamped, zoom: clamped };
}

export function getViewportWorldRect(camera: CameraState, viewportWidth: number, viewportHeight: number): WorldRect {
  return {
    x: -camera.x / camera.zoom,
    y: -camera.y / camera.zoom,
    width: viewportWidth / camera.zoom,
    height: viewportHeight / camera.zoom,
  };
}

export function fitWorldRect(rect: WorldRect, viewportWidth: number, viewportHeight: number): CameraState {
  const safeW = Math.max(1, rect.width);
  const safeH = Math.max(1, rect.height);
  const zoom = clampZoom(Math.min(viewportWidth / safeW, viewportHeight / safeH));
  const centerX = rect.x + safeW / 2;
  const centerY = rect.y + safeH / 2;
  return { x: viewportWidth / 2 - centerX * zoom, y: viewportHeight / 2 - centerY * zoom, zoom };
}

export function rectsIntersect(a: WorldRect, b: WorldRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function pointInRect(point: Point, rect: WorldRect): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function formatZoomPercent(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}
