import { makeRng } from '../../../core/load.ts';
import type { Kit } from '../build.ts';
import { absent } from '../fields.ts';
import { live } from '../popin/keep.ts';
import { at, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { forced, inMass, layout, type Detail, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { zoneMargin } from '../place.ts';
import { obbLocal, obbPoint, type Edge } from '../poly.ts';
import type { RoofPlan } from '../roof.ts';
import { MODE, TRIM, type Win } from '../style.ts';
import { caps, distantEdges, eaves, gravelStop, parapet, trimOf } from './roofwork-edge.ts';
import { roofFacts } from './fvl/true-rooftop/facts.ts';
import * as G from './roofwork-gear.ts';
import { DOWN, FIN, Frame, UP, add3, hash, poly, turnDeck } from './roofwork-kit.ts';
import { Clutter, isGrand, isHome, type RoofLog, type Site } from './roofwork-site.ts';
import { holds, survey, yOn } from './roofwork-slope.ts';

export type { RoofLog } from './roofwork-site.ts';
export const roofLog = (): RoofLog => ({ slopes: [], later: [] });

interface Gen { m: MeshBuf; lod: number; fine: boolean; col: MeshBuf | null; model: Model; ex: { roof?: RoofLog }; kit?: Kit }
type Free = (x: number, z: number, r: number) => boolean;
interface Job extends Site { lite: boolean; units: { f: Frame; sx: number; sz: number }[]; spent: number; gear: boolean; free?: Free; taken?: Clutter }

const jobs = new WeakMap<Gen, Job>();
const afar = new WeakMap<Gen, { d: Detail; q: Mass; R: RoofPlan; body: number }>();
const bodyOf = (m: Model) => [0xb4b2a8, 0xa7a498, 0xb9b6aa, 0x9c9e9a, 0xb0a78f, 0xc0bcb0][m.seed % 6];
const SPECIAL = /chimney|smokestack|spire|steeple|cupola|turret|silo|_tower/;
export const roofwork = { lite: false };

const deckOf = (j: Job): Surf => j.d.style.deck;
const isFlat = (R: RoofPlan) => R.shape === 'flat' || R.skirt === 'all';

function glazingOf(model: Model, d: Detail, shows: (m: Model, w: Wall, r: Run, taken: boolean) => string, zone: (m: Model, w: Wall, r: Run, taken: boolean) => boolean) {
  return (w: Wall, r: Run) => {
    const st = w.style, out: { s0: number; s1: number }[] = [], ids = d.ids.get(st) ?? [0, 0, 0], taken = w.taken.length > 0;
    const add = (win: Win, bay: number, margin: number, id: number, force: number) => {
      if (!id || win.mode === MODE.none) return;
      const [n, bw, a] = layout(r.s0, r.s1, bay, margin, win, force);
      if (n < 1) return;
      if ((win.mode === MODE.ribbon || win.mode === MODE.curtain || win.mode === MODE.store || win.mode === MODE.parking) && win.lift !== -2) { out.push({ s0: a - 0.1, s1: a + n * bw + 0.1 }); return; }
      const hw = Math.min(bw / 2, win.w / 2 + (win.trimBits & TRIM.shutters ? 0.55 : 0.15));
      if (bw - 2 * hw < 0.25) { out.push({ s0: a, s1: a + n * bw }); return; }
      for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * bw; out.push({ s0: c - hw, s1: c + hw }); }
    };
    const how = shows(model, w, r, taken);
    if (st.floors > 0 && how !== 'blank') add(st.win, how === 'sparse' ? st.bay * 2.2 : st.bay, st.margin, ids[0], forced(w, r));
    if (st.ground && zone(model, w, r, taken)) add(st.ground.win, st.ground.bay, zoneMargin(st, st.ground), ids[1], forced(w, r, st.ground));
    if (st.top && how !== 'blank') add(st.top.win, st.top.bay, zoneMargin(st, st.top), ids[2], forced(w, r, st.top));
    return out;
  };
}

const safe = (f: () => void, m: MeshBuf) => {
  const v = m.nv, i = m.ni;
  try { f(); } catch (err) { m.nv = v; m.ni = i; console.warn('roofwork:', err); }
};

export const owns = (c: Gen) => { const j = jobs.get(c); return !!j && !SPECIAL.test(j.q.kind); };

export function begin(c: Gen, q: Mass, d: Detail, mi: number, R: RoofPlan, shows: Parameters<typeof glazingOf>[2], zone: Parameters<typeof glazingOf>[3]) {
  afar.delete(c);
  if (c.lod === 1 && c.fine && !c.col && d.style.arch !== 'greenhouse' && !SPECIAL.test(q.kind)) afar.set(c, { d, q, R, body: bodyOf(c.model) });
  if (c.lod !== 0 || !c.fine || c.col || d.style.arch === 'greenhouse' || (SPECIAL.test(q.kind) && !/chimney|smokestack/.test(q.kind))) return;
  jobs.set(c, { m: c.m, model: c.model, q, d, mi, R, doors: c.model.doors!.filter((o) => o.mass === mi), i0: c.m.ni, i1: c.m.ni, log: c.ex.roof, rng: makeRng(71, `${c.model.id}/${mi}`), glazing: glazingOf(c.model, d, shows, zone), lite: roofwork.lite, units: [], spent: 0, gear: false });
}

export const keepsEdges = (c: Gen) => c.lod === 1 && !roofwork.lite && afar.has(c) && live(c);

export function drawParapet(c: Gen, ri: number) {
  const out = afar.get(c);
  if (out && keepsEdges(c)) { safe(() => parapet({ m: c.m, model: c.model, q: out.q, d: out.d }, ri, true, true), c.m); return true; }
  const j = jobs.get(c);
  if (!j || SPECIAL.test(j.q.kind)) return false;
  safe(() => parapet(j, ri, j.lite), j.m);
  return true;
}

export function drawRoof(c: Gen, R: RoofPlan): RoofPlan {
  const out = afar.get(c);
  if (out && keepsEdges(c) && out.R.shape === 'flat' && out.d.style.parapet <= 0 && !out.R.skirt) safe(() => out.q.poly.forEach((_, i) => gravelStop({ m: c.m, model: c.model, q: out.q, d: out.d }, i, true)), c.m);
  const j = jobs.get(c);
  if (!j) return R;
  if (R.shape === 'flat' && j.d.style.parapet <= 0 && !R.skirt && !SPECIAL.test(j.q.kind)) safe(() => j.q.poly.forEach((_, i) => gravelStop(j, i)), j.m);
  return SPECIAL.test(j.q.kind) ? R : { ...R, eaves: [], ridges: [] };
}

const decked = (s: number) => s === SURF.membrane || s === SURF.gravel || s === SURF.concrete || s === SURF.concrete_precast || s === SURF.concrete_board || s === SURF.seam || s === SURF.metal_corrugated;
const slopeTag = (s: number) => (pitched(s) || s === SURF.metal_corrugated ? FIN.slope : 0);
export const pitched = (s: number) => s === SURF.shingle || s === SURF.slate || s === SURF.tile || s === SURF.seam || s === SURF.shingle_wood || s === SURF.copper;

function weather(m: MeshBuf, v0: number, d: Detail, R: RoofPlan) {
  const roof = d.style.roof.s, tag = slopeTag(roof);
  for (let v = v0; v < m.nv; v++) {
    if (m.f[v * 10 + 9] !== 0) continue;
    const ny = m.f[v * 10 + 4], s = m.c[v * 4 + 3];
    if (ny > 0.9987) { if (decked(s)) m.f[v * 10 + 9] = FIN.deck; } else if (ny > 0.15 && s === roof) m.f[v * 10 + 9] = tag;
  }
  turnDeck(m, v0, R.box.ux, R.box.uz);
}

export function far(c: Gen, q: Mass, d: Detail, v0: number) {
  afar.delete(c);
  if (!c.fine || c.col || d.style.arch === 'greenhouse' || SPECIAL.test(q.kind)) return;
  weather(c.m, v0, d, d.roof);
  if (q.area > 400 && !roofwork.lite) afar.set(c, { d, q, R: d.roof, body: bodyOf(c.model) });
}
export const farCount = (c: Gen, count: number) => (afar.has(c) ? Math.min(2, count) : 0);
export const keepsFar = (c: Gen, kind: string, i: number) => kind === 'hvac' && i < 6 && afar.has(c);

export function roofDrawn(c: Gen, v0: number) {
  const out = afar.get(c);
  if (out) { weather(c.m, v0, out.d, out.R); return; }
  const j = jobs.get(c);
  if (!j || SPECIAL.test(j.q.kind)) return;
  const m = j.m, R = j.R, st = j.d.style;
  weather(m, v0, j.d, R);
  m.paint(st.roof, slopeTag(st.roof.s));
  for (const { q } of R.eaves) m.faceTo(q, 0, 1, 0);
  if (pitched(st.roof.s) && R.faces.length && R.shape !== 'round' && R.variant !== 'conical') j.log?.slopes.push({ R, surf: st.roof });
}

export const bare = (c: Gen, q: Mass, R: RoofPlan) => { const top = c.ex.roof?.ceiling; return top !== undefined && Math.min(q.y1, R.eave) > top + 4; };

export function beforeItems(c: Gen) { const j = jobs.get(c); if (j) j.i1 = j.m.ni; }
export function roomOn(c: Gen, free: Free) { const j = jobs.get(c); if (j && isFlat(j.R)) { j.free = free; j.taken = occupancy(j); } }

export function end(c: Gen) {
  const out = afar.get(c);
  if (out) { afar.delete(c); if (!roofwork.lite) safe(() => distantEdges(c.m, out.q, out.d, out.R), c.m); return; }
  const j = jobs.get(c);
  if (!j) return;
  jobs.delete(c);
  const high = bare(c, j.q, j.R);
  const st = j.d.style;
  safe(() => {
    if (/chimney|smokestack/.test(j.q.kind)) { stackTop(j); return; }
    if (!high) caps(j, j.R, j.lite);
    eaves(j, j.R, j.lite);
    if (high || st.feat.has('no_clutter') || st.arch === 'shed' || st.arch === 'parking' || st.arch === 'arena' || j.q.kind === 'penthouse') return;
    if (isFlat(j.R)) {
      if ((j.gear || j.units.length) && !absent(j.model.b, 'hvac') && j.q.area >= 80) deckClutter(j);
    } else if ((j.R.shape === 'gabled' || j.R.shape === 'hipped') && (isHome(st.arch) || st.arch === 'dorm') && j.q.area > 50) slopeVents(j);
  }, j.m);
}

function stackTop(j: Job) {
  const o = j.R.box, { q, m } = j;
  if (j.R.shape !== 'flat' || o.hw > 3) return;
  const f = new Frame(m, o.cx, q.y1 + 0.02, o.cz, o.ux, o.uz);
  const n = Math.max(1, Math.min(4, Math.floor((o.hl * 2) / 0.8))), r = Math.min(0.22, o.hw * 0.5, o.hl / n - 0.08);
  if (r < 0.08) return;
  for (let i = 0; i < n; i++) {
    const a = -o.hl + ((i + 0.5) * 2 * o.hl) / n;
    f.paint(0x8e5440).lathe(a, 0, [[r, 0], [r * 0.9, 0.4], [r * 1.05, 0.45], [r * 1.05, 0.55]], 10, 0.7);
    f.paint(0x1d1e1f, FIN.hollow).lathe(a, 0, [[r * 1.05, 0.55], [r * 0.8, 0.55], [r * 0.8, 0.3]], 10);
  }
}

function place(c: Gen, x: number, y: number, z: number, ux: number, uz: number, r: number, draw: (f: Frame) => void, later = true) {
  const j = jobs.get(c);
  if (!j) return false;
  const f = new Frame(j.m, x, y, z, ux, uz), i0 = j.m.ni, v0 = j.m.nv, o = j.R.box;
  f.lite = j.lite || j.spent > 1200;
  safe(() => draw(f), j.m);
  j.spent += (j.m.ni - i0) / 3;
  turnDeck(j.m, v0, o.ux, o.uz);
  if (later && j.log) j.log.later.push({ x, y, z, r, draw: (m) => { const v = m.nv; draw(new Frame(m, x, y, z, ux, uz, true)); turnDeck(m, v, o.ux, o.uz); } });
  return true;
}

export function unit(c: Gen, x: number, y: number, z: number, sx: number, h: number, sz: number, ux: number, uz: number, duct: boolean) {
  const j = jobs.get(c), out = afar.get(c);
  if (out && isFlat(out.R)) { G.rtuFar(new Frame(c.m, x, y, z, ux, uz), sx, h, sz, hash(x, z), out.body, c.lod > 1 ? out.q.y1 + (out.R.shape === 'flat' && !out.R.skirt ? out.d.style.parapet : 0) - y + 0.6 : 0); return true; }
  if (!j) return false;
  const seed = hash(x, z), flat = isFlat(j.R), deck = deckOf(j), g = new Frame(j.m, x, y, z, ux, uz), body = bodyOf(j.model);
  let reach = flat && (duct || (hash(z, x, 3) < 0.45 && sx > 2.2)) ? 1.8 + hash(x, y) * 1.8 : 0;
  for (let t = 0.6; reach && t <= reach + 0.1; t += 0.5) {
    const p = g.P(G.rtuEnd(seed) * (sx / 2 + t), 0, 0);
    if (!j.free?.(p[0], p[2], 1.2) || j.taken?.covers(p[0], p[2], 0.5) || j.units.some((u) => Math.hypot(u.f.x - p[0], u.f.z - p[2]) < u.sx / 2 + 1) || Math.abs(j.d.roof.heightAt(p[0], p[2]) - y) > 0.05) reach = 0;
  }
  if (flat) j.units.push({ f: g, sx, sz });
  return place(c, x, y, z, ux, uz, sx / 2, (f) => G.rtu(f, sx, h, sz, deck, reach, seed, body));
}

export function chimney(c: Gen, x: number, z: number, w: number) {
  const j = jobs.get(c);
  if (!j) return false;
  const R = j.d.roof, y = R.heightAt(x, z), t = Math.max(y + 1.2, R.top + 0.6) - 0.1, grand = w >= 1.4 || isGrand(j.d.style.arch);
  return place(c, x, y, z, R.box.ux, R.box.uz, 2, (f) => G.stack(f, R, j.d.style.wall, j.d.style.roof, w, 0.8, t, R.shape === 'flat', grand, hash(x, z)));
}
export const skylight = (c: Gen, x: number, y: number, z: number, k: number, ux: number, uz: number) => place(c, x, y, z, ux, uz, k, (f) => G.skylight(f, k));
export const exhaust = (c: Gen, x: number, y: number, z: number, r: number, h: number) => place(c, x, y, z, 1, 0, 2, (f) => G.exhaust(f, r, h, jobs.get(c) && isFlat(jobs.get(c)!.R) ? 0.2 : 1));
export function vent(c: Gen, x: number, y: number, z: number, h: number) {
  const k = hash(x, z), o = jobs.get(c)?.R.box;
  if (!o) return false;
  return place(c, x, y, z, o.ux, o.uz, 1, k < 0.3 ? (f) => G.mushroom(f, 0.3 + hash(z, x) * 0.15) : k < 0.65 ? (f) => G.flue(f, h) : k < 0.82 ? (f) => G.gooseneck(f, 0.8 + h * 0.3) : (f) => G.stackVent(f, h * 0.6));
}
export function gearing(c: Gen) { const j = jobs.get(c); if (j) j.gear = true; return !!j; }
export function penthouse(c: Gen, x: number, y: number, z: number, ha: number, h: number, hb: number, wall: Surf, louvered: boolean) {
  const o = jobs.get(c)?.R.box;
  if (o) place(c, x, y, z, o.ux, o.uz, ha, (f) => G.penthouse(f, ha, h, hb, 0.25, wall, louvered));
}
export const railing = (c: Gen, x: number, y: number, z: number, ha: number, hb: number, ux: number, uz: number) => place(c, x, y, z, ux, uz, ha, (f) => G.deckRail(f, ha, hb), false);
export const mast = (c: Gen, x: number, y: number, z: number) => place(c, x, y, z, 1, 0, 1, (f) => G.mast(f, 0.8), false);
export function item(c: Gen, x: number, y: number, z: number, ux: number, uz: number, r: number, draw: (f: Frame) => void, later: boolean, feeds?: [number, number]) {
  const j = jobs.get(c);
  if (j && feeds && isFlat(j.R)) j.units.push({ f: new Frame(j.m, x, y, z, ux, uz), sx: feeds[0], sz: feeds[1] });
  return place(c, x, y, z, ux, uz, r, draw, later);
}
export function crowded(c: Gen): ((x: number, z: number, r: number) => boolean) | undefined {
  const j = jobs.get(c);
  if (!j) return undefined;
  const t = occupancy(j);
  return (x, z, r) => t.covers(x, z, r);
}
export function rack(c: Gen, q: P3[], ground: number, slope = false) { const j = jobs.get(c); if (j) G.rack(j.m, q, ground, slope); }

export function dormerRoof(c: Gen, e: Edge, a: number, b: number, y: number, d: number, h: number) {
  const j = jobs.get(c);
  if (!j || j.lite) return;
  const m = j.m, mid = (a + b) / 2, t = 0.1, trim = trimOf(j.d.style.trim), out: P3 = [e.nx, 0, e.nz];
  m.paint(trim, FIN.enamel);
  for (const [s, g] of [[a, -1], [b, 1]]) {
    const side: P3 = [e.tx * g, 0, e.tz * g];
    poly(m, [at(e, s, y - t, 0), at(e, s, y - t, d), at(e, s, y, d), at(e, s, y, 0)], side);
    poly(m, [at(e, s, y - t, 0), at(e, s, y - t, d), at(e, mid, y + h - t, d), at(e, mid, y + h - t, 0)], add3(DOWN, side, 0.5), 0.7);
    const f0 = d + 0.03;
    poly(m, [at(e, s, y - 0.14, f0), at(e, mid, y + h - 0.14, f0), at(e, mid, y + h + 0.03, f0), at(e, s, y + 0.03, f0)], out);
    poly(m, [at(e, s, y + 0.03, f0 - 0.08), at(e, mid, y + h + 0.03, f0 - 0.08), at(e, mid, y + h + 0.03, f0), at(e, s, y + 0.03, f0)], UP);
  }
}

function occupancy(j: Job) {
  const R = j.d.roof;
  return Clutter.over(j.m, j.i0, j.m.ni, j.q, R, j.taken);
}

function deckClutter(j: Job) {
  const { q, d, rng, m } = j, R = d.roof, o = R.box, y = R.skirt === 'all' ? R.flatY : q.y1, deck = deckOf(j);
  const taken = occupancy(j), spots: [number, number, number][] = [];
  const above = j.model.masses.filter((p, i) => p !== q && p.y0 < y + 2 && Math.max(p.y1, j.model.detail![i].roof.top) > y + 0.3);
  const inside = (x: number, z: number, r: number) => {
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      const px = x + dx, pz = z + dz;
      if (!inMass(q, px, pz) || Math.abs(R.heightAt(px, pz) - y) > 0.05 || above.some((p) => inMass(p, px, pz))) return false;
    }
    return true;
  };
  const clear = (x: number, z: number, r: number, pad = 1.2) => inside(x, z, r + pad) && !taken.covers(x, z, r + 0.3) && spots.every(([a, b, c]) => Math.hypot(a - x, b - z) > c + r + 0.4);
  const claim = (x: number, z: number, r: number) => { spots.push([x, z, r]); };
  const spot = (r: number, near?: [number, number], spread = 4): [number, number] | undefined => {
    for (let i = 0; i < 14; i++) {
      const p = near ? o2(near, (rng() - 0.5) * 2 * spread, (rng() - 0.5) * 2 * spread) : obbPoint(o, (rng() * 1.8 - 0.9) * o.hl, (rng() * 1.8 - 0.9) * o.hw);
      if (clear(p[0], p[1], r)) { claim(p[0], p[1], r); return p; }
    }
    return undefined;
  };
  const o2 = (p: [number, number], a: number, b: number): [number, number] => [p[0] + o.ux * a - o.uz * b, p[1] + o.uz * a + o.ux * b];
  const F = (p: [number, number]) => { const f = new Frame(m, p[0], y, p[1], o.ux, o.uz); f.lite = j.lite; return f; };
  const put = (p: [number, number], r: number, draw: (f: Frame) => void) => {
    draw(F(p));
    if (j.log) j.log.later.push({ x: p[0], y, z: p[1], r, draw: (b) => { const v = b.nv; draw(new Frame(b, p[0], y, p[1], o.ux, o.uz, true)); turnDeck(b, v, o.ux, o.uz); } });
  };
  const scale = (per: number, max: number) => Math.max(1, Math.min(j.lite ? Math.ceil(max / 2) : max, Math.round(q.area / per)));

  const first = j.units[0], h = (first && spot(0.8, [first.f.x, first.f.z], 10)) || spot(0.8);
  if (h) {
    put(h, 1, (f) => G.hatch(f, deck));
    let best: { f: Frame; len: number; score: number } | undefined;
    const reach = q.area > 800 ? 18 : 12, pick = rng();
    for (let t = 0; t < 4; t++) {
      const f = F(h).at(0, 0, 0, t).at(0.7, 0, 0);
      let len = 0;
      while (len < reach) { const p = f.P(len + 0.6, 0, 0); if (!inside(p[0], p[2], 1.2) || taken.covers(p[0], p[2], 0.4)) break; len += 0.64; }
      const toward = first ? ((first.f.x - h[0]) * f.ux + (first.f.z - h[1]) * f.uz) / (Math.hypot(first.f.x - h[0], first.f.z - h[1]) || 1) : 0;
      const score = len + toward * 8 + ((t / 4 + pick) % 1);
      if (len > 2.5 && (!best || score > best.score)) best = { f, len, score };
    }
    if (best && !j.lite) { G.walkway(best.f, best.len, deck, pick); for (let t = 0; t < best.len; t += 0.6) { const p = best.f.P(t, 0, 0); claim(p[0], p[2], 0.3); } }
  }
  if (!j.lite) for (const u of j.units.slice(0, 4)) if (u.sx > 2) for (const s of [1, -1]) {
    const f = F([u.f.x, u.f.z]).at(-u.sx / 2, 0, s * (u.sz / 2 + 0.6)), mid = f.P(u.sx / 2, 0, 0);
    if (clear(mid[0], mid[2], 0.45, 0.4) && [0.3, u.sx - 0.3].every((t) => { const p = f.P(t, 0, 0); return inside(p[0], p[2], 0.6) && !taken.covers(p[0], p[2], 0.3); })) { G.walkway(f, u.sx, deck, rng()); claim(mid[0], mid[2], 0.5); break; }
  }
  const nd = scale(350, 6);
  for (let i = 0; i < nd; i++) { const p = obbPoint(o, -o.hl + ((i + 0.5) * 2 * o.hl) / nd, 0); if (clear(p[0], p[1], 0.4)) { const v = m.nv; G.drain(F(p), deck); turnDeck(m, v, o.ux, o.uz); } }

  const gas = /storefront|strip|utility|midcentury|apartment/.test(d.style.arch) && rng() < 0.6;
  const feeders = j.units.slice(0, j.lite ? 1 : 4);
  if (feeders.length) {
    const loc = feeders.map((u) => obbLocal(o, [u.f.x, u.f.z]));
    const mid = loc.reduce((t, l) => t + l[1], 0) / loc.length + 0.37;
    const ok = (path: [number, number][]) => {
      for (let i = 1; i < path.length; i++) {
        const [a0, b0] = path[i - 1], [a1, b1] = path[i], L = Math.hypot(a1 - a0, b1 - b0);
        for (let t = 0; t <= L; t += 0.5) {
          if (i === 1 && t < 0.45) continue;
          const [x, z] = obbPoint(o, a0 + ((a1 - a0) * t) / (L || 1), b0 + ((b1 - b0) * t) / (L || 1));
          if (!inside(x, z, 0.8) || taken.covers(x, z, 0.12) || spots.some(([u, v, c]) => Math.hypot(u - x, v - z) < c + 0.1)) return false;
        }
      }
      return true;
    };
    const base = new Frame(m, o.cx, y, o.cz, o.ux, o.uz);
    let head: [number, number] | undefined;
    feeders.forEach((u, i) => {
      const [a, b] = loc[i], s = mid > b ? 1 : -1, start: [number, number] = [a + u.sx * 0.1, b + s * (u.sz / 2)];
      if (Math.abs(mid - b) < u.sz / 2 + 0.6) return;
      const to = head ?? [start[0] + (a > 0 ? -6 : 6), mid];
      for (const k of head ? [1] : [1, -1, 0.5]) {
        const goal: [number, number] = head ? to : [start[0] + (to[0] - start[0]) * k, mid];
        const path: [number, number][] = [start, [start[0], mid], goal];
        if (!ok(path)) continue;
        G.pipeRun(base, path, gas ? 0x9c8a5a : 0x8e9193, gas ? 0.03 : 0.022, 0.14, !head);
        head = goal;
        break;
      }
    });
  }
  if (q.area > 250 && rng() < 0.6 && !roofFacts(j.model)?.plant) {
    const u = j.units[0], n = 2 + Math.floor(rng() * 4), p = spot(n * 0.75, u ? [u.f.x, u.f.z] : undefined, 9) ?? spot(n * 0.75);
    if (p) for (let i = 0; i < n; i++) { const w = o2(p, (i - (n - 1) / 2) * 1.5, 0); if (inside(w[0], w[1], 1) && !taken.covers(w[0], w[1], 0.6)) put(w, 1, (f) => G.condenser(f.at(0, 0, 0, 1), 0.85, (j.model.seed % 10) / 10 + 0.01)); }
  }
  for (let g = 0; g < scale(500, j.gear ? 2 : 4); g++) {
    const c = spot(0.3);
    if (!c) break;
    G.stackVent(F(c), 0.5);
    for (let i = 0; i < 2; i++) { const p = spot(0.2, c, 2.5); if (p) { const hh = 0.4 + rng() * 0.3; put(p, 0.5, (f) => G.stackVent(f, hh)); } }
    if (!j.gear && g < 2) { const p = spot(0.6); if (p) put(p, 1, (f) => G.mushroom(f, 0.38)); }
  }
}

