import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { trimFlight, trimRail, type Trim } from '../arch.ts';
import type { Stair } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { isGrand } from '../gen/stairs.ts';
import { edgeDist, inRect, inset, overlaps, rCenter, rd, rw, type Rect } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { Door, PRoom, Plan } from '../plan.ts';

type RectOf = (s: Stair, pad?: number) => Rect;
const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const doorsOf = (r: PRoom) => r.doors.filter((d) => d.kind !== 'window');
const fitted = new WeakSet<Stair>();
export const isFitted = (s: Stair) => fitted.has(s);

const PASSAGE = 1.15;

function joined(p: Plan, r: PRoom, foot: XZ, box: Rect) {
  const g = p.grid, W = g.w, b = inset(box, -0.45), k0 = g.idx(foot[0], foot[1]);
  const ok = (k: number) => k >= 0 && p.cellRoom[k] === r.i && !!p.reach[k] && !inRect(b, g.cx(k), g.cz(k));
  if (!ok(k0)) return false;
  const seen = new Set([k0]), q = [k0];
  for (const k of q) for (const m of [k + 1, k - 1, k + W, k - W]) if (!seen.has(m) && ok(m)) { seen.add(m); q.push(m); }
  return doorsOf(r).every((d) => {
    const n = into(d, r.i);
    return [0.4, 0.7].some((s) => [0, -0.3, 0.3].some((o) => seen.has(g.idx(d.at[0] + n[0] * (s + d.gap) - n[1] * o, d.at[1] + n[1] * (s + d.gap) + n[0] * o))));
  });
}

function switchback(p: Plan, s: Stair, r: PRoom, rect: RectOf): Stair | null {
  const b = inset(r.inner, 0.12), [cx, cz] = rCenter(b), door = r.doors[0];
  const keep = doorsOf(r).map((d) => approach(d, r.i, d.gap + 0.7, 0.3, 1.4));
  let best: Stair | null = null, bs = -Infinity;
  for (const dir of [[1, 0], [-1, 0], [0, 1], [0, -1]] as XZ[]) {
    const len = dir[0] ? rw(b) : rd(b), wid = dir[0] ? rd(b) : rw(b), sx = -dir[1], sz = dir[0];
    const wide = Math.min(1.4, (wid - 0.12) / 2), beside = Math.min(wide, (wid - PASSAGE - 0.12) / 2);
    if (wide < 0.9) continue;
    const widths = [wide, beside, 1, 0.9].filter((v, i, a) => v >= 0.9 && v <= wide && a.indexOf(v) === i);
    for (const half of [0.95, 0.85]) for (let run = Math.min(3.2, len - half - 1.15); run >= 1.5; run -= 0.2) {
      if (half < 0.95 && best) break;
      for (const w of widths) for (const side of [1, -1]) {
        const back = w + 0.12, span = w + back, mid = (side * (wid - span)) / 2, s0 = len / 2 - run - half;
        const o: XZ = [cx + dir[0] * s0 + sx * (mid - back / 2), cz + dir[1] * s0 + sz * (mid - back / 2)];
        const st: Stair = { link: s.link, o, yaw: yawFromDir(dir[0], dir[1]), w, run, back, half, rise: Math.min(run * 0.7, p.height / 2), at: [o[0] - dir[0] * 0.65, o[1] - dir[1] * 0.65] };
        const score = run * w * 1.5 - Math.hypot(st.at[0] - door.at[0], st.at[1] - door.at[1]) * 0.4 + (side > 0 && wid - span > 0.5 ? 2 : 0);
        if (score <= bs) continue;
        const box = rect(st, 0.05);
        if (keep.some((q) => overlaps(q, box)) || !joined(p, r, st.at, rect(st))) continue;
        best = st; bs = score;
      }
    }
  }
  return best;
}

const doorable = (p: Plan) => p.height >= 3.1;

