
type Obj = Record<string, unknown>;

const REFIT: Record<string, { was: [number, number, number]; width: number; path: [number, number, number][] }> = {
  'psychology-well-stair': {
    was: [1.5, 7.572, -42.574], width: 3.6,
    path: [[7.593, -41.624, -0.06], [6.193, -41.593, -0.06], [3.394, -41.533, -1.334], [2.094, -41.505, -1.334], [-0.355, -41.452, -2.448],
      [-3.526, -41.383, -2.448], [-3.476, -39.084, -2.448], [-3.393, -35.235, -4.2], [-3.371, -34.235, -4.2]],
  },
};

export function refitCut<T>(c: T): T {
  const o = c as Obj | null, r = o && typeof o.id === 'string' ? REFIT[o.id] : undefined;
  if (!o || !r || o.width !== r.was[0] || !Array.isArray(o.path)) return c;
  const p = o.path[0];
  if (!Array.isArray(p) || !(Math.hypot(p[0] - r.was[1], p[1] - r.was[2]) < 0.05)) return c;
  return { ...o, width: r.width, path: r.path.map((q) => [...q]) } as T;
}