function slopeVents(j: Job) {
  const { q, d, rng, m, model } = j, R = d.roof, o = R.box, st = d.style, fr = model.front ?? [0, 1];
  const { slopes } = survey(R);
  const taken = occupancy(j), used: [number, number][] = [];
  const even = (x: number, z: number, r: number, want?: (g: (typeof slopes)[0]) => boolean) => {
    const g = slopes.find((s) => holds(s, x, z));
    if (!g || g.n[1] < 0.55 || g.n[1] > 0.97 || (want && !want(g))) return false;
    for (const [dx, dz] of [[r, r], [-r, r], [r, -r], [-r, -r]]) {
      const px = x + dx, pz = z + dz, y = yOn(g, px, pz);
      if (!inMass(q, px, pz) || Math.abs(R.heightAt(px, pz) - y) > 0.05) return false;
      if (model.masses.some((p, i) => p !== q && inMass(p, px, pz) && model.detail![i].roof.heightAt(px, pz) > y - 0.5)) return false;
    }
    return !taken.covers(x, z, r + 0.3) && used.every(([a, b]) => Math.hypot(a - x, b - z) > 1.2);
  };
  const rise = R.top - R.eave;
  const back = (g: (typeof slopes)[0]) => g.n[0] * fr[0] + g.n[2] * fr[1] <= 0.1;
  const find = (r: number, lo: number, hi: number, want?: Parameters<typeof even>[3]) => {
    for (let i = 0; i < 30; i++) {
      const p = obbPoint(o, (rng() * 1.7 - 0.85) * o.hl, (rng() * 1.8 - 0.9) * o.hw), t = (R.heightAt(p[0], p[1]) - R.eave) / (rise || 1);
      if (t > lo && t < hi && even(p[0], p[1], r, want)) { used.push([p[0], p[1]]); return p; }
    }
    return undefined;
  };
  let on: (typeof slopes)[0] | undefined;
  for (let i = 0; i < (q.area > 300 ? 4 : 2); i++) {
    const p = (on && find(0.3, 0.35, 0.8, (g) => g.n[0] * on!.n[0] + g.n[2] * on!.n[2] < 0)) || find(0.3, 0.35, 0.8);
    if (p) { G.pipeVent(m, R, p[0], p[1]); on = slopes.find((g) => holds(g, p[0], p[1])); }
  }
  if (q.area > 90 && rng() < 0.5) { const p = find(0.35, 0.5, 0.8, back) ?? find(0.35, 0.5, 0.8); if (p) G.flueVent(m, R, p[0], p[1]); }
  if (st.roof.s !== SURF.shingle || model.seed % 3 !== 1) return;
  const p = find(0.45, 0.62, 0.85, back) ?? find(0.45, 0.6, 0.85);
  if (!p) return;
  G.boxVent(m, R, p[0], p[1], st.roof.c);
  const g = slopes.find((s) => holds(s, p[0], p[1]))!, n = q.area > 300 ? 4 : 3;
  let made = 1;
  for (const k of [1, -1, 2, -2, 3, -3]) {
    const x = p[0] + g.t[0] * k * 2.8, z = p[1] + g.t[2] * k * 2.8;
    if (made < n && Math.abs(R.heightAt(x, z) - yOn(g, x, z)) < 0.05 && even(x, z, 0.45)) { used.push([x, z]); G.boxVent(m, R, x, z, st.roof.c); made++; }
  }
}