function landed(p: Plan, s: Stair): Stair {
  if (!doorable(p) || s.run < 1.7) return { ...s, rise: Math.min(p.height, s.run * 0.95) };
  const half = Math.min(1, s.run * 0.3), run = s.run - half;
  return { ...s, run, half, rise: Math.min(run * 0.7, p.height - 2.05) };
}

export function headFlights(p: Plan, flights: Stair[], rect: RectOf): Stair[] {
  return flights.map((s) => {
    const r = p.rooms[s.link.room];
    if (!r || r.kind !== 'stairs' || isGrand(r) || !r.doors.length) return s;
    const out = s.back ? s : switchback(p, s, r, rect) ?? landed(p, s);
    fitted.add(out);
    return out;
  });
}

const RAIL = 0xb0b0b0, POST = 0x8a8a8a;

function hatch(M: Mesher, x0: number, x1: number, z0: number, z1: number, H: number) {
  const w = x1 - x0, d = z1 - z0, x = (x0 + x1) / 2, z = (z0 + z1) / 2, y = H - 0.22;
  M.quad('paint', 0x34363a, [x0, H - 0.03, z0], [w, 0, 0], [0, 0, d]);
  for (const e of [x0, x1]) M.box('paint', 0xc8c4bc, e, y, z, 0.12, 0.22, d + 0.12, 't');
  for (const e of [z0, z1]) M.box('paint', 0xc8c4bc, x, y, e, w + 0.12, 0.22, 0.12, 't');
}

function rail(M: Mesher, x: number, y0: number, z0: number, y1: number, z1: number, H: number) {
  const top = (y: number) => Math.min(H - 0.08, y + 0.9), n = Math.max(1, Math.round(Math.abs(z1 - z0) / 1.2));
  M.rod('metal', RAIL, [x, top(y0), z0], [x, top(y1), z1], 0.04);
  for (let i = 0; i <= n; i++) {
    const t = i / n, y = y0 + (y1 - y0) * t;
    M.box('metal', POST, x, y, z0 + (z1 - z0) * t, 0.035, top(y) - y, 0.035);
  }
}

