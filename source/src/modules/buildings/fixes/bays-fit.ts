
import type { XZ } from '../../../core/data.ts';
import { SURF, type Cut, type MeshBuf, type Surf } from '../mesh.ts';
import { forced, layout, type City, type Detail, type Door, type Mass, type Model, type Wall } from '../model.ts';
import { storeyLines, type Bow, type Fit, type Lights, type Panel } from '../place.ts';
import type { Edge } from '../poly.ts';
import { MODE, ROOM, TRIM, type Style, type Win } from '../style.ts';

export type Clad = readonly [number, number];

export interface Glazing {
  from?: 0 | 1 | 2;
  at: readonly [number, number, number, number, number];
  own?: readonly [number, number, number, number, number?];
  bars?: readonly [number, number];
}

export interface Step {
  box: readonly [number, number, number, number, number];
  clad?: Clad;
  glaze?: Glazing;
  base?: readonly [number, Clad];
  cap?: number; edge?: number;
  back?: number;
  bow?: { rise: number; square?: boolean };
}

export interface BayWall {
  at: readonly [number, number, number];
  grid: readonly [number, number, number];
  steps: readonly Step[];
  coats?: readonly (readonly [number, number, number, number, Clad, 1?])[];
  extras?: readonly (readonly [number, number, number, number, number, number, Clad])[];
  drop?: readonly string[];
}

export interface Fitted {
  drop?: readonly string[];
  walls: readonly BayWall[];
}

interface Box { e: Edge; s0: number; s1: number; y0: number; y1: number; o0: number; o1: number; surf: Surf; solid?: boolean; small?: boolean }
export interface Laid { bays: number; insets: number; boxes: Box[][] }

const laid = new WeakMap<object, Laid>();
export const laidOn = (m: Model): Laid | undefined => (m.doors ? laid.get(m.doors) : undefined);

const HARMLESS = /^(name|otherNames|address|otherAddresses|units|yearBuilt|notes|interiorId)\b/;
export const authored = (b: Model['b']) => !!b.provenance?.overridden?.some((k) => !HARMLESS.test(k));

const surfOf = ([c, s]: Clad): Surf => ({ c, s });
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const meets = (r: Cut, s0: number, s1: number, y0: number, y1: number) => r.s0 < s1 - 0.01 && r.s1 > s0 + 0.01 && r.y0 < y1 - 0.01 && r.y1 > y0 + 0.01;

export function gridOf(w: Wall): [number, number, number] {
  const st = w.style, r = w.runs.find((k) => k.s1 - k.s0 > 1);
  const bw = r && st.floors > 0 ? layout(r.s0, r.s1, st.bay, st.margin, st.win, forced(w, r))[1] : 0;
  return [bw, st.win.mode ? st.win.w : 0, st.floorH];
}

export function clearOf(o: Door): Cut {
  const head = o.ground + o.rise + o.h;
  let side = 0.35, up = 0.2;
  switch (o.kind) {
    case 'flush': case 'store': case 'garage': break;
    case 'recess': side = 0.4; up = 0.4; break;
    case 'canopy': side = o.w > 2.5 ? 1.6 : 0.7; up = o.w > 2.5 ? 1.05 : 0.7; break;
    case 'stoop': side = 0.7; up = 1.1; break;
    case 'awning': case 'vestibule': side = 0.7; up = 1; break;
    case 'arch': case 'surround': side = 1.2; up = 2.2; break;
    case 'porch': case 'portico': side = Math.max(0, o.span - o.w) / 2 + 0.6; up = 2.6; break;
    default: { const never: never = o.kind; void never; }
  }
  let s0 = o.s - o.w / 2 - side, s1 = o.s + o.w / 2 + (o.kind === 'flush' ? 0.7 : side), y1 = head + up;
  if (o.cols?.at.length) { s0 = Math.min(s0, o.cols.at[0] - 0.5); s1 = Math.max(s1, o.cols.at[o.cols.at.length - 1] + 0.5); y1 = Math.max(y1, o.cols.y0 + o.cols.h + 0.6); }
  const k = o.shade;
  if (k) { s0 = Math.min(o.s - o.w / 2 - 0.3, k.s0 - 0.08); s1 = Math.max(o.s + o.w / 2 + 0.3, k.s1 + 0.08); y1 = Math.max(head + 0.15, k.y + k.fascia + (k.kind === 'awning' ? Math.min(0.9, k.depth * 0.42) : 0) + 0.08); }
  if (o.ramp) { s0 -= 2; s1 += 2; }
  return { s0, s1, y0: -1e4, y1 };
}

