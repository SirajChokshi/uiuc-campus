import type { BasementSpec } from '../../../core/data.ts';
import { layFacade, showsZone, treatment } from '../build.ts';
import { outside, union } from '../carve.ts';
import { MeshBuf, SURF, type Surf } from '../mesh.ts';
import { compass, forced, isOpen, layout, type City, type Detail, type Ids, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { zoneMargin } from '../place.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, isGlassy, material, num, parseColor, windowPattern, type Style, type Win } from '../style.ts';

type Span = [number, number];
type Tri = number[];

export interface Stretch {
  s0: number; s1: number;
  low: Win; id: number; bw: number; rows: { a: number; n: number }[];
  up?: { win: Win; id: number };
}
export interface Basement {
  e: Edge;
  y0: number; split: number; top: number;
  was: number; sill: number;
  clad?: Surf; clads: Span[];
  stretches: Stretch[];
}

const plans = new WeakMap<Wall, Basement>();
export const basementOn = (w: Wall) => plans.get(w);

const MASS = /^(|main|wing|podium|tower|pavilion|addition|other)$/;
const REMODELLED = /^(parts|levels|groundFloorHeight)$|^facade(\.sides\.[^.]+)?(\.ground)?\.(sillHeight|plinth\.height)$/;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const isRun = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2;
const family = (s?: string) => (s ?? '').replace(/^brick_.*/, 'brick');
const isOpenRun = (r: Run) => r.hide === -Infinity && r.clear >= 2.5;
const under = (w: Win) => (w.trimBits & TRIM.sill ? 0.18 : 0.06) + (w.trimBits & TRIM.surround ? (w.mode === MODE.punched ? 0.11 : 0.2) : 0);
const over = (w: Win) => (w.trimBits & TRIM.keystone ? 0.38 : w.trimBits & TRIM.lintel ? 0.3 : w.trimBits & TRIM.surround ? 0.24 : 0.1);
const BITS: Record<string, number> = { sill: TRIM.sill, lintel: TRIM.lintel, keystone: TRIM.keystone, casing: TRIM.surround, surround: TRIM.surround };

function composed(m: Model) {
  const done = m.b.provenance?.overridden ?? [];
  if (done.includes('basements')) return false;
  if (done.some((k) => REMODELLED.test(k))) return true;
  return m.masses.some((q, i) => q.grounded && m.detail![i].walls.some((w) => w.fit?.panels.some((p) => p.win && p.y1 - p.y0 < 2.6 && p.base + p.win.sill < q.y0 + 1.3)));
}

function gather(buf: MeshBuf, out: Tri[], hi: number) {
  const f = buf.f;
  for (let t = 0; t < buf.ni; t += 3) {
    const A = buf.idx[t] * 10, B = buf.idx[t + 1] * 10, C = buf.idx[t + 2] * 10;
    if (Math.min(f[A + 1], f[B + 1], f[C + 1]) > hi) continue;
    out.push([f[A], f[A + 1], f[A + 2], f[B], f[B + 1], f[B + 2], f[C], f[C + 1], f[C + 2]]);
  }
  buf.nv = buf.ni = 0;
}

function hidden(tris: Tri[], e: Edge, lo: number, hi: number, reach: number, pad: number, broad = Infinity): Span[] {
  const out: Span[] = [], S = [0, 0, 0], O = [0, 0, 0];
  for (const t of tris) {
    if (Math.max(t[1], t[4], t[7]) < lo || Math.min(t[1], t[4], t[7]) > hi) continue;
    for (let k = 0; k < 3; k++) { const dx = t[k * 3] - e.a[0], dz = t[k * 3 + 2] - e.a[1]; S[k] = dx * e.tx + dz * e.tz; O[k] = dx * e.nx + dz * e.nz; }
    if (Math.max(O[0], O[1], O[2]) < -0.05 || Math.min(O[0], O[1], O[2]) > reach) continue;
    const s0 = Math.min(S[0], S[1], S[2]), s1 = Math.max(S[0], S[1], S[2]);
    if (s1 < -pad || s0 > e.len + pad) continue;
    if (s1 - s0 > broad && Math.max(t[1], t[4], t[7]) - Math.min(t[1], t[4], t[7]) < 0.6) continue;
    out.push([s0 - pad, s1 + pad]);
  }
  return out;
}

interface Quad { s0: number; s1: number; y0: number; id: number; bw: number }
class Probe extends MeshBuf {
  quads: Quad[] = [];
  keep = true;
  constructor() { super(16); }
  override wall(_e: Edge, s0: number, s1: number, y0: number, _y1: number, _u0: number, _v0: number, o = 0) {
    if (this.keep && this.style && !o && this.bay > 0) this.quads.push({ s0, s1, y0, id: this.style, bw: this.bay });
  }
}

export function addBasements(city: City, m: Model) {
  const list = Array.isArray(m.b.basements) ? m.b.basements.filter((o) => o && typeof o === 'object').slice(0, 16) : [];
  if (!list.length || /^(canopy|greenhouse|parking)$/.test(m.arch) || composed(m)) return;
  const round = list.find((o) => o.side === undefined || o.side === 'all');
  const sided = list.flatMap((o) => { const d = typeof o.side === 'string' && o.side !== 'all' ? compass(o.side) : undefined; return d ? [{ o, d }] : []; });
  const pick = (e: Edge) => {
    let best = round, k = 0.72;
    for (const s of sided) { const v = s.d[0] * e.nx + s.d[1] * e.nz; if (v > k) { k = v; best = s.o; } }
    return best && windowPattern(best.windowStyle) !== 'none' && !isGlassy(best.material) ? best : undefined;
  };
  const hosts = m.masses.map((q, i) => m.detail![i].walls.filter((w) => !w.ring && !w.arc && pick(w.e) && w.runs.some((r) => r.hide <= q.y0)));
  m.masses.forEach((q, i) => { if (!q.grounded || isOpen(q) || !MASS.test(q.kind) || (q.part >= 0 && (q.area < 40 || family(q.facade.material) !== family(m.b.facade?.material)))) hosts[i] = []; });
  if (!hosts.some((l) => l.length)) return;

  const ids = new Map<string, number>();
  const idOf = (w: Win) => { const k = JSON.stringify(w); let id = ids.get(k); if (id === undefined) ids.set(k, (id = city.addStyle(w))); return id; };
  const kit = { id: () => 1 }, hi = m.base + 4, hanging = new MeshBuf(1024), porches = new MeshBuf(1024), scrap = new Probe();
  scrap.keep = false;
  const done = new Set<Wall>(), probed = new Set<number>(), fronts: Tri[] = [], hangs = m.masses.map((): Tri[] => []);
  const probe = (mi: number, w: Wall, skin: MeshBuf) => {
    const d = m.detail![mi], was = new Map<Style, Ids>(d.ids), first = !probed.has(mi);
    probed.add(mi); done.add(w);
    for (const st of was.keys()) d.ids.set(st, [st.win.mode ? 1 : 0, st.ground?.win.mode ? 2 : 0, st.top?.win.mode ? 3 : 0]);
    try { layFacade(first ? m : { ...m, columns: [] }, mi, w, skin, hanging, porches, kit); }
    finally { for (const [st, v] of was) d.ids.set(st, v); }
    if (first || w.fit) gather(hanging, hangs[mi], hi);
    hanging.nv = hanging.ni = 0;
    gather(porches, fronts, hi);
  };
  const skins = new Map<Wall, Quad[]>();
  hosts.forEach((l, i) => { for (const w of l) if (w.e.len >= 1.5 && w.runs.some(isOpenRun)) { const skin = new Probe(); probe(i, w, skin); skins.set(w, skin.quads); } });
  if (!skins.size) return;
  for (const o of m.doors!) if (!done.has(o.wall) && !o.wall.arc) probe(o.mass, o.wall, scrap);

  hosts.forEach((l, mi) => {
    const q = m.masses[mi], d = m.detail![mi], made: Wall[] = [];
    let sum = 0, len = 0;
    for (const w of l) for (const r of w.runs) if (isOpenRun(r) && r.s1 > r.s0) { sum += ((r.g0 + r.g1) / 2 - q.y0) * (r.s1 - r.s0); len += r.s1 - r.s0; }
    const grade = len ? clamp(sum / len, 0, 0.3) : 0;
    for (const w of l) {
      const quads = skins.get(w), o = pick(w.e)!;
      const plan = quads && planWall(city, m, q, mi, w, o, o !== round, grade, quads, fronts, hangs[mi], idOf);
      if (plan) { plans.set(w, plan); made.push(w); }
    }
    if (!made.length) return;
    const meets = (a: Wall, b: Wall) => Math.hypot(a.e.b[0] - b.e.a[0], a.e.b[1] - b.e.a[1]) < 0.05 || Math.hypot(a.e.a[0] - b.e.b[0], a.e.a[1] - b.e.b[1]) < 0.05;
    for (const w of d.walls) {
      if (plans.has(w) || w.ring || w.arc || w.e.len > 3 || w.taken.length || w.fit?.cuts.some((c) => !c.coat || c.blank)) continue;
      const like = made.map((x) => (meets(x, w) ? plans.get(x)! : undefined)).find((p) => p?.clad);
      if (!like) continue;
      plans.set(w, { ...like, e: w.e, stretches: [], clads: w.runs.filter((r) => r.hide <= q.y0).map((r): Span => [r.s0, r.s1]) });
      made.push(w);
    }
    bare(d, made, l);
  });
}

function bare(d: Detail, walls: Wall[], also: Wall[]) {
  if (walls.every((w) => !plans.get(w)!.clad)) walls = [...new Set([...walls, ...also.filter((w) => !w.style.baseCourse)])];
  const copies = new Map<Style, Style>();
  for (const w of walls) {
    let c = copies.get(w.style);
    if (!c) { c = { ...w.style, plinthH: 0 }; copies.set(w.style, c); d.ids.set(c, d.ids.get(w.style)!); }
    w.style = c;
  }
}

function share(o: BasementSpec, U: Win | undefined, L: Win, F: number, grade: number, ceiling: number) {
  const least = Math.max(0.12, grade + 0.1);
  const s = Math.max(least, finite(o.sillHeight) ? clamp(o.sillHeight, 0.15, 1) : 0.25);
  const cap = finite(o.height) && o.height > 0 ? clamp(o.height, 0.6, 2.6) : undefined;
  let h = num(o.windowHeight, 0.35, 1.5) ?? 0.8;
  if (cap) h = Math.max(Math.min(h, 0.5), Math.min(h, cap - s - 0.1));
  const lid = over(L), usual = cap === undefined ? 0.2 : clamp(cap - s - h, lid, 0.5);
  if (!U) return s + h + usual < Math.min(F, 6) - 0.3 ? { s, h, split: s + h + Math.max(lid, usual), sill: 0, tall: 0 } : undefined;

  const top = Math.max(U.sill + U.h, ceiling), lip = under(U);
  const roomy = Math.max(0.42, lip + lid + 0.12), tight = Math.max(0.3, lip + Math.min(lid, 0.14) + 0.04);
  const at = (k: number) => {
    const v = { s: mix(s, Math.max(least, s * 0.6), k), h: mix(h, Math.max(0.35, h * 0.65), k), gap: mix(roomy, tight, k), tall: U.h * mix(1, 0.7, k) };
    return { ...v, need: v.s + v.h + v.gap + v.tall };
  };
  let v = at(0);
  if (v.need > top) {
    const give = v.need - at(1).need;
    if (v.need - top > give) return undefined;
    v = at((v.need - top) / give);
  }
  const sill = Math.max(U.sill, v.s + v.h + v.gap), gap = sill - v.s - v.h;
  const above = clamp(cap === undefined ? gap / 2 : cap - v.s - v.h, Math.min(lid, gap / 2), Math.max(gap / 2, gap - lip));
  return { s: v.s, h: v.h, split: v.s + v.h + above, sill, tall: v.tall };
}

function planWall(city: City, m: Model, q: Mass, mi: number, w: Wall, o: BasementSpec, own: boolean, grade: number, quads: Quad[], fronts: Tri[], hangs: Tri[], idOf: (w: Win) => number): Basement | undefined {
  const st = w.style, g = st.ground, d = m.detail![mi], e = w.e;
  const zone = g ?? st, Z = zone.win, F = g ? Z.floorH : st.floors > 0 ? st.floorH : q.y1 - q.y0;
  if (zone.glass !== undefined || g?.street || !(F > 1.8) || Z.mode === MODE.store || Z.mode === MODE.parking || Z.mode === MODE.curtain) return;
  const U = Z.mode !== MODE.none && (g || st.floors > 0) ? Z : undefined;
  if (!U && !own) return;
  const slot = g ? 2 : 1, was = d.ids.get(st)![slot - 1];
  if (U && (!was || Math.abs(U.floorH - F) > 0.01)) return;

  const pat = windowPattern(o.windowStyle) || 'punched';
  const group = Math.round(num(o.groupSize, 1, 6) ?? (pat === 'paired' ? 2 : pat === 'grouped' ? 3 : 1));
  const mode = pat === 'arched' ? MODE.arched : pat === 'pointed' ? MODE.pointed : MODE.punched;
  const width = num(o.windowWidth, 0.4, 8) ?? (U && !isRun(U) && U.group === group ? clamp(U.w, 0.8, 2 * group + 0.4) : 1.1 * group + (group > 1 ? 0.24 * group : 0));
  let bits = Array.isArray(o.surround) ? o.surround.reduce((t, k) => t | (BITS[k] ?? 0), 0) : Z.trimBits & TRIM.sill;
  if (mode !== MODE.punched) bits &= TRIM.sill | TRIM.surround;
  const panes = Array.isArray(o.muntins) ? o.muntins : [], one = width / group - (group > 1 ? 0.24 : 0);
  const L: Win = {
    ...Z, mode, barred: Array.isArray(o.muntins) || undefined, w: width, group, trimBits: bits, cols: Math.round(num(panes[0], 1, 8) ?? clamp(Math.round(one / 0.9), 1, 4)), rows: Math.round(num(panes[1], 1, 4) ?? 1),
    recess: clamp(Z.recess || 0.15, 0.1, 0.2), frame: parseColor(o.frameColor) ?? Z.frame, glass: parseColor(o.glassColor) ?? Z.glass,
    seed: Z.seed + 0.37, lit: Z.lit * 0.7, band: 0, lift: 0, uneven: 0, fit: 1, base: m.base,
  };

  let clad: Surf | undefined;
  if (o.material || o.color) {
    const pl = (w.side !== undefined ? (m.b.parts?.[q.part]?.facade?.sides ?? m.b.facade?.sides)?.[w.side]?.plinth : undefined) ?? q.facade.plinth;
    clad = pl && st.baseCourse && pl.material === o.material && pl.color === o.color ? st.plinth : material(o.material, o.color, zone.wall);
    if (clad.s === SURF.glass || (clad.s === zone.wall.s && clad.c === zone.wall.c)) clad = undefined;
  }

  const runs = w.runs.filter((r) => isOpenRun(r) && !w.taken.some(([a, b]) => b > r.s0 && a < r.s1) && (!g || !U || showsZone(m, w, r, false)));
  if (!runs.length) return;
  let ceiling = F;
  if (U) {
    const head = U.sill + U.h, next = g && g.h < F + 0.1 ? (st.floors > 0 ? st.win : st.top?.win) : g || st.floors > 1 ? U : st.top?.win;
    ceiling = Math.min(head + 0.5 + Math.max(0, F - head - 0.8) * 0.6, F - Math.max(0.3, over(U)));
    if (next && (st.bands || (g && !g.frontOnly))) {
      const a = head + (U.trimBits & (TRIM.lintel | TRIM.keystone) ? 0.26 : 0.05), b = F + next.sill - 0.15;
      if (b - a > 0.12) ceiling = Math.min(ceiling, (a + b) / 2 - Math.min(0.2, (b - a) / 2) - over(U) * 0.8);
    }
    if (!next && (st.cornice > 0 || d.roof.shape !== 'flat')) ceiling = Math.min(ceiling, q.y1 - q.y0 - st.cornice * 1.5 - 0.3);
    for (const b of w.fit?.bands ?? []) if (b.y0 > q.y0 + head - 0.4 && b.y0 < q.y0 + F + 0.3) ceiling = Math.min(ceiling, b.y0 - q.y0 - over(U));
  }
  const v = share(o, U, L, F, grade, ceiling);
  if (!v) return;
  const split = q.y0 + v.split, top = U ? q.y0 + F : split;
  Object.assign(L, { sill: v.s, h: v.h, floorH: v.split });
  if (U && !Array.isArray(o.surround) && v.sill - v.s - v.h < 0.34) L.trimBits &= ~TRIM.sill;
  if (v.split - v.s - v.h < 0.2) L.trimBits &= ~(TRIM.lintel | TRIM.keystone);
  if (v.s < 0.14) L.trimBits &= ~TRIM.sill;
  const raised = U && { ...U, floorH: F - v.split, sill: v.sill - v.split, h: v.tall, band: 0 };

  const lo = q.y0 + v.s - 0.08, hi = q.y0 + v.s + v.h + 0.08;
  const block: Span[] = [...hidden(fronts, e, lo, hi, 2.2, 0.3), ...hidden(hangs, e, lo, hi, 1.2, 0.08, 4)];
  const fixed: Span[] = [];
  for (const c of w.fit?.cuts ?? []) {
    if (c.coat && !c.blank) continue;
    if (c.y1 - c.y0 < 0.6 && c.coat) { if (c.y1 > lo && c.y0 < hi) block.push([c.s0, c.s1]); continue; }
    if (c.y0 < top && c.y1 > q.y0) fixed.push([c.s0, c.s1]);
  }
  for (const c of [...(w.fit?.bows ?? []), ...(w.fit?.panels ?? []).filter((p) => Math.abs(p.depth) > 0.01)]) if (c.y0 < hi) block.push([c.s0 - 0.15, c.s1 + 0.15]);
  for (const door of m.doors!) if (door.wall === w) {
    const half = Math.max(door.w / 2 + 0.6, door.kind === 'porch' || (door.kind === 'portico' && !door.cols) ? door.span / 2 : 0);
    block.push([door.s - half, door.s + half]);
  }
  for (const k of m.columns ?? []) if (k.wall === w && !k.door) for (const s of k.at) block.push([s - k.r - 0.1, s + k.r + 0.1]);
  for (const t of m.terraces ?? []) {
    const dx = t.at[0] - e.a[0], dz = t.at[1] - e.a[1], s = dx * e.tx + dz * e.tz, out = dx * e.nx + dz * e.nz, R = Math.max(t.hw, t.hd);
    if (out > -R && out < R + 1) block.push([s - R, s + R]);
  }
  const blocked = union(block), held = union(fixed), here = quads.filter((c) => c.id === slot && c.y0 <= q.y0 + 0.01);
  const groundAt = (s: number) => city.groundY(e.a[0] + e.tx * s + e.nx * 0.4, e.a[1] + e.tz * s + e.nz * 0.4);

  const want = num(o.bayWidth, 1, 20), sparse = pat === 'sparse' || pat === 'irregular';
  const stretches: Stretch[] = [];
  for (const r of runs) {
    const [n, bw0, a0] = U ? layout(r.s0, r.s1, treatment(m, w, r, false) === 'sparse' && !g ? st.bay * 2.2 : zone.bay, g ? zoneMargin(st, g) : st.margin, U, forced(w, r, g)) : [0, 0, 0];
    const cells = here.filter((c) => c.s0 >= r.s0 - 0.01 && c.s1 <= r.s1 + 0.01);
    let n1 = 0, bw = 0, a = 0, aligned = false;
    const pitch = want ?? (bw0 || 3.5) * (sparse ? 2 : 1);
    if (U && n && !isRun(U) && cells.every((c) => Math.abs(c.bw - bw0) < 0.01)) {
      const ratio = pitch / bw0, each = Math.max(1, Math.min(n, Math.round(ratio)));
      if (ratio > 0.6 && (each === 1 ? ratio < 1.5 || n === 1 : Math.abs(ratio - each) < 0.45)) {
        bw = bw0 * each; n1 = Math.floor(n / each); aligned = each === 1;
        const spare = n - n1 * each;
        a = a0 + Math.floor(spare / 2) * bw0;
        if (each % 2 === 0) {
          if (spare >= 1 || n1 > 1) { if (!spare) n1--; a = a0 + (Math.floor((n - n1 * each) / 2) + 0.5) * bw0; }
          else { bw = bw0; a = a0 + Math.floor(n / 2) * bw0; }
        }
      }
    } else if (U && !cells.length) continue;
    if (!n1) {
      const margin = Math.min(0.6, (r.s1 - r.s0) * 0.1), room = r.s1 - r.s0 - 2 * margin;
      n1 = Math.max(room > Math.min(width, 1) + 0.2 ? 1 : 0, Math.round(room / Math.max(pitch, width + 0.5)));
      if (!n1) continue;
      bw = Math.min(room / n1, Math.max(pitch, width + 0.5)); a = r.s0 + (r.s1 - r.s0 - n1 * bw) / 2;
    }
    const wide = Math.min(width, bw - 0.3);
    if (wide < 0.4) continue;
    let grp = group; while (grp > 1 && wide / grp < 0.6) grp--;
    const low: Win = { ...L, w: wide, group: grp };
    const snapped = held.filter(([p, z]) => z > r.s0 && p < r.s1).map(([p, z]): Span => {
      for (const c of cells) {
        if (p > c.s0 && p < c.s1) p = c.s0 + Math.floor((p - c.s0) / c.bw + 1e-3) * c.bw;
        if (z > c.s0 && z < c.s1) z = c.s0 + Math.ceil((z - c.s0) / c.bw - 1e-3) * c.bw;
      }
      return [p, z];
    });
    for (const [s0, s1] of outside(r.s0, r.s1, union(snapped))) {
      const rows: Stretch['rows'] = [];
      for (let i = 0; i < n1; i++) {
        const c0 = a + i * bw, mid = c0 + bw / 2, p = mid - wide / 2, z = mid + wide / 2;
        if (c0 < s0 - 0.01 || c0 + bw > s1 + 0.01) continue;
        if (blocked.some(([x, y]) => z > x && p < y)) continue;
        if (aligned && !U!.uneven && !cells.some((c) => mid > c.s0 && mid < c.s1)) continue;
        if (Math.max(groundAt(p), groundAt(z)) > q.y0 + v.s + Math.min(0.18, v.h * 0.25)) continue;
        const edge = st.feat.has('quoins') ? 0.8 : 0.25;
        if (p < edge || z > e.len - edge) continue;
        const last = rows[rows.length - 1];
        if (last && Math.abs(last.a + last.n * bw - c0) < 0.01) last.n++; else rows.push({ a: c0, n: 1 });
      }
      if (!rows.length) continue;
      const id = idOf(low), up = raised && idOf(raised);
      if (!id || up === 0) return;
      stretches.push({ s0, s1, low, id, bw, rows, up: raised && { win: raised, id: up! } });
    }
  }
  if (!stretches.length) return;
  const clads = clad ? w.runs.filter((r) => r.hide <= q.y0 && !w.taken.length).flatMap((r) => outside(r.s0, r.s1, union(fixed))) : [];
  return { e, y0: q.y0, split, top, was, sill: U ? q.y0 + U.sill : NaN, clad, clads, stretches };
}

let laying = false;
export const laysBasement = (w: Wall) => (laying ? undefined : plans.get(w));

export function layBasement(B: Basement, m: MeshBuf, gr: number, lay: () => void) {
  const ownWall = Object.hasOwn(m, 'wall'), ownRelief = Object.hasOwn(m, 'relief'), wall = m.wall, relief = m.relief;
  const e = B.e, low = B.clad ? -1e4 : B.y0;
  const put = (s0: number, s1: number, y0: number, y1: number, u: number, v: number) => { if (s1 - s0 > 1e-4 && y1 - y0 > 1e-4) wall.call(m, e, s0, s1, y0, y1, u, v); };
  const cuts = [...new Set([...B.stretches.flatMap((t) => [t.s0, t.s1]), ...B.clads.flat()])].sort((a, b) => a - b);

  m.wall = (E, s0, s1, y0, y1, u0, v0, o = 0, y1b = y1, y0b = y0) => {
    if (E !== e || o || y0 >= B.top - 1e-3 || y1 <= low + 1e-3 || y1b !== y1 || y0b !== y0) return wall.call(m, E, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
    const { col, surf, style, bay } = m, kept = m.cuts, src = { c: col, s: surf };
    const plain = (c: number, k: number, a: number, b: number, p: number, z: number) => { m.col = c; m.surf = k; m.style = 0; m.bay = gr; put(a, b, p, z, a, p - B.y0); };
    const same = (a: number, b: number, p: number, z: number) => { m.col = col; m.surf = surf; m.style = style; m.bay = bay; put(a, b, p, z, u0 + a - s0, v0 + p - y0); };
    const xs = [s0, ...cuts.filter((x) => x > s0 + 1e-3 && x < s1 - 1e-3), s1];
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i], b = xs[i + 1], mid = (a + b) / 2, t = B.stretches.find((x) => mid > x.s0 && mid < x.s1);
      const clad = B.clad && B.clads.some((c) => mid > c[0] && mid < c[1]) ? B.clad : undefined;
      if (!t && !clad) { same(a, b, y0, y1); continue; }
      const coat = clad ?? src;
      m.cuts = clad ? null : kept;
      const floor = t ? B.y0 : B.split;
      plain(coat.c, coat.s, a, b, y0, Math.min(y1, floor));
      if (t && y1 > B.y0 && y0 < B.split) {
        const p = Math.max(y0, B.y0), z = Math.min(y1, B.split);
        let x = a;
        for (const row of t.rows) {
          const r0 = Math.max(a, row.a), r1 = Math.min(b, row.a + row.n * t.bw);
          if (r1 - r0 < 1e-3) continue;
          plain(coat.c, coat.s, x, r0, p, z);
          m.paint(coat, t.id, t.bw); put(r0, r1, p, z, r0 - row.a, p - B.y0);
          x = r1;
        }
        plain(coat.c, coat.s, x, b, p, z);
      }
      m.cuts = kept;
      const p = Math.max(y0, B.split);
      if (t?.up && style && y0 < B.top - 1e-3) {
        const z = Math.min(y1, B.top);
        if (style === B.was) { m.col = col; m.surf = surf; m.style = t.up.id; m.bay = bay; put(a, b, p, z, u0 + a - s0, p - B.split); }
        else plain(col, surf, a, b, p, z);
        same(a, b, Math.max(y0, B.top), y1);
      } else same(a, b, p, y1);
    }
    m.col = col; m.surf = surf; m.style = style; m.bay = bay; m.cuts = kept;
  };
  m.relief = (E, s0, s1, y0, y1, dep, lite = false) => {
    const t = E === e && lite && Math.abs(y1 - B.sill) < 1e-3 ? B.stretches.find((x) => x.up && (s0 + s1) / 2 > x.s0 && (s0 + s1) / 2 < x.s1) : undefined;
    if (!t) return relief.call(m, E, s0, s1, y0, y1, dep, lite);
    const dy = B.split + t.up!.win.sill - B.sill;
    relief.call(m, E, Math.max(s0, t.s0), Math.min(s1, t.s1), y0 + dy, y1 + dy, dep, lite);
  };
  laying = true;
  try { lay(); }
  finally {
    laying = false;
    if (ownWall) m.wall = wall; else delete (m as Partial<MeshBuf>).wall;
    if (ownRelief) m.relief = relief; else delete (m as Partial<MeshBuf>).relief;
  }
}

export function sillOn(w: Wall, s: number, y: number) {
  const B = plans.get(w), t = B && Math.abs(y - B.sill) < 1e-3 ? B.stretches.find((x) => x.up && s > x.s0 && s < x.s1) : undefined;
  return t ? B!.split + t.up!.win.sill : y;
}
