import type { WallFace, WallUse } from './api.ts';
import { buildSteps, type Clear, type Extras } from './build.ts';
import { MeshBuf } from './mesh.ts';
import { isOpen, type City, type Ids, type Model } from './model.ts';
import type { Edge } from './poly.ts';
import { reuse } from './spent.ts';
import { MODE, TRIM, type Style, type Win } from './style.ts';
import { storeBuilt } from './storefronts/stores.ts';

const REACH = 3.2, OUT = 6;
const SLICE = 3000, READ = 3000;
let buf: MeshBuf | undefined;
let open: { m: Model; steps: Generator<void, WallFace[]>; done?: WallFace[] } | undefined;
export const wallFaces: { clear?: Clear } = {};

interface Probe { e: Edge; lo: number; hi: number; face: WallFace }

export function groundWalls(city: City, id: string): WallFace[] | undefined {
  const m = city.models.get(id);
  if (!m) return;
  const held = open?.m === m ? open : undefined;
  open = undefined;
  if (held?.done) return held.done;
  const steps = held?.steps ?? survey(city, m, Infinity);
  for (;;) { const r = steps.next(); if (r.done) return r.value; }
}

export function warmGroundWalls(city: City, id: string): boolean {
  const m = city.models.get(id);
  if (!m) return true;
  if (open?.m !== m) open = { m, steps: survey(city, m, SLICE) };
  if (open.done) return true;
  try {
    const r = open.steps.next();
    if (!r.done) return false;
    open.done = r.value;
  } catch (err) { open = undefined; throw err; }
  return true;
}