export function drawSwitchback(M: Mesher, p: Plan, s: Stair, body: Mat, step: number, trim?: Trim) {
  if (!fitted.has(s) || !s.back) return false;
  const r = p.rooms[s.link.room], H = p.height, n = Math.max(4, Math.round(s.rise / 0.17)), run = s.run / n, rise = s.rise / n, span = s.w + s.back;
  const side = shade(step, 0.85), nose = 0x4a4a4a;
  M.box(body, step, s.back / 2, 0, -s.run - s.half / 2, span, s.rise, s.half, 'b');
  const [fx, fz] = yawForward(s.yaw), open = (x: number, f: number) => edgeDist(r.poly, s.o[0] - fz * x + fx * f, s.o[1] + fx * x + fz * f) >= 0.5;
  if (trim && s.rise + 1 < H) {
    const mid = s.run + s.half / 2, e = span - s.w / 2;
    if (open(-s.w / 2, mid)) trimRail(trim, s, r, -s.w / 2, -s.run, -s.w / 2, -s.run - s.half, s.rise);
    if (open(e, mid)) trimRail(trim, s, r, e, -s.run, e, -s.run - s.half, s.rise);
    if (open(s.back / 2, s.run + s.half)) trimRail(trim, s, r, -s.w / 2, -s.run - s.half, e, -s.run - s.half, s.rise);
  }
  const m = Math.min(n, Math.ceil((H - s.rise) / rise - 0.01)), len = m * run, up = m * rise, T = 0.2;
  const x0 = s.back - s.w / 2, x1 = s.back + s.w / 2, z0 = -s.run, y0 = s.rise;
  const kit = trim ? trimFlight(trim, s, r, { x: s.back, y: y0, z: z0, back: true, rise: up, steps: m, rails: [] }) : null;
  for (let i = 0; i < m && !kit?.stepped; i++) {
    const lo = y0 + i * rise, hi = Math.min(H, lo + rise);
    M.box(body, shade(step, 0.94), s.back, lo, z0 + (i + 0.5) * run, s.w, hi - lo, run, 'b');
    if (hi < H - 0.01) M.box('paint', nose, s.back, hi, z0 + i * run + 0.04, s.w, 0.005, 0.08, 'b');
  }
  const tuck = kit?.stepped ? 0.06 : 0, yb = y0 - T - (kit?.stepped ? Math.max(0, kit.tread) : 0), a = x0 + tuck, b = x1 - tuck, sw = b - a;
  M.quad(body, side, [a, yb, z0], [sw, 0, 0], [0, up, len]);
  M.quad(body, side, [b, yb, z0], [0, T, 0], [0, up, len]);
  M.quad(body, side, [a, yb, z0], [0, up, len], [0, T, 0]);
  if (!kit?.stepped) M.quad(body, side, [a, yb + up, z0 + len], [sw, 0, 0], [0, T, 0]);
  const k = Math.min(m, Math.floor((H - 1 - y0) / rise));
  const railed = trim && k >= 3 ? trim.stair('stair_balustrade', r, 0, k * run, k * rise, 1) : null;
  if (trim && railed) { const f = s.run - (k * run) / 2, x = x0 + 0.05; trim.put(railed, r.i, s.o[0] - fz * x + fx * f, y0, s.o[1] + fx * x + fz * f, s.yaw + Math.PI * 1.5); }
  const j = Math.max(1, Math.min(m, Math.floor((H - 0.9 - y0) / rise)));
  if (!railed && j > 1) rail(M, x0 + 0.04, y0 + rise, z0 + run / 2, y0 + j * rise, z0 + (j - 0.5) * run, H);
  if (H - y0 - up < 0.6) hatch(M, x0 - 0.04, x1 + 0.04, z0 + Math.max(0, len * (1 - 1.9 / up)), z0 + len + 0.05, H);
  return true;
}

export function drawHead(M: Mesher, p: Plan, s: Stair, body: Mat, step: number) {
  if (!fitted.has(s) || s.back) return;
  const H = p.height;
  if (!s.half) {
    if (s.rise > H - 0.3) hatch(M, -s.w / 2 - 0.05, s.w / 2 + 0.05, -s.run, -s.run + Math.min(s.run, (1.8 * s.run) / s.rise), H);
    return;
  }
  const end = -s.run - s.half;
  M.box(body, step, 0, 0, -s.run - s.half / 2, s.w, s.rise, s.half, 'b');
  const r = p.rooms[s.link.room], [fx, fz] = yawForward(s.yaw), sx = -fz, sz = fx;
  const wall = (x: number, f: number) => edgeDist(r.poly, s.o[0] + sx * x + fx * f, s.o[1] + sz * x + fz * f);
  const ahead = wall(0, s.run + s.half);
  for (const k of [-1, 1]) if (wall((k * s.w) / 2, s.run + s.half / 2) >= 0.4) rail(M, k * (s.w / 2 - 0.03), s.rise, -s.run, s.rise, end + 0.05, H);
  if (ahead >= 0.4) return;
  const h = Math.min(2.05, H - s.rise - 0.08), z = end - ahead + 0.1, w = Math.min(1, s.w - 0.1);
  M.box('paint', 0x5a6068, 0, s.rise, z, w + 0.1, h + 0.05, 0.06, 'b');
  M.box('paint', 0x7d838a, 0, s.rise, z + 0.02, w, h, 0.05, 'b');
  M.box('gloss', 0x202830, 0, s.rise + h * 0.55, z + 0.05, 0.22, h * 0.3, 0.01);
  M.box('metal', RAIL, 0, s.rise + 0.95, z + 0.07, w * 0.75, 0.05, 0.05);
}
