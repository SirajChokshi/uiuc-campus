import type { XZ } from '../../../core/data.ts';
import { barred, gatesOf, headOf, openGate } from '../drive-garages/bays.ts';
import { cover, cutSpans, inPiece, linings, meet, piece, type Piece } from '../carve.ts';
import { SURF } from '../mesh.ts';
import { inMass, type City, type Door, type Model, type Wall } from '../model.ts';
import type { Fit } from '../place.ts';
import { furnishHall, type HallFit } from './garage-fit.ts';

export interface DriveHall { at: XZ; dir: XZ; o0: number; o1: number; s0: number; s1: number; top: number; floor: number }

const MINOR = /chimney|smokestack|silo|spire|cupola|penthouse|tower|turret/;
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const CLEAR = 2.8, WANDER = 1.0;
const DEEP = 130, WIDE = 90, CORNERS = [[1.3, 1.3], [1.3, -1.3], [-1.3, 1.3], [-1.3, -1.3]];

type Frame = Pick<DriveHall, 'at' | 'dir'>;
export const hallAt = (h: Frame, o: number, s: number): XZ => [h.at[0] + h.dir[0] * o - h.dir[1] * s, h.at[1] + h.dir[1] * o + h.dir[0] * s];
const rect = (h: Frame, o0: number, o1: number, s0: number, s1: number) => piece([hallAt(h, o0, s0), hallAt(h, o1, s0), hallAt(h, o1, s1), hallAt(h, o0, s1)]);
export const foot = (d: Door): Frame => { const e = d.wall.e; return { at: [e.a[0] + e.tx * d.s, e.a[1] + e.tz * d.s], dir: [-e.nx, -e.nz] }; };
const open = (d: Door, h: DriveHall) => { d.through = h; d.h = Math.min(h.top, d.ground + Math.max(d.h, 2.7)) - (d.ground + d.rise); };

function largest(free: (i: number, j: number) => boolean, i0: number, j0: number, j1: number) {
  let best: { i0: number; i1: number; j0: number; j1: number; score: number } | null = null;
  let lo = -WIDE, hi = WIDE;
  const depth = Math.min(120, DEEP - i0);
  for (let k = 0; k < depth; k++) {
    const i = i0 + k;
    for (let j = j0; j < j1; j++) if (!free(i, j)) return best;
    let a = j0, b = j1;
    while (a > lo && free(i, a - 1)) a--;
    while (b < hi && free(i, b)) b++;
    lo = a; hi = b;
    let l = lo, r = hi;
    if (r - l > 72) { l = Math.max(lo, Math.min(-36, hi - 72)); r = l + 72; }
    const D = k + 1, W = r - l, score = Math.min(D, 55) * Math.min(W, 55) + D * W * 0.2 - i0 * 40;
    if (D >= 20 && W >= 16 && (!best || score > best.score)) best = { i0, i1: i + 1, j0: l, j1: r, score };
  }
  return best;
}

export function openHalls(city: City, m: Model) {
  openPlain(city, m);
  if (m.b.kind === 'parking' && m.area >= 900 && !m.detail!.some((d) => d.hollows?.some((k) => k.hall))) openMore(city, m);
}