class Registry {
  private readonly city: City; private readonly m: Model; private ids = new Map<string, [Win, number]>();
  constructor(city: City, m: Model) { this.city = city; this.m = m; }
  add(w: Win): [Win, number] {
    const k = JSON.stringify(w);
    let got = this.ids.get(k);
    if (!got) this.ids.set(k, (got = [w, this.city.addStyle(w)]));
    return got;
  }
  own(like: Win, g: Glazing, fh: number, bw: number): [Win, number] {
    const [w, h, sill, lights] = g.own!, n = Math.max(1, Math.abs(lights)), joined = lights < -1;
    const usable = like.mode === MODE.punched || like.mode === MODE.arched || like.mode === MODE.pointed;
    const per = Math.min(w, bw - 0.1) / n;
    const [cols, rows] = g.bars ?? [n > 1 ? 1 : Math.max(1, Math.round(per / 1.2)), usable ? like.rows : 2];
    const win: Win = {
      mode: usable ? like.mode : MODE.punched, floorH: fh, w: Math.min(w, bw - 0.1), h: Math.min(h, fh - sill - 0.05), sill,
      recess: Math.min(0.25, like.recess || 0.14), cols: joined ? cols * n : cols, rows, trim: like.trim,
      trimBits: usable ? like.trimBits & (TRIM.sill | TRIM.lintel | TRIM.surround | TRIM.transom | TRIM.rail | TRIM.keystone) : 0,
      frame: like.frame || 0x3a3a3a, frameW: like.frameW || 0.06, seed: this.m.seed % 997, lit: like.lit || 0.5, room: like.room ?? ROOM.home,
      band: 0, glass: like.glass || 0x44525c, group: joined ? 1 : n, shutter: like.shutter ?? 0, accent: like.accent ?? 0x444444,
      lift: 0, fit: 0, uneven: 0, barred: true, base: like.base,
    };
    return this.add(win);
  }
}

const zoneOf = (st: Style, z = 0): { win: Win; pattern: string } => (z === 1 && st.ground) || (z === 2 && st.top) || st;

export function layBays(city: City, m: Model, F: Fitted) {
  if (!m.detail || !m.doors) return;
  const reg = new Registry(city, m), out: Laid = { bays: 0, insets: 0, boxes: m.masses.map(() => []) };
  let index = 0;
  const after: (() => void)[] = [];
  for (const W of F.walls) {
    let hit: [number, Wall] | undefined;
    m.detail.forEach((d, i) => { for (const w of d.walls) if (!hit && !w.arc && Math.abs(w.e.a[0] - W.at[0]) < 0.15 && Math.abs(w.e.a[1] - W.at[1]) < 0.15 && Math.abs(w.e.len - W.at[2]) < 0.15) hit = [i, w]; });
    if (!hit) continue;
    const [mi, w] = hit, q = m.masses[mi], d = m.detail[mi];
    if (gridOf(w).some((v, i) => Math.abs(v - W.grid[i]) > 0.06)) continue;
    if (w.fit?.panels.some((p) => Math.abs(p.depth) > 0.01) || w.fit?.bows.length) continue;
    if (W.drop) withhold(d, w, W.drop);
    layWall(m, q, d, w, W, reg, out, out.boxes[mi], after, () => ++index);
  }
  if (out.bays + out.insets) { for (const f of after) f(); laid.set(m.doors, out); }
}

function withhold(d: Detail, w: Wall, drop: readonly string[]) {
  if (!drop.some((k) => w.style.feat.has(k))) return;
  const st: Style = { ...w.style, feat: new Set(w.style.feat) };
  for (const k of drop) st.feat.delete(k);
  d.ids.set(st, d.ids.get(w.style)!);
  w.style = st;
}

function obstacles(m: Model, q: Mass, w: Wall): Cut[] {
  const fit = fitOf(w), st = w.style, lines = storeyLines(q, st), out: Cut[] = [];
  for (const o of m.doors!) if (o.wall === w) out.push(clearOf(o));
  for (const [a, b] of w.taken) out.push({ s0: a, s1: b, y0: -1e4, y1: Math.max(lines[0][1], q.y0 + (st.ground?.h ?? 0)) - 0.02 });
  for (const p of fit.portals) out.push({ s0: p.s0 - 0.2, s1: p.s1 + 0.2, y0: -1e4, y1: p.top + 0.3 });
  return out;
}

