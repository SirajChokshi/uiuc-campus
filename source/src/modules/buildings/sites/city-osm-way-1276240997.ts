
import { forced, layout } from '../model.ts';
import { FIN, hash } from '../realism/roofwork-kit.ts';
import { MODE, SURF, at, shade, type Edge, type MassSite, type Model, type P3, type Site, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const RUN = 1.0, HALF = 0.4, LO = 0.75, HI = 2.25, CANOPY = 1.85, OUT = 1.3, FALL = 0.48;
const DARK = { s: SURF.plain, c: 0x3a2c28 };
interface Slot { e: Edge; c: number }
interface Hood { e: Edge; a: number; b: number; lo: number }
const slots = new WeakMap<Model, { list: Slot[]; hood?: Hood }>();

const scatter = new WeakMap<Model, { e: Edge; a: number; b: number; y: number; c: number }[]>();

const bays = (w: Wall) => {
  const out: number[] = [];
  for (const r of w.runs) { const [n, bw, a] = layout(r.s0, r.s1, w.style.bay, w.style.margin, w.style.win, forced(w, r)); for (let i = 0; i < n; i++) out.push(a + bw * (i + 0.5)); }
  return out;
};
const along = (e: Edge, p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;

function arrange(_: unknown, model: Model) {
  const d = model.detail?.[0];
  if (!d) return;
  const R = d.roof, T = R.eave, rise = R.top - T, list: Slot[] = [], faces: P3[][] = [];
  const door = model.doors?.find((o) => o.main);
  for (const f of R.faces) {
    const w = f.length === 4 ? d.walls.find((q) => !q.ring && Math.hypot(q.e.a[0] - f[0][0], q.e.a[1] - f[0][2]) < 0.05 && Math.hypot(q.e.b[0] - f[1][0], q.e.b[1] - f[1][2]) < 0.05) : undefined;
    if (!w) { faces.push(f); continue; }
    const e = w.e, s0 = along(e, f[3]), s1 = along(e, f[2]);
    const on = (s: number, h: number): P3 => at(e, s, T + h, (-h / rise) * RUN);
    const left = (h: number) => (s0 * h) / rise, right = (h: number) => e.len + ((s1 - e.len) * h) / rise;
    let cols = bays(w).filter((c) => c - HALF > s0 + 0.4 && c + HALF < s1 - 0.4);
    if (e.len <= 20) cols = cols.filter((_, i) => i % 2 === 0);
    if (door && door.wall === w) cols = cols.filter((c) => Math.abs(c - e.len / 2) > 2);
    if (!cols.length) { faces.push(f); continue; }
    faces.push([f[0], f[1], on(right(LO), LO), on(left(LO), LO)], [on(left(HI), HI), on(right(HI), HI), f[2], f[3]]);
    let a0 = left(LO), a1 = left(HI);
    for (const c of cols) {
      faces.push([on(a0, LO), on(c - HALF, LO), on(c - HALF, HI), on(a1, HI)]);
      a0 = a1 = c + HALF;
      list.push({ e, c });
    }
    faces.push([on(a0, LO), on(right(LO), LO), on(right(HI), HI), on(a1, HI)]);
  }
  const k = FALL;
  let hood: Hood | undefined;
  const eaves = R.eaves.flatMap((v) => {
    const [A, Bq, C, Dq] = v.q, over = A[1] - Dq[1];
    const e = door?.wall.e;
    if (!door || !e || Math.hypot(A[0] - e.a[0], A[2] - e.a[1]) > 0.05 || Math.hypot(Bq[0] - e.b[0], Bq[2] - e.b[1]) > 0.05) return [v];
    const c = e.len / 2, a = c - CANOPY, b = c + CANOPY, lo = T - OUT / k;
    hood = { e, a, b, lo };
    door.span = 2 * CANOPY + 6;
    const P = (s: number, o: number, f = k) => at(e, s, T - o / f, o);
    return [{ ...v, q: [A, P(a, 0), P(a, over, 1), Dq] }, { ...v, q: [P(a, 0), P(b, 0), P(b, OUT), P(a, OUT)] }, { ...v, q: [P(b, 0), Bq, C, P(b, over, 1)] }];
  });
  d.roof = { ...R, faces, eaves };
  slots.set(model, { list, hood });
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, st = k.detail.style, R = k.detail.roof, T = R.eave, rise = R.top - T, H = HI - LO, W = HALF * 2;
  const o = (h: number) => (-h / rise) * RUN;
  const back = o(HI) - 0.06, front = o(LO);
  const id = k.kit.id('towne-mansard', { ...st.win, mode: MODE.punched, floorH: H, w: W, h: H, sill: 0, recess: 0.05, cols: 1, rows: 2, trimBits: 0, frame: 0xeceae4, frameW: 0.07, lit: 0.5 });
  for (const { e, c } of slots.get(k.model)?.list ?? []) {
    const a = c - HALF, b = c + HALF, y0 = T + LO, y1 = T + HI;
    m.paint({ s: SURF.plain, c: 0xeceae4 }, id, W).wall(e, a, b, y0, y1, 0, 0, back);
    m.paint(DARK);
    m.faceTo([at(e, a, y0, front), at(e, a, y0, back), at(e, a, y1, back), at(e, a, y1, o(HI))], e.tx, 0, e.tz);
    m.faceTo([at(e, b, y0, front), at(e, b, y0, back), at(e, b, y1, back), at(e, b, y1, o(HI))], -e.tx, 0, -e.tz);
    m.faceTo([at(e, a, y0, front), at(e, b, y0, front), at(e, b, y0, back), at(e, a, y0, back)], 0, 1, 0);
  }

  for (const w of k.detail.walls) {
    if (w.ring) continue;
    const ws = D.windows(k, w);
    for (const lo of ws) {
      const up = ws.find((q) => Math.abs(q.s - lo.s) < 0.1 && q.y0 > lo.y1);
      if (!up) continue;
      const y0 = lo.y1 + 0.02, y1 = up.y0 - 0.02;
      m.paint({ s: SURF.plain, c: 0xb8945e }).wall(w.e, lo.s0, lo.s1, y0, y1, 0, 0, 0.03);
      if (k.lod === 0) {
        m.paint({ s: SURF.plain, c: 0x94744a });
        for (let i = 1; i < 4; i++) { const s = lo.s0 + ((lo.s1 - lo.s0) * i) / 4; m.wall(w.e, s - 0.012, s + 0.012, y0, y1, 0, 0, 0.04); }
      }
    }
  }

  const face = k.doors.find((q) => q.main)?.wall;
  if (face && k.lod === 0) {
    let flecks = scatter.get(k.model);
    if (!flecks) {
      flecks = [];
      for (const w of k.detail.walls) {
        const e = w.e, front = w === face;
        if (w.ring || (!front && e.len > 20)) continue;
        const L = 0.28, C = 0.095, share = front ? 0.16 : 0.11, seed = Math.round(e.a[0] + e.a[1]);
        const holes = D.windows(k, w).map((q) => [q.s0 - 0.05, q.s1 + 0.05, k.mass.y0 + 0.7, T - 0.45]);
        for (const d of k.doors) if (d.wall === w) holes.push([d.s - d.w / 2 - 0.15, d.s + d.w / 2 + 0.15, d.ground, d.ground + d.rise + d.h + 0.15]);
        const rows = Math.floor((T - 0.6 - k.mass.y0) / C), per = Math.floor(e.len / L);
        for (let j = 3; j < rows; j++) {
          const y = k.mass.y0 + j * C, off = (j % 2) * L / 2;
          for (let i = 0; i < per; i++) {
            const t = hash(i + 1, j, seed);
            if (t > share) continue;
            const n = t < share * 0.2 ? 2 : 1, a = i * L + off, b = a + n * L - 0.015;
            i += n;
            if (b > e.len - 0.02 || holes.some(([p, q, u, v]) => a < q && b > p && y < v && y + C > u)) continue;
            const c = hash(j, i + 7, seed + 3);
            flecks.push({ e, a, b, y, c: c < 0.4 ? 0x4e4442 : c < 0.75 ? 0x62504a : 0x84563f });
          }
        }
      }
      scatter.set(k.model, flecks);
    }
    m.paint(DARK);
    for (const f of flecks) { m.col = f.c; m.wall(f.e, f.a, f.b, f.y, f.y + 0.08, 0, 0, 0.012); }
  }

  const door = k.doors.find((q) => q.main), hood = slots.get(k.model)?.hood;
  if (!door || !hood) return;
  const { e, a, b, lo } = hood;
  if (k.lod === 2) m.paint(st.roof, k.fine ? FIN.slope : 0).faceTo([at(e, a, lo, OUT), at(e, b, lo, OUT), at(e, b, T, 0), at(e, a, T, 0)], e.nx, 0.5, e.nz);
  m.paint({ s: st.roof.s, c: shade(st.roof.c, 0.92) });
  for (const [s, g] of [[a, -1], [b, 1]] as const) m.faceTo([at(e, s, lo - 0.1, 0), at(e, s, lo - 0.1, OUT), at(e, s, lo, OUT), at(e, s, T, 0)], e.tx * g, 0, e.tz * g);
  m.paint({ s: SURF.plain, c: 0xcfc8bc }).faceTo([at(e, a, lo - 0.1, 0), at(e, b, lo - 0.1, 0), at(e, b, lo - 0.1, OUT), at(e, a, lo - 0.1, OUT)], 0, -1, 0);
  if (k.lod === 0) for (const s of [door.s - 1.05, door.s + 1.05]) {
    m.paint({ s: SURF.metal, c: 0x8a7040 }).ebox(e, s - 0.09, s + 0.09, lo - 0.5, lo - 0.44, 0.02, 0.2);
    m.paint({ s: SURF.lamp, c: 0xffc98a }).ebox(e, s - 0.07, s + 0.07, lo - 0.44, lo - 0.2, 0.04, 0.18);
  }
}

export default { id: 'osm:way/1276240997', keepCorrections: true, arrange, draw } satisfies Site;