function openPlain(city: City, m: Model) {
  if (m.b.kind !== 'parking' || m.area < 900 || m.detail!.some((d) => d.hollows?.length)) return;
  const ok = (d: Door) => d.kind === 'garage' && d.leaf === 'open' && !d.wall.arc && !d.seat && d.w >= 4.5 && d.h >= 2.5 && d.rise < 0.1 && !/fire|dock|loading/i.test(`${d.src.name ?? ''} ${d.src.kind ?? ''}`);
  const bays = m.doors!.filter(ok);
  if (!bays.length) return;
  const usable = m.masses.map((q, i) => q.grounded && q.area > 200 && !MINOR.test(q.kind) && q.y1 - q.y0 > 5.5 && !m.detail![i].arcs);
  const over = (x: number, z: number) => (m.masses.some((q, i) => !usable[i] && q.y0 - m.base < 3 && inMass(q, x, z)) ? undefined : m.masses.find((q, i) => usable[i] && inMass(q, x, z)));
  const roofed = (x: number, z: number) => over(x, z) ?? (over(x - 0.5, z - 0.3) && over(x + 0.5, z + 0.3)) ?? (over(x - 0.3, z + 0.5) && over(x + 0.3, z - 0.5));
  const kept: Piece[] = m.doors!.filter((d) => d.kind === 'garage' && d.leaf === 'overhead' && d.h > 3.5).map((d) => rect(foot(d), -2, 45, -20, 20));
  const halls: { h: DriveHall; ks: Piece[] }[] = [];

  for (const d of bays) {
    if (d.through || !usable[d.mass]) continue;
    const f = foot(d), hw = d.w / 2, P = (o: number, s: number) => hallAt(f, o, s), g0 = city.groundY(...f.at);

    for (const { h, ks } of halls) for (let o = 1; o < 45 && !d.through; o += 0.5) {
      if (h.top - g0 < 2.5 || !over(...P(o, 0))) break;
      if ([-hw, 0, hw].every((s) => inPiece(ks[0], ...P(o, s)))) { ks.push(rect(f, -1, o + 1, -hw, hw)); open(d, h); }
    }
    if (d.through) continue;

    const cells = new Uint8Array(DEEP * WIDE * 2);
    const free = (i: number, j: number) => {
      if (i >= DEEP || j < -WIDE || j >= WIDE) return false;
      const n = i * WIDE * 2 + j + WIDE;
      if (!cells[n]) {
        const [x, z] = P(i + 0.5, j + 0.5), g = city.groundY(x, z), q = Math.abs(g - g0) < WANDER + Math.min(0.4, i * 0.01) && !kept.some((k) => inPiece(k, x, z)) ? roofed(x, z) : undefined;
        const fits = q && q.y1 - g > 4.2 && CORNERS.every(([a, b]) => roofed(...P(Math.max(0.3, i + 0.5 + a), j + 0.5 + b)));
        cells[n] = fits ? 2 : 1;
      }
      return cells[n] === 2;
    };
    const ja = Math.floor(-hw), jb = Math.ceil(hw);
    let best: ReturnType<typeof largest> = null;
    for (const i0 of [1, 3, 6]) {
      let way = true;
      for (let i = 1; i < i0 && way; i++) for (let j = ja; j < jb; j++) if (!free(i, j)) { way = false; break; }
      if (!way) break;
      const r = largest(free, i0, ja, jb);
      if (r && (!best || r.score > best.score)) best = r;
      if (best && best.score > 1500) break;
    }
    if (!best) continue;
    const o0 = best.i0 + 0.2, o1 = best.i1, s0 = best.j0, s1 = best.j1;
    let hi = g0, lo = g0, cap = Infinity;
    for (let o = o0; o <= o1 + 2.9; o += 3) for (let s = s0; s <= s1 + 2.9; s += 3) {
      const [x, z] = P(Math.min(o, o1), Math.min(s, s1)), g = city.groundY(x, z);
      hi = Math.max(hi, g); lo = Math.min(lo, g); cap = Math.min(cap, (over(x, z)?.y1 ?? Infinity) - 0.8);
    }
    const top = Math.min(cap, Math.max(d.ground + Math.max(d.h, 2.7), hi + CLEAR));
    if (top - hi < 2.5) continue;
    const h: DriveHall = { ...f, o0, o1, s0, s1, top, floor: lo };
    halls.push({ h, ks: [rect(h, o0, o1, s0, s1), rect(h, -1, o0 + 0.5, -hw, hw)] });
    open(d, h);
    kept.push(rect(h, o0 - 1.5, o1 + 1.5, s0 - 1.5, s1 + 1.5));
  }

  for (const { h, ks } of halls) {
    let fit: HallFit | undefined = furnishHall(h, bays.filter((d) => d.through === h).map((d) => ({ ...foot(d), w: d.w, head: d.ground + d.rise + d.h })));
    m.masses.forEach((q, i) => {
      if (!usable[i]) return;
      const roof = cover(q.poly, ks);
      if (!roof.length) return;
      const D = m.detail![i];
      (D.hollows ??= []).push({ ground: city.groundY, kind: 'tuck_under', top: h.top, floor: h.floor, pieces: ks, roof, sides: linings(q.poly, ks), posts: [], postSurf: { s: SURF.concrete, c: 0xa8a49b }, hall: { h, fit } });
      fit = undefined;
      for (const w of D.walls) for (const [s0, s1] of cutSpans(w.e, ks)) {
        if (s1 - s0 < 0.2) continue;
        const fit = fitOf(w), d = bays.find((k) => k.through === h && k.wall === w && k.s > s0 && k.s < s1), top = d ? d.ground + d.rise + d.h : h.top;
        fit.cuts.push({ s0, s1, y0: -1e4, y1: top });
        fit.portals.push({ s0, s1, top, arch: false, vault: 0, trim: false });
      }
    });
  }
}

