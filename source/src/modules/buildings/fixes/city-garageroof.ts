
import type { XZ } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { absent } from '../fields.ts';
import { SURF, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { inMass, type Detail, type Mass, type Model } from '../model.ts';
import { distToRing, edgesOf, obb, obbAlong, obbLocal, obbPoint, type OBB } from '../poly.ts';
import { FIN, turnDeck } from '../realism/roofwork-kit.ts';
import { owned } from '../sites/_owned.ts';
import { isGeneric } from '../style.ts';

interface Gen { m: MeshBuf; lod: number; fine: boolean; model: Model }

interface Seen {
    along?: XZ;
    ends?: XZ[];
    turn?: XZ;
    outer?: boolean;
  paint?: number;
}
const N: XZ = [0, -1], S: XZ = [0, 1], E: XZ = [1, 0], W: XZ = [-1, 0];
const SEEN: Record<string, Seen> = {
  'osm:way/137480117': { along: S, ends: [N, S], outer: true },
  'osm:way/142439015': { ends: [W, E] },
  'osm:way/524440299': { turn: W },
  'osm:way/713544481': { ends: [S] },
  'osm:way/643246831': { paint: 0xf2c23c },
  'osm:way/643246832': { ends: [W, E], paint: 0xf2c23c },
};

const PITCH = 2.7, DEPTH = 5.4, AISLE = 7.2, EDGE = 0.6;
export const STRIPE = 0xfbfaf4;
const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const POLE = surf(0x5c5f61, SURF.metal), LAMP = surf(0xffe6c4, SURF.lamp), DOOR = surf(0x3a3d40, SURF.metal), CAP = surf(0x5e5f62, SURF.membrane);

export interface Rect { a0: number; a1: number; b0: number; b1: number }
export interface DeckPlan {
    o: OBB;
    lines: [number, number, number, number][];
    walls: Rect[];
  poles: XZ[];
    heads: Rect[];
    aisles: number[];
  stalls: number;
  paint: number;
}

const plans = new WeakMap<Detail, DeckPlan | null>();
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const HEAD = /^(penthouse|stairs?|stair_?tower|stairwell|elevator|lift)$/i;
const MINOR = /tower|penthouse|porch|chimney|smokestack|spire|steeple|cupola|turret|silo/;

const dressesGarage = (model: Model, d: Detail) => d.style.arch === 'parking' && !model.site && !model.b.landmark && !owned(model.id);

function open(q: Mass, d: Detail) {
  const R = d.roof;
  if (q.area < 250 || MINOR.test(q.kind) || R.skirt || R.variant) return false;
  if (R.shape === 'flat') return true;
  if (R.shape !== 'skillion' || !R.faces.length) return false;
  const o = obb(q.poly[0]), y = (a: number, b: number) => R.heightAt(...obbPoint(o, a, b));
  return Math.hypot(y(4, 0) - y(-4, 0), y(0, 4) - y(0, -4)) / 8 < 0.15;
}

function plan(model: Model, q: Mass, d: Detail): DeckPlan | null {
  const R = d.roof, seen = SEEN[model.id] ?? {}, base = obb(q.poly[0]);
  const others = model.masses.map((p, i) => ({ p, d: model.detail![i] })).filter((x) => x.p !== q);
  const beside = others.filter((x) => x.d.style.arch === 'parking' && open(x.p, x.d) && Math.abs(x.p.y1 - q.y1) < 4).map((x) => x.p);
  let [ux, uz] = [base.ux, base.uz];
  const dot = (v: XZ) => v[0] * ux + v[1] * uz;
  if (seen.along) { if (Math.abs(dot(seen.along)) < 0.7) [ux, uz] = [-uz, ux]; }
  else if (R.shape !== 'flat') {
    const y = (a: number, b: number) => R.heightAt(...obbPoint(base, a, b));
    if (Math.abs(y(0, 4) - y(0, -4)) > Math.abs(y(4, 0) - y(-4, 0))) [ux, uz] = [-uz, ux];
  }
  if (ux < -0.01 || (Math.abs(ux) <= 0.01 && uz < 0)) [ux, uz] = [-ux, -uz];
  const o = obbAlong(q.poly[0], ux, uz), P = (a: number, b: number) => obbPoint(o, a, b);
  const above = others.filter((x) => !beside.includes(x.p) && Math.max(x.p.y1, x.d.roof.top) > q.y1 + 0.3 && x.p.y0 < R.top + 2).map((x) => x.p);
  const towers = others.filter((x) => x.p.area < 250 && x.p.y1 > q.y1 + 0.3).map((x) => x.p);
  const heads: Rect[] = [];
  const clear = (a: number, b: number, r: number) => {
    const [x, z] = P(a, b);
    return inMass(q, x, z) && q.poly.every((ring) => distToRing(ring, x, z) >= r)
      && !above.some((p) => x > p.box.minX - r && x < p.box.maxX + r && z > p.box.minZ - r && z < p.box.maxZ + r && (inPolygon(p.poly, x, z) || distToRing(p.poly[0], x, z) < r))
      && !heads.some((h) => a > h.a0 - 0.6 && a < h.a1 + 0.6 && b > h.b0 - 0.6 && b < h.b1 + 0.6);
  };
  const fits = (r: Rect, m: number) => clear(r.a0, r.b0, m) && clear(r.a1, r.b0, m) && clear(r.a0, r.b1, m) && clear(r.a1, r.b1, m) && clear((r.a0 + r.a1) / 2, (r.b0 + r.b1) / 2, m);

  const cover = (t: number, across: boolean) => {
    let n = 0;
    for (let i = 0; i < 20; i++) { const f = (i + 0.5) / 10 - 1; if (inMass(q, ...(across ? P(f * o.hl, t) : P(t, f * o.hw)))) n++; }
    return n;
  };
  const trim = (h: number, across: boolean) => {
    let lo = -h, hi = h;
    while (lo < -h / 3 && cover(lo + 0.2, across) < 12) lo += 0.25;
    while (hi > h / 3 && cover(hi - 0.2, across) < 12) hi -= 0.25;
    return [lo + EDGE, hi - EDGE];
  };
  const [b0, b1] = trim(o.hw, true), [a0, a1] = trim(o.hl, false), wide = b1 - b0, long = a1 - a0;
  if (wide < 11 || long < 12) return null;

  const listed = (d.elements ?? []).filter((e) => HEAD.test(e.kind));
  const isFixed = (e: { at?: XZ }) => Array.isArray(e.at) && inMass(q, e.at[0], e.at[1]);
  const fixed = listed.filter(isFixed).map((e) => obbLocal(o, e.at!));
  let loose = listed.filter((e) => !isFixed(e)).reduce((n, e) => n + (Number.isFinite(e.count) ? clamp(Math.round(e.count!), 0, 4) : 1), 0);
  if (!d.elements && !d.style.feat.has('no_clutter')) loose = d.style.feat.has('penthouse') ? 1 : isGeneric(model.b) && !towers.length && !absent(model.b, 'towers') && q.area > 900 ? 2 : 0;
  const head = (a: number, b: number): Rect => ({ a0: a - 3, a1: a + 3, b0: b - 2.4, b1: b + 2.4 });
  for (const [a, b] of fixed) heads.push(head(a, b));
  const taken = [...towers.map((t) => obbLocal(o, [(t.box.minX + t.box.maxX) / 2, (t.box.minZ + t.box.maxZ) / 2])), ...fixed];
  const corners: XZ[] = [[a0 + 3.2, b0 + 2.6], [a1 - 3.2, b1 - 2.6], [a1 - 3.2, b0 + 2.6], [a0 + 3.2, b1 - 2.6]];
  for (let i = 0; i < Math.min(loose, 4); i++) {
    const far = (c: XZ) => Math.min(1e3, ...taken.map((t) => Math.hypot(t[0] - c[0], t[1] - c[1])));
    const c = corners.filter((c) => fits(head(...c), 0.3)).sort((p, r) => far(r) - far(p))[0];
    if (!c) break;
    heads.push(head(...c)); taken.push(c);
  }

  const out: DeckPlan = { o, lines: [], walls: [], poles: [], heads, aisles: [], stalls: 0, paint: seen.paint ?? STRIPE };
  const k = Math.max(1, Math.round(wide / 18.5)), mod = wide / k, single = mod < 15.5, depth = clamp((mod - AISLE) / 2, 4.9, 5.6);
  const cross = (k > 1 || beside.length > 0) && long > 24;
  const endRow = (s: number) => cross && (seen.ends ? seen.ends.some((v) => dot(v) * s > 0.7) : k >= 3 && long > 60);
  const turns = (s: number) => cross && (!seen.turn || dot(seen.turn) * s > 0);
  const rim = (s: number) => (endRow(s) ? depth : 0), inset = (s: number) => (turns(s) ? rim(s) + AISLE : 0);

  const row = (s0: number, s1: number, at: (s: number, t: number) => XZ) => {
    const n = Math.floor((s1 - s0) / PITCH + 0.01);
    if (n < 2) return;
    const start = (s0 + s1 - n * PITCH) / 2;
    const ok = Array.from({ length: n }, (_, i) => {
      const p = at(start + i * PITCH + 0.1, 0.1), r = at(start + (i + 1) * PITCH - 0.1, depth);
      return fits({ a0: Math.min(p[0], r[0]), a1: Math.max(p[0], r[0]), b0: Math.min(p[1], r[1]), b1: Math.max(p[1], r[1]) }, 0.25);
    });
    out.stalls += ok.filter(Boolean).length;
    for (let i = 0; i <= n; i++) if (ok[i] || ok[i - 1]) out.lines.push([...at(start + i * PITCH, 0.1), ...at(start + i * PITCH, depth)]);
  };
  const shared = (b: number, s: number) => { const [x, z] = P((a0 + a1) / 2, b + s * 2); return beside.some((p) => inMass(p, x, z)); };
  const span = (j: number) => {
    const inner = (j > 0 && j < k) || (j === 0 ? shared(b0, -1) : shared(b1, 1));
    return inner ? [a0 + inset(-1), a1 - inset(1)] : [a0 + rim(-1), a1 - rim(1)];
  };
  for (let i = 0; i < k; i++) {
    const lo = b0 + i * mod, hi = lo + mod;
    out.aisles.push(single ? (lo + depth + hi) / 2 : (lo + hi) / 2);
    const [l0, l1] = span(i), [h0, h1] = span(i + 1);
    row(l0, l1, (s, t) => [s, lo + t]);
    if (!single) row(h0, h1, (s, t) => [s, hi - t]);
    if (i === k - 1) continue;
    const walled = !seen.outer || i === 0 || i === k - 2;
    let s: number | undefined;
    const steps = Math.max(1, Math.ceil((h1 - h0) / 2));
    for (let j = 0; j <= steps; j++) {
      const a = h0 + ((h1 - h0) * j) / steps, free = clear(a, hi, 0.5);
      if (free && s === undefined) s = a;
      if (s === undefined || (free && j < steps)) continue;
      const e = free ? a : a - (h1 - h0) / steps;
      if (e - s > 6) { if (walled) out.walls.push({ a0: s, a1: e, b0: hi - 0.15, b1: hi + 0.15 }); else out.lines.push([s, hi, e, hi]); }
      s = undefined;
    }
    if (walled && h1 - h0 > 8 && (k < 4 || i === 0 || i === k - 2)) {
      const n = Math.max(2, Math.round((h1 - h0) / 26) + 1);
      for (let j = 0; j < n; j++) { const a = h0 + 1.5 + (j * (h1 - h0 - 3)) / (n - 1); if (clear(a, hi, 1)) out.poles.push([a, hi]); }
    }
  }
  for (const s of [-1, 1]) if (endRow(s)) row(b0 + 1, b1 - 1, (t, u) => [s < 0 ? a0 + u : a1 - u, t]);
  if (k === 1 && !single) {
    const b = shared(b1, 1) ? b1 : shared(b0, -1) ? undefined : b0;
    if (b !== undefined) for (let a = a0 + 10; a < a1 - 6; a += 24) if (clear(a, b, 0.4)) out.poles.push([a, b]);
  }
  return out.stalls ? out : null;
}

export function garageDeck(model: Model, q: Mass, d: Detail): DeckPlan | null {
  if (!dressesGarage(model, d)) return null;
  let p = plans.get(d);
  if (p === undefined) plans.set(d, (p = open(q, d) ? plan(model, q, d) : null));
  return p;
}

export function deckTone(c: number) {
  const l = Math.max((c >> 16) & 255, (c >> 8) & 255, c & 255);
  return l > 0x88 ? shade(c, (0x88 + (l - 0x88) * 0.12) / l) : c;
}

export function toneGarageDeck({ m, model, fine }: Gen, q: Mass, d: Detail, v0: number) {
  const D = garageDeck(model, q, d);
  if (!D) return;
  const was = d.roof.shape === 'flat' ? d.style.deck : d.style.roof, c = deckTone(was.c);
  for (let v = v0; v < m.nv; v++) {
    const i = v * 10, j = v * 4;
    if (m.f[i + 4] < 0.95 || m.c[j + 3] !== was.s) continue;
    m.c[j] = (c >> 16) & 255; m.c[j + 1] = (c >> 8) & 255; m.c[j + 2] = c & 255; m.c[j + 3] = SURF.concrete;
    if (m.f[i + 4] < 1) { m.f[i + 3] = 0; m.f[i + 4] = 1; m.f[i + 5] = 0; m.f[i + 6] = m.f[i]; m.f[i + 7] = -m.f[i + 2]; }
    if (fine) m.f[i + 9] = FIN.deck;
  }
  turnDeck(m, v0, D.o.ux, D.o.uz);
}

export function garageRoof({ m, lod, fine, model }: Gen, q: Mass, d: Detail): boolean {
  if (!dressesGarage(model, d)) return false;
  const D = garageDeck(model, q, d);
  if (!D) return !d.elements?.some((e) => HEAD.test(e.kind));
  const { o } = D, R = d.roof, st = d.style, flat = R.shape === 'flat';
  const floor = lod >= 2 ? q.y1 + st.parapet : q.y1;
  const Y = (a: number, b: number) => (flat ? floor : R.heightAt(...obbPoint(o, a, b)));
  const V = (a: number, b: number, h: number): P3 => { const [x, z] = obbPoint(o, a, b); return [x, (flat ? floor : R.heightAt(x, z)) + h, z]; };
  const block = (r: Rect, h0: number, h1: number, level?: number) => {
    const c: XZ[] = [[r.a0, r.b0], [r.a1, r.b0], [r.a1, r.b1], [r.a0, r.b1]];
    const mid = obbPoint(o, (r.a0 + r.a1) / 2, (r.b0 + r.b1) / 2);
    const lo = c.map(([a, b]): P3 => { const p = V(a, b, h0); if (level !== undefined && h0 > 0) p[1] = level + h0; return p; });
    const hi = lo.map((p): P3 => [p[0], level !== undefined ? level + h1 : p[1] - h0 + h1, p[2]]);
    m.faceTo(hi, 0, 1, 0);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.faceTo([lo[i], lo[j], hi[j], hi[i]], (lo[i][0] + lo[j][0]) / 2 - mid[0], 0, (lo[i][2] + lo[j][2]) / 2 - mid[1]); }
  };

  const deck = flat ? st.deck : st.roof, concrete = surf(shade(deckTone(deck.c), 1.2), SURF.concrete);
  const wall = surf(0xa9a69f, SURF.concrete);
  for (const h of D.heads) {
    const base = Math.max(Y(h.a0, h.b0), Y(h.a1, h.b0), Y(h.a0, h.b1), Y(h.a1, h.b1));
    m.paint(wall); block(h, -0.2, 3.3, base);
    m.paint(concrete); block({ a0: h.a0 - 0.12, a1: h.a1 + 0.12, b0: h.b0 - 0.12, b1: h.b1 + 0.12 }, 3.3, 3.6, base);
    m.paint(CAP).faceTo([V(h.a0 + 0.15, h.b0 + 0.15, 0), V(h.a1 - 0.15, h.b0 + 0.15, 0), V(h.a1 - 0.15, h.b1 - 0.15, 0), V(h.a0 + 0.15, h.b1 - 0.15, 0)].map((p): P3 => [p[0], base + 3.63, p[2]]), 0, 1, 0);
    if (lod === 0) {
      const s = h.b0 + h.b1 < 0 ? 1 : -1, b = s > 0 ? h.b1 + 0.03 : h.b0 - 0.03, a = (h.a0 + h.a1) / 2;
      m.paint(DOOR).faceTo([V(a - 0.5, b, 0), V(a + 0.5, b, 0), V(a + 0.5, b, 2.2), V(a - 0.5, b, 2.2)], -o.uz * s, 0, o.ux * s);
    }
  }
  if (lod >= 2) return true;

  const lift = lod ? 0.08 : 0.03, hw = lod ? 0.17 : 0.11;
  m.paint(surf(D.paint));
  for (const [a, b, c, e] of D.lines) {
    const l = Math.hypot(c - a, e - b), na = (-(e - b) / l) * hw, nb = ((c - a) / l) * hw;
    m.faceTo([V(a - na, b - nb, lift), V(c - na, e - nb, lift), V(c + na, e + nb, lift), V(a + na, b + nb, lift)], 0, 1, 0);
  }
  m.paint(concrete);
  for (const w of D.walls) block(w, -0.1, 1.05);
  if (!flat) for (const e of edgesOf(q.poly[0])) {
    const t = e.len, p = (s: number, off: number, h: number): P3 => {
      const x = e.a[0] + e.tx * s, z = e.a[1] + e.tz * s, k = clamp(s, 0.2, Math.max(0.2, t - 0.2));
      return [x - e.nx * off, R.heightAt(e.a[0] + e.tx * k - e.nx * 0.2, e.a[1] + e.tz * k - e.nz * 0.2) + h, z - e.nz * off];
    };
    m.faceTo([p(0, 0, -0.1), p(t, 0, -0.1), p(t, 0, 1.05), p(0, 0, 1.05)], e.nx, 0, e.nz);
    m.faceTo([p(0, 0.25, -0.1), p(t, 0.25, -0.1), p(t, 0.25, 1.05), p(0, 0.25, 1.05)], -e.nx, 0, -e.nz);
    m.faceTo([p(0, 0, 1.05), p(t, 0, 1.05), p(t, 0.25, 1.05), p(0, 0.25, 1.05)], 0, 1, 0);
  }
  for (const [a, b] of D.poles) {
    const [x, y, z] = V(a, b, 0), H = 8;
    m.paint(POLE).cyl(x, y, z, 0.14, 0.08, H, lod ? 4 : 6, false);
    if (lod) { m.paint(fine ? LAMP : POLE).box(x, y + H - 0.2, z, 0.4, 0.25, 2.8, o.ux, o.uz, 0); continue; }
    m.box(x, y + H - 0.1, z, 0.12, 0.12, 2.2, o.ux, o.uz, 0);
    for (const s of [-1, 1]) {
      const [hx, , hz] = V(a, b + s * 1.2, 0);
      m.paint(POLE).box(hx, y + H - 0.06, hz, 0.45, 0.12, 0.7, o.ux, o.uz, fine ? 1 : 0);
      if (fine) m.paint(LAMP).box(hx, y + H - 0.22, hz, 0.47, 0.16, 0.72, o.ux, o.uz, 2);
    }
  }
  return true;
}
