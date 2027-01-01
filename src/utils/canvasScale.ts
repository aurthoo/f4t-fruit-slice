const MAX_CANVAS_SCALE = 2;

export function getCanvasScale(devicePixelRatio: number): number {
  if (!Number.isFinite(devicePixelRatio) || devicePixelRatio <= 0) return 1;
  return Math.min(devicePixelRatio, MAX_CANVAS_SCALE);
}
