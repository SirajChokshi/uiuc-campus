
type Obj = Record<string, unknown>;
const objs = (v: unknown) => (Array.isArray(v) ? v.filter((q): q is Obj => !!q && typeof q === 'object') : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function withElevators(m: Obj): Obj[] {
  const links = objs(m.links);
  if (!Array.isArray(m.elevators)) return links;
  const last = new Map<unknown, Obj>(), out = [...links];
  const front = (s: Obj) => {
    const [x, z] = s.at as number[], yaw = s.yaw as number;
    return { at: [x - Math.sin(yaw) * 0.6, z - Math.cos(yaw) * 0.6], ...(fin(s.y) && { y: s.y }), yaw };
  };
  const stops = objs(m.elevators).filter((s) => fin(s.level) && fin(s.yaw) && Array.isArray(s.at) && s.at.length === 2 && s.at.every(fin)).sort((a, b) => (a.level as number) - (b.level as number));
  for (const s of stops) {
    const p = last.get(s.shaft);
    last.set(s.shaft, s);
    if (p && p.level !== s.level) out.push({ kind: 'elevator', mode: 'teleport', from: p.level, to: s.level, ...front(p), arrive: front(s) });
  }
  return out;
}
