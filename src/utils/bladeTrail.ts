export interface TimedPoint {
  t: number;
}

/** Remove expired trail points in place without shifting once per point. */
export function expireBladePoints<T extends TimedPoint>(
  points: T[],
  now: number,
  lifetime = 300,
): void {
  let writeIndex = 0;
  for (let readIndex = 0; readIndex < points.length; readIndex++) {
    const point = points[readIndex];
    if (now - point.t <= lifetime) {
      points[writeIndex] = point;
      writeIndex++;
    }
  }
  points.length = writeIndex;
}
