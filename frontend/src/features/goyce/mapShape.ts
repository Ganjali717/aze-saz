// The frame of the map in degrees and in units of the drawing.
export const W = 1000;
export const H = 620;
const LON = [44.78, 45.98] as const;
const LAT = [40.74, 40.02] as const;

/** Where a place is on the map; null: outside of it. */
export function project(lat: number, lon: number): { x: number; y: number } | null {
  const x = ((lon - LON[0]) / (LON[1] - LON[0])) * W;
  const y = ((lat - LAT[0]) / (LAT[1] - LAT[0])) * H;
  return x >= 0 && x <= W && y >= 0 && y <= H ? { x, y } : null;
}

// The lake, roughly: a sketch, and the page says so.
const shore: [number, number][] = [
  [40.56, 44.99], [40.62, 45.06], [40.59, 45.16], [40.5, 45.26], [40.43, 45.37], [40.35, 45.5], [40.25, 45.61],
  [40.2, 45.6], [40.18, 45.47], [40.16, 45.32], [40.21, 45.22], [40.3, 45.22], [40.38, 45.24], [40.43, 45.17], [40.41, 45.1], [40.49, 45.03],
];

/** A smooth closed line through the points of the shore. */
export const LAKE = (() => {
  const p = shore.map(([lat, lon]) => project(lat, lon) ?? { x: 0, y: 0 });
  const mid = (i: number) => {
    const a = p[i % p.length] ?? { x: 0, y: 0 };
    const b = p[(i + 1) % p.length] ?? { x: 0, y: 0 };
    return `${((a.x + b.x) / 2).toFixed(0)} ${((a.y + b.y) / 2).toFixed(0)}`;
  };
  return `M${mid(p.length - 1)} ${p.map((a, i) => `Q${a.x.toFixed(0)} ${a.y.toFixed(0)} ${mid(i)}`).join(' ')}Z`;
})();