function layWall(m: Model, q: Mass, d: Detail, w: Wall, W: BayWall, reg: Registry, out: Laid, boxes: Box[], after: (() => void)[], next: () => number) {
  const fit = fitOf(w), e = w.e, st = w.style, o0 = q.y0;
  const top = q.y1 + (d.roof.shape === 'flat' ? d.style.parapet : 0);
  const under = obstacles(m, q, w);
  const taken = fit.cuts.filter((c) => !c.coat);
  const add: Box[] = [], cuts: Cut[] = [];
  const cut = (c: Cut) => { cuts.push(c); };
  const coats: Cut[] = (W.coats ?? []).map(([s0, s1, h0, h1, c, blank]) => ({ s0, s1: Math.min(s1, e.len), y0: h0 <= 0.01 && q.grounded ? -1e4 : o0 + h0, y1: o0 + h1, coat: surfOf(c), blank: !!blank }));

  let made = 0;
  for (const S of W.steps) {
    const [a, b, h0, h1, dep] = S.box, s0 = Math.max(0, a), s1 = e.len - b < 0.02 ? e.len : b, y1 = o0 + h1;
    let y0 = o0 + h0;
    const around = dep !== 0;
    if (around) for (const k of under) if (meets(k, s0, s1, y0, y1)) y0 = Math.max(y0, k.y1);
    else if (under.some((k) => meets(k, s0, s1, y0, y1))) continue;
    if (y1 - y0 < 1.2 || taken.some((k) => meets(k, s0, s1, y0, y1)) || cuts.some((k) => !k.coat && meets(k, s0, s1, y0, y1))) continue;
    if (w.runs.some((r) => r.s0 < s1 - 0.05 && r.s1 > s0 + 0.05 && (r.hide > y0 + 0.05 || (dep > 0 && r.clear < dep + 0.3)))) continue;
    if (around && fit.balconies.some((k) => k.s0 < s1 - 0.05 && k.s1 > s0 + 0.05 && k.y - 0.1 < y1 && k.y + Math.min(k.h, 2.3) > y0)) continue;
    if (around && fit.shades.some((k) => k.s0 < s1 && k.s1 > s0 && k.y - 0.1 < y1 && k.y + k.fascia > y0)) continue;
    if (dep > 0 && (m.columns ?? []).some((k) => k.wall === w && !k.door && k.out > 0.3 && k.at.some((t) => t > s0 - k.r && t < s1 + k.r) && k.y0 + k.h > y0)) continue;
    const wall = S.clad ? surfOf(S.clad) : st.wall, grounded = q.grounded && y0 <= q.y0 + 0.01;
    const zone = S.glaze ? zoneOf(st, S.glaze.from) : st, g = S.glaze;

    if (S.bow) {
      const B = bowOf(S, s0, s1, y0, y1, wall, grounded, zone.win, reg, o0);
      fit.bows.push(B);
      cut({ s0, s1, y0: grounded ? -1e4 : y0, y1: Math.min(y1, q.y1), coat: wall, blank: true });
    } else {
      const index = next();
      const P: Panel = { src: { depth: dep }, index, s0, s1, y0, y1, wall, depth: dep, id: 0, n: 0, bw: 0, a: s0, base: y0, rows: 0, pattern: 'none', blank: true };
      if (g && (g.own || zone.win.mode !== MODE.none)) glaze(P, g, zone.win, zone.pattern, d.ids.get(st)![g.from ?? 0], reg, o0);
      if (!around && (!P.win || P.holes)) continue;
      if (S.base && o0 + S.base[0] > y0 + 0.01) P.holes = [{ s0, s1, y0: -1e4, y1: Math.min(o0 + S.base[0], y1), coat: surfOf(S.base[1]), blank: false }, ...(P.holes ?? [])];
      fit.panels.push(P);
      cut({ s0, s1, y0: dep < 0 && grounded ? -1e4 : y0, y1: Math.min(y1, top) });
      if (dep > 0) {
        const capS = S.cap !== undefined ? { c: S.cap, s: wall.s === SURF.stone ? SURF.dressed : SURF.plain } : undefined;
        const back = y1 > top + 0.02 ? S.back ?? 0.4 : 0;
        if (back) boxes.push({ e, s0, s1, y0: q.y1 - 0.05, y1, o0: -back, o1: 0, surf: wall });
        if (back) fit.crossings.push([s0, s1]);
        if (capS) add.push({ e, s0: s0 < 0.01 ? 0 : s0 - 0.04, s1: s1 > e.len - 0.01 ? e.len : s1 + 0.04, y0: y1 - 0.1, y1: y1 + 0.04, o0: -back, o1: dep + 0.04, surf: capS });
        if (S.edge !== undefined) for (const [p, r] of [[s0 - 0.02, s0 + 0.14], [s1 - 0.14, s1 + 0.02]]) add.push({ e, s0: p, s1: r, y0: grounded ? y0 - 0.5 : y0, y1: y1 - 0.08, o0: dep - 0.14, o1: dep + 0.02, surf: { c: S.edge, s: SURF.plain }, small: true });
      }
    }
    if (around) { made++; if (dep > 0) out.bays++; else out.insets++; }
  }
  const lay = () => { fit.cuts.push(...coats, ...cuts); };
  if (!W.steps.length) { after.push(lay); return; }
  if (made) {
    lay();
    boxes.push(...add);
    for (const [s0, s1, h0, h1, p, r, c] of W.extras ?? []) {
      const y0 = o0 + h0, y1 = o0 + h1;
      if (m.doors!.some((o) => o.wall === w && meets({ s0: o.s - o.w / 2 - 0.2, s1: o.s + o.w / 2 + 0.2, y0: -1e4, y1: o.ground + o.rise + o.h }, s0, s1, y0, y1))) continue;
      boxes.push({ e, s0, s1, y0, y1, o0: p, o1: r, surf: surfOf(c), solid: h0 < 2 && r > 0.1 });
    }
  }
}

