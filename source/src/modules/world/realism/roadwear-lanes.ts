import { armS, type Arm, type Junction, type Street } from '../layout.ts';
import { Mesh } from '../mesh.ts';
import { L } from '../surfaces.ts';
import { PAINT_BASE } from './roadwear-paint.ts';
import { across, characterOf, jointSpan, jointsOf, opens, queueAt, slabsOf, wears } from './roadwear-plan.ts';

export const SPAN = 64, RUN = 128, LEAD = 32, ROW = 128;
const BLOCK = 64, MOST = ROW * 256;
export const TEXELS = 4;

const LAID = new Set<number>([L.asphalt, L.concrete, L.gravel, L.dirt]);
interface Spread { at: number; arm: Arm; base: number; uv: (x: number, z: number) => [number, number] }
const tables = new WeakMap<Street[], { first: Map<Street, number>; spreads: Map<Junction, Spread>; count: number }>();
const blocks = (st: Street) => Math.max(1, Math.ceil(st.e.line.len / BLOCK));

function index(streets: Street[]) {
  let t = tables.get(streets);
  if (t) return t;
  const first = new Map<Street, number>();
  let count = 0;
  for (const st of streets) {
    if (st.e.cls !== 'drive' || st.e.hidden || st.prof || !LAID.has(st.s.layer) || !wears(st) || !characterOf(st).lanes.length) continue;
    if (Math.max(st.e.hw, st.end[0].joinHw ?? 0, st.end[1].joinHw ?? 0) > SPAN / 2 - 2) continue;
    const n = blocks(st);
    if (count + n > MOST) break;
    first.set(st, count); count += n;
  }
  const spreads = new Map<Junction, Spread>(), seen = new Set<Junction>(), picks: { j: Junction; arm: Arm; k: number }[] = [];
  for (const st of first.keys()) for (const { junction: j } of slabsOf(st) ? st.end : []) {
    if (!j || seen.has(j) || j.y !== undefined || j.s.layer !== L.concrete) continue;
    seen.add(j);
    let arm: Arm | undefined, score = -1;
    for (const a of j.arms) {
      if (!first.has(a.st) || !slabsOf(a.st)) continue;
      const k = (across(a) ? 100 : 0) + a.st.e.rank * 10 + a.st.e.hw;
      if (k > score) { score = k; arm = a; }
    }
    if (arm) picks.push({ j, arm, k: score });
  }
  const lay = (j: Junction, arm: Arm, uv: Spread['uv']) => {
    const mid = uv(j.n.x, j.n.z)[1];
    if (count >= MOST || j.ring.some(([x, z]) => { const [o, s] = uv(x, z); return Math.abs(o) > SPAN / 2 - 1 || Math.abs(s - mid) > RUN / 2 - 1; })) return false;
    spreads.set(j, { at: count++, arm, base: mid - (RUN / 2 - LEAD), uv });
    return true;
  };
  for (const { j, arm, k } of picks.sort((p, q) => q.k - p.k)) {
    if (k < 100 && j.arms.some((a) => {
      const far = a.st.end[1 - a.end].junction, q = far && a.st.e.line.len < 20 ? spreads.get(far) : undefined;
      return q && lay(j, q.arm, q.uv);
    })) continue;
    const mouth = armS(arm, arm.st.end[arm.end].trim), [cx, cz, dx, dz] = arm.st.e.line.at(mouth);
    lay(j, arm, (x, z) => [(z - cz) * dx - (x - cx) * dz, mouth + (x - cx) * dx + (z - cz) * dz]);
  }
  tables.set(streets, (t = { first, spreads, count }));
  return t;
}
export const inlays = (streets: Street[], st: Street) => index(streets).first.has(st);

export function inlay(g: Mesh, streets: Street[], st: Street, draw: () => void) {
  const first = index(streets).first.get(st);
  if (first === undefined) return false;
  const put = Mesh.prototype.drape, last = blocks(st) - 1;
  g.drape = function (poly: number[][]) {
    let mid = 0;
    for (const p of poly) mid += p[3] / poly.length;
    const b = Math.min(last, Math.max(0, Math.floor(mid / BLOCK))), i = first + b;
    const u = PAINT_BASE + (i % ROW) * SPAN + SPAN / 2, v = PAINT_BASE + Math.floor(i / ROW) * RUN + LEAD - b * BLOCK;
    put.call(this, poly.map((p) => [p[0], p[1], u + p[2], v + p[3], p[4]]));
  };
  try { draw(); } finally { delete (g as { drape?: unknown }).drape; }
  return true;
}

export function spreadOn(streets: Street[], j: Junction) {
  const q = index(streets).spreads.get(j);
  if (!q) return null;
  const u = PAINT_BASE + (q.at % ROW) * SPAN + SPAN / 2, v = PAINT_BASE + Math.floor(q.at / ROW) * RUN + LEAD - q.base;
  return (x: number, z: number): [number, number] => { const [o, s] = q.uv(x, z); return [u + o, v + s]; };
}

const pair = (c: number[], i: number) => { const q = (o?: number) => (o === undefined ? 0 : Math.min(4000, Math.max(1, Math.round((o + 32) * 60)))); return q(c[i]) + 4096 * q(c[i + 1]); };

export function laneTable(streets: Street[]) {
  const { first, spreads, count } = index(streets), rows = Math.max(1, Math.ceil(count / ROW)), data = new Float32Array(rows * ROW * TEXELS * 4);
  for (const [st, at] of first) {
    const C = characterOf(st), e = st.e, len = e.line.len;
    const back = C.lanes.filter((l) => l.d < 0).length, hand = C.lanes[0].d === 0 ? 2 : C.count > C.lanes.length ? 1 : 0;
    const open = (opens(st, 0) ? 1 : 0) + (opens(st, 1) ? 2 : 0);
    const G = slabsOf(st), [lo, hi] = G ? jointSpan(st) : [st.end[0].trim, len - st.end[1].trim], [q0] = queueAt(st, 0), [q1] = queueAt(st, 1);
    const tag = (G ? G.seed : C.seed % 97) + 100 * C.kind + 400 * hand + 1200 * open;
    for (let b = 0; b < blocks(st); b++) data.set([
      b * BLOCK, C.left, st.laneW, G ? G.phase : jointsOf(st, C),
      C.count + 16 * back, e.hw, 0.45 + C.use * 0.55, C.age,
      lo, hi, q0 + 64 * q1, tag,
      st.end[0].stop, len - st.end[1].stop, ...(G ? [pair(G.cuts, 0), pair(G.cuts, 2)] : [0, 0]),
    ], (at + b) * TEXELS * 4);
  }
  for (const { at, arm, base } of spreads.values()) {
    const G = slabsOf(arm.st)!;
    const c = G.cuts, gap = c.length > 1 ? (c[c.length - 1] - c[0]) / (c.length - 1) : 3.6;
    data.set([base, 0, arm.st.laneW, G.phase, 0, SPAN, gap, characterOf(arm.st).age, base - RUN, base + 2 * RUN, 0, G.seed + 100, 0, 0, pair(c, 0), pair(c, 2)], at * TEXELS * 4);
  }
  return { data, width: ROW * TEXELS, height: rows };
}