function openMore(city: City, m: Model) {
  const gates = gatesOf(city, m);
  if (!gates.length) return;
  const usable = m.masses.map((q, i) => q.grounded && q.area > 200 && !MINOR.test(q.kind) && q.y1 - q.y0 > 5.5 && !m.detail![i].arcs);
  const over = (x: number, z: number) => (m.masses.some((q, i) => !usable[i] && q.y0 - m.base < 3 && inMass(q, x, z)) ? undefined : m.masses.find((q, i) => usable[i] && inMass(q, x, z)));
  const roofed = (x: number, z: number) => over(x, z) ?? (over(x - 0.5, z - 0.3) && over(x + 0.5, z + 0.3)) ?? (over(x - 0.3, z + 0.5) && over(x + 0.3, z - 0.5));
  const kept: Piece[] = m.doors!.filter((d) => d.kind === 'garage' && d.leaf === 'overhead' && d.h > 3.5).map((d) => rect(foot(d), -2, 45, -20, 20));
  m.detail!.forEach((D, i) => { for (const w of D.walls) {
    const f: Frame = { at: w.e.a, dir: [-w.e.nx, -w.e.nz] }, k = w.e.tx * w.e.nz - w.e.tz * w.e.nx > 0 ? 1 : -1;
    const bite = (a: number, b: number, deep: number) => kept.push(rect(f, -1, deep + 0.8, Math.min(a * k, b * k) - 0.5, Math.max(a * k, b * k) + 0.5));
    for (const p of w.fit?.panels ?? []) if (p.depth < -0.3 && p.y0 - m.masses[i].y0 < 4) bite(p.s0, p.s1, -p.depth);
    for (const b of w.fit?.balconies ?? []) if (b.kind === 'loggia' && b.y - m.masses[i].y0 < 4) bite(b.s0, b.s1, b.depth);
  } });
  const old = m.detail!.flatMap((d) => (d.hollows ?? []).flatMap((k) => k.pieces)), bar = barred(city, m);

  for (const g of gates) {
    if (!usable[g.doors[0].mass]) continue;
    const f: Frame = { at: g.at, dir: g.dir }, hw = g.w / 2, P = (o: number, s: number) => hallAt(f, o, s), g0 = city.groundY(...f.at);
    const cells = new Uint8Array(DEEP * WIDE * 2);
    const free = (i: number, j: number) => {
      if (i >= DEEP || j < -WIDE || j >= WIDE) return false;
      const n = i * WIDE * 2 + j + WIDE;
      if (!cells[n]) {
        const [x, z] = P(i + 0.5, j + 0.5), y = city.groundY(x, z), q = Math.abs(y - g0) < WANDER + Math.min(0.4, i * 0.01) && !bar(x, z) && !kept.some((k) => inPiece(k, x, z)) ? roofed(x, z) : undefined;
        cells[n] = q && q.y1 - y > 4.2 && CORNERS.every(([a, b]) => roofed(...P(Math.max(0.3, i + 0.5 + a), j + 0.5 + b))) ? 2 : 1;
      }
      return cells[n] === 2;
    };
    const clear = (o1: number) => { for (let o = g.back + 0.3; o <= o1; o += 0.5) for (const s of [-hw - 0.2, 0, hw + 0.2]) { const p = P(o, s); if (!over(...p) || bar(...p)) return false; } return true; };
    const ja = -Math.floor(hw), jb = Math.floor(hw), first = g.back ? Math.ceil(g.back + 1) : 1;
    let best: ReturnType<typeof largest> = null;
    for (const more of [0, 2, 5, 10]) {
      const i0 = first + more;
      if (!clear(i0)) break;
      const r = largest(free, i0, ja, jb);
      if (r && (!best || r.score > best.score)) best = r;
      if (best && best.score > 1500) break;
    }
    if (!best) continue;
    const o0 = best.i0 + 0.2, o1 = best.i1;
    let s0 = best.j0, s1 = best.j1;
    const strip = (s: number) => { for (let o = o0; o <= o1; o += 0.5) { const p = P(o, s); if (!over(...p) || bar(...p)) return false; } return true; };
    if ((s1 < hw && !strip(hw + 0.2)) || (s0 > -hw && !strip(-hw - 0.2))) continue;
    s0 = Math.min(s0, -hw); s1 = Math.max(s1, hw);
    let hi = g0, lo = g0, cap = Infinity;
    for (let o = o0; o <= o1 + 2.9; o += 3) for (let s = s0; s <= s1 + 2.9; s += 3) {
      const [x, z] = P(Math.min(o, o1), Math.min(s, s1)), y = city.groundY(x, z);
      hi = Math.max(hi, y); lo = Math.min(lo, y); cap = Math.min(cap, (over(x, z)?.y1 ?? Infinity) - 0.8);
    }
    const top = Math.min(cap, Math.max(g.ground + Math.max(g.h, 2.7), hi + CLEAR)), head = headOf(g, top);
    if (top - hi < 2.5 || head - g.ground < 2.4) continue;
    const h: DriveHall = { ...f, o0, o1, s0, s1, top, floor: lo };
    const ks = [rect(h, o0, o1, s0, s1), rect(h, g.back || -1, o0 + 0.5, -hw, hw)];
    if (meet(ks, old)) continue;
    const fit = furnishHall(h, [{ at: P(g.back, 0), dir: g.dir, w: g.w, head }], true);
    if (!fit.court || fit.stalls.length < 4) continue;
    openGate(m, g, h, head);
    const mouth = g.back ? [rect(h, -1, g.back, -hw - 0.1, hw + 0.1)] : [], door = g.doors[0];
    let once: HallFit | undefined = fit;
    m.masses.forEach((q, i) => {
      const roof = usable[i] ? cover(q.poly, ks) : [];
      if (!roof.length) return;
      const D = m.detail![i];
      (D.hollows ??= []).push({ ground: city.groundY, kind: 'tuck_under', top, floor: lo, pieces: ks, roof, sides: linings(q.poly, ks, mouth), posts: [], postSurf: { s: SURF.concrete, c: 0xa8a49b }, hall: { h, fit: once } });
      once = undefined;
      for (const w of D.walls) for (const [a, b] of cutSpans(w.e, ks)) {
        if (b - a < 0.2) continue;
        const y = w === door.wall && door.s > a && door.s < b ? head : top;
        fitOf(w).cuts.push({ s0: a, s1: b, y0: -1e4, y1: y });
        fitOf(w).portals.push({ s0: a, s1: b, top: y, arch: false, vault: 0, trim: false });
      }
    });
    return;
  }
}