function glaze(P: Panel, g: Glazing, like: Win, pattern: string, id: number, reg: Registry, o0: number) {
  const fh = g.own?.[4] ?? like.floorH, [a, bw, n] = g.at;
  let base = o0 + g.at[3], rows = g.at[4];
  let win = like;
  if (g.own) { [win, id] = reg.own(like, g, fh, bw); const k = Math.abs(g.own[3]); pattern = k > 2 ? 'grouped' : k === 2 ? 'paired' : 'punched'; }
  if (!id) return;
  while (rows > 0 && base + win.sill < P.y0 - 0.01) { base += fh; rows--; }
  while (rows > 0 && base + (rows - 1) * fh + win.sill + win.h > P.y1 + 0.01) rows--;
  if (!rows) return;
  const trim: Cut[] = [], end = a + n * bw, l = Math.min(a, P.s0), r = Math.max(end, P.s1);
  if (a < P.s0 - 0.005) trim.push({ s0: a, s1: P.s0, y0: -1e4, y1: 1e4 });
  if (end > P.s1 + 0.005) trim.push({ s0: P.s1, s1: end, y0: -1e4, y1: 1e4 });
  if (base < P.y0 - 0.005) trim.push({ s0: l, s1: r, y0: base, y1: P.y0 });
  Object.assign(P, { win, id, n, bw, a, base, rows, pattern, blank: false });
  if (trim.length) P.holes = trim;
}

function bowOf(S: Step, s0: number, s1: number, y0: number, y1: number, surf: Surf, grounded: boolean, like: Win, reg: Registry, o0: number): Bow {
  const depth = S.box[4], k = Math.min(depth, (s1 - s0) * 0.25), g = S.glaze;
  const outline: XZ[] = S.bow!.square ? [[s0, 0], [s0, depth], [s1, depth], [s1, 0]] : [[s0, 0], [s0 + k, depth], [s1 - k, depth], [s1, 0]];
  const fh = g?.own?.[4] ?? like.floorH;
  let base = g ? o0 + g.at[3] : y0, rows = g?.at[4] ?? 1;
  const sill = g?.own?.[2] ?? like.sill;
  while (rows > 0 && base + sill < y0) { base += fh; rows--; }
  const faces = outline.slice(1).map((p, i): Lights | undefined => {
    const L = Math.hypot(p[0] - outline[i][0], p[1] - outline[i][1]);
    if (!g?.own || !rows || L < 0.7) return undefined;
    const front = i === 1, spec: Glazing = front ? g : { ...g, own: [L - 0.3, g.own[1], sill, 1, fh], bars: [g.bars && g.bars[0] > 1 ? g.bars[0] : Math.max(1, Math.round((L - 0.3) / 1.1)), g.bars?.[1] ?? 2] };
    const n = front ? g.at[2] : 1, bw = front ? g.at[1] : L;
    const [win, id] = reg.own(like, spec, fh, bw);
    return { id, win, pat: 'punched', a: (L - n * bw) / 2, n, bw, y: base };
  });
  return { kind: S.bow!.square ? 'box' : 'canted', s0, s1, y0, y1, depth, lift: S.bow!.rise, outline, surf, faces, rows: Math.max(1, rows), grounded };
}

export function drawBays(L: Laid, i: number, b: MeshBuf, lod: number, col: boolean) {
  for (const k of L.boxes[i] ?? []) {
    if (col ? !k.solid : k.small && lod > 0) continue;
    if (lod > 1 && k.y1 - k.y0 < 0.3) continue;
    b.paint(k.surf).ebox(k.e, k.s0, k.s1, k.y0, k.y1, k.o0, k.o1, lod > 0 ? 1 : 0);
  }
}