function* survey(city: City, m: Model, slice: number): Generator<void, WallFace[]> {
  if (!m.detail || m.finish) { city.detail(m); if (slice < Infinity) yield; }
  if (storeBuilt(m)) return [];
  const wins: (Win | undefined)[] = [undefined];
  const wid = (w: Win | undefined) => (w && w.mode !== MODE.none ? wins.push(w) - 1 : 0);
  const put: (() => void)[] = [], undo: (() => void)[] = [];
  const swap = (o: { id: number; win?: Win }) => { const was = o.id, is = wid(o.win); put.push(() => { o.id = is; }); undo.push(() => { o.id = was; }); };

  const probes: Probe[] = [];
  m.detail!.forEach((d, mi) => {
    const q = m.masses[mi];
    const was = [...d.ids], is = was.map(([st]): [Style, Ids] => [st, [wid(st.win), wid(st.ground?.win), wid(st.top?.win)]]);
    put.push(() => { for (const [st, ids] of is) d.ids.set(st, ids); });
    undo.push(() => { for (const [st, ids] of was) d.ids.set(st, ids); });
    for (const w of d.walls) for (const p of w.fit?.panels ?? []) swap(p);
    if (!q.grounded || isOpen(q) || /canopy|greenhouse/.test(d.style.arch) || /chimney|silo|spire|tower|turret/.test(q.kind)) return;
    for (const w of d.walls) {
      if (w.ring || w.arc) continue;
      const e = w.e;
      for (const r of w.runs) {
        if (r.hide !== -Infinity || r.s1 - r.s0 < 2 || r.clear < 0.8) continue;
        const use: WallUse[] = [];
        const busy = (s0: number, s1: number, y0: number, y1: number, out: number, kind: WallUse['kind'] = 'solid') => use.push({ s0: s0 - r.s0, s1: s1 - r.s0, y0, y1, out, kind });
        for (const [a, b] of w.taken) if (b > r.s0 && a < r.s1) busy(a, b, -1e4, 1e4, 3, 'door');
        for (const o of m.doors ?? []) if (o.wall === w && o.s > r.s0 - 8 && o.s < r.s1 + 8) {
          const half = Math.max(o.span, o.w) / 2 + (o.ramp ? 3 : 0);
          busy(Math.min(o.s - half, o.room?.[0] ?? Infinity), Math.max(o.s + half, o.room?.[1] ?? -Infinity), -1e4, 1e4, Math.max(o.depth, 1), o.kind === 'garage' || o.leaf === 'overhead' ? 'bay' : 'door');
        }
        if (w.fit) {
          for (const p of w.fit.portals) busy(p.s0 - 0.5, p.s1 + 0.5, -1e4, 1e4, OUT, 'bay');
          for (const k of w.fit.cuts) if (!k.coat) busy(k.s0, k.s1, k.y0, k.y1, 0.5);
          for (const b of w.fit.bows) busy(b.s0, b.s1, b.y0, b.y1, b.depth);
        }
        const st = w.style;
        probes.push({ e: { ...e, a: [e.a[0] + e.tx * r.s0, e.a[1] + e.tz * r.s0] }, lo: r.g0 - 0.5, hi: r.g1 + REACH, face: {
          at: [e.a[0] + e.tx * r.s0, e.a[1] + e.tz * r.s0], dir: [e.tx, e.tz], normal: [e.nx, e.nz], length: r.s1 - r.s0,
          top: q.y1, clear: r.clear, front: w.front, street: r.street, plinth: st.plinthH > 0.15 && !w.taken.length ? 0.07 : 0, use,
        } });
      }
    }
  });
  if (!probes.length) return [];

  const ceiling = Math.max(...probes.map((p) => p.hi)), floor = Math.min(...probes.map((p) => p.lo));
  const b = (buf ??= new MeshBuf(8192)), feet: [number, number, number][] = [], ex: Extras = { signs: [], lamps: [], roof: { slopes: [], later: [], feet, ceiling } };
  reuse(b);
  b.nv = b.ni = 0; b.cuts = null; b.style = b.bay = 0;
  const build = buildSteps(m, b, 0, { id: (_, w) => wid(w) }, ex, true, wallFaces.clear, slice);
  for (;;) {
    for (const f of put) f();
    let more: boolean;
    try { more = !build.next().done; } finally { for (const f of undo) f(); }
    if (!more) break;
    yield;
  }
  reuse(b);
  if (slice < Infinity) yield;

  const f = b.f, step = slice < Infinity ? READ * 3 : Infinity;
  const S = [0, 0, 0], O = [0, 0, 0];
  let pause = step;
  for (let t = 0; t < b.ni; t += 3) {
    if (t > pause) { pause = t + step; yield; }
    const A = b.idx[t] * 10, B = b.idx[t + 1] * 10, C = b.idx[t + 2] * 10;
    const y0 = Math.min(f[A + 1], f[B + 1], f[C + 1]), y1 = Math.max(f[A + 1], f[B + 1], f[C + 1]);
    if (y0 > ceiling || y1 < floor) continue;
    const win = wins[f[A + 9]], bw = f[A + 8];
    const quad = !!win && bw > 0 && b.idx[t + 3] === b.idx[t] && t + 5 < b.ni && b.idx[t + 4] === b.idx[t + 2];
    for (const p of probes) {
      if (y0 > p.hi || y1 < p.lo) continue;
      const e = p.e;
      for (let k = 0; k < 3; k++) {
        const i = k === 0 ? A : k === 1 ? B : C, dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1];
        S[k] = dx * e.tx + dz * e.tz; O[k] = dx * e.nx + dz * e.nz;
      }
      const s0 = Math.min(S[0], S[1], S[2]), s1 = Math.max(S[0], S[1], S[2]);
      if (s1 < -0.5 || s0 > p.face.length + 0.5) continue;
      const o0 = Math.min(O[0], O[1], O[2]), o1 = Math.max(O[0], O[1], O[2]);
      if (o0 > OUT) continue;
      if (win && bw > 0.05) {
        if (!quad || Math.abs(o0) > 1.5 || f[A + 3] * e.nx + f[A + 5] * e.nz < 0.9 || f[A + 6] === f[B + 6]) continue;
        const wide = (win.mode === MODE.ribbon || win.mode === MODE.curtain) && win.lift !== -2;
        const half = wide ? bw / 2 : Math.min(win.w, bw) / 2 + (win.trimBits & TRIM.shutters ? 0.45 : win.trimBits & (TRIM.surround | TRIM.sill) ? 0.12 : 0.04);
        const u0 = f[A + 6], base = f[A + 1] - f[A + 7], top = f[C + 1], fh = Math.max(win.floorH, 0.3);
        for (let k = Math.floor(u0 / bw + 1e-3); k * bw < f[B + 6] - 1e-3; k++) {
          const mid = S[0] + (k + 0.5) * bw - u0, a = Math.max(S[0] - 0.1, mid - half), z = Math.min(S[1] + 0.1, mid + half);
          for (let r = Math.floor(f[A + 7] / fh + 1e-3); base + r * fh < Math.min(top, p.hi) - 1e-3; r++) {
            const lo = base + r * fh + win.sill, hi = Math.min(top, lo + win.h);
            if (win.mode === MODE.store && lo < p.lo + 1.8) { p.face.use.push({ s0: a, s1: z, y0: -1e4, y1: 1e4, out: 0, kind: 'door' }); continue; }
            if (hi > y0 && hi > p.lo) p.face.use.push({ s0: a, s1: z, y0: Math.max(y0, lo) - 0.12, y1: hi + 0.1, out: 0, kind: 'window' });
          }
        }
      } else if (o1 > 0.1 && y1 > p.lo + 0.6) {
        p.face.use.push(o1 > 0.7 && y0 > p.lo + 2.2 && s1 - s0 > 1 ? { s0, s1, y0: -1e4, y1: 1e4, out: o1, kind: 'door' } : { s0, s1, y0, y1, out: o1, kind: o1 < 0.3 ? 'trim' : 'solid' });
      }
    }
    if (quad) t += 3;
  }
  for (const g of ex.signs) for (const p of probes) {
    const e = p.e, dx = g.p[0] - e.a[0], dz = g.p[2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    if (o > -0.5 && o < OUT && s > -g.w && s < p.face.length + g.w && g.p[1] - g.h / 2 < p.hi + 1) p.face.use.push({ s0: s - g.w / 2 - 0.3, s1: s + g.w / 2 + 0.3, y0: g.p[1] - g.h / 2 - 0.3, y1: g.p[1] + g.h / 2, out: o, kind: 'trim' });
  }
  for (const [x, y, z] of feet) for (const p of probes) {
    const e = p.e, dx = x - e.a[0], dz = z - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    if (o > -0.3 && o < 1.5 && s > -0.2 && s < p.face.length + 0.2 && y < p.hi) p.face.use.push({ s0: s - 0.15, s1: s + 0.15, y0: y, y1: y + 4, out: 0.8, kind: 'solid' });
  }
  return probes.map((p) => p.face);
}
