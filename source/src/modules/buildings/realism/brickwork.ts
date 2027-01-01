

import type { Facade } from '../../../core/data.ts';
import type { SignSpot } from '../build.ts';
import { outside, union } from '../carve.ts';
import { bend, type Arc } from '../curve.ts';
import { followBasement, type Raised } from '../fixes/fv3-silltrim.ts';
import { gablesOf, heightOn, type Seg } from '../gable.ts';
import { MeshBuf, SURF, edgeAB, isBrick, isLimestone, isStone, pt2, shade, type Cut, type Surf } from '../mesh.ts';
import { Claimed } from './fvl/depth-geo/strays.ts';
import { compassOf, type Detail, type Door, type Mass, type Model, type Wall } from '../model.ts';
import { takenOn } from '../named.ts';
import { laidOn } from '../lead-facades/cornice-ends.ts';
import { asDrawn } from './fvl/depth-geo/homes.ts';
import type { Band, Lights } from '../place.ts';
import { Framing, schemeOf } from './fvl/trim-kit/frame.ts';
import { edgesOf, isConvex, type Edge, type Ring } from '../poly.ts';
import { MODE, TRIM, isGeneric, type Style, type Win } from '../style.ts';
import { FACTS } from './brickwork-facts.ts';
import { dressOf } from './fvl/true-windows/layout.ts';
import { Face, JOINT, NO, courseProfile, hash, joints, type Manner } from './brickwork-kit.ts';
import { archMode, archOf, dressOpening, isMasonry, soldiers, wanted, type Opening } from './brickwork-openings.ts';
import * as orn from './brickwork-ornament.ts';
import { easeCorner, markClipped, markGrid, sheets, type Sheet } from './brickwork-skin.ts';

export const brickwork = { level: 0 };

const HISTORIC = /georgian|colonial|federal|classic|beaux|renaissance|romanesque|richardsonian|gothic|tudor|jacob|italianate|victorian|second_empire|chateau|art_deco|spanish|mediterranean|queen_anne/i;
const TRAD = new Set(['georgian', 'classical', 'gothic']);
const NEVER = new Set(['shed', 'canopy', 'greenhouse', 'parking']);
const MODERN = /modern|contemp|international|brutal|strip|utilit/;
const STYLELESS = /^(|other|commercial_vernacular)$/;

interface Rect { s0: number; s1: number; y0: number; y1: number }
const hit = (a: Rect, b: Rect) => a.s0 < b.s1 && a.s1 > b.s0 && a.y0 < b.y1 && a.y1 > b.y0;
interface Facts { f: string; heads: { sides: string[]; tier: string; head: string }[] }
const parsed = new Map<string, Facts>();
export function factsOf(id: string): Facts {
  let F = parsed.get(id);
  if (!F) {
    const [f, ...rest] = (FACTS[id] ?? '').split('|');
    F = { f, heads: rest.map((r) => { const [sides, t] = r.split(' '), [tier, head] = t.split(':'); return { sides: sides.split('/'), tier, head }; }) };
    parsed.set(id, F);
  }
  return F;
}

export function historic(m: Model) {
  if (NEVER.has(m.arch) || m.arch === 'house') return false;
  const st = m.b.style ?? '', y = m.b.yearBuilt ?? 0;
  return TRAD.has(m.arch) || HISTORIC.test(st) || (y > 0 && y < 1946 && STYLELESS.test(st)) || (!!FACTS[m.id] && !FACTS[m.id].startsWith('n|'));
}

interface Span {
  e: Edge; wall: Wall; mass: number; win: Win; bw: number; a: number; i0: number; i1: number; y0: number; y1: number; surf: Surf; holes?: Cut[]; lo: number; hi: number; top: number; segs?: Seg[]; o: number;
    n: number;   guess: boolean;   cut?: boolean;
    raised?: Raised;
}
interface MassInfo { q: Mass; d: Detail; kind: Manner; on: boolean;   courses: [number, number, number][]; gr: number }
interface Cell { S: Span; i: number; row: number; O: Opening; pri: number; lite: boolean }

const carvedOf = (st: Style, c = st.trim.c): Surf => ({ c: st.trim.s !== SURF.metal ? c : isStone(st.wall.s) ? shade(st.wall.c, 1.05) : 0xc4b9a2, s: SURF.dressed });
const durable = (s: number) => isMasonry(s) || s === SURF.concrete || s === SURF.concrete_precast || s === SURF.concrete_board || s === SURF.block || s === SURF.stucco;
const silent = (f: Partial<Facade> | undefined) => !Array.isArray(f?.surround) || f.surround.every((x) => /shutter|transom/i.test(String(x)));
const ground = (m: Model, q: Mass) => (q.grounded ? m.base || 1e-3 : 0);

const active = new WeakMap<MeshBuf, Mason>();

export const masonOn = (m: MeshBuf) => active.get(m);

export function masonFor(model: Model, m: MeshBuf): Mason | undefined {
  active.delete(m);
  if (!brickwork.level || NEVER.has(model.arch) || !model.detail?.length) return undefined;
  const old = historic(model);
  if (!old && !FACTS[model.id] && !model.detail.some((d) => d.walls.some((w) => isMasonry(w.style.wall.s) || isMasonry(w.style.ground?.wall.s ?? 0) || archMode(w.style.win.mode) || w.fit?.panels.some((p) => isMasonry(p.wall.s))))) return undefined;
  const f = m.facade, b = new Mason(model, m.ni, !!f?.whole);
  if (f?.whole) f.mason = b; else if (f) b.carved = (w) => f.carves(w);
  active.set(m, b);
  if (f?.whole) b.strays = new Claimed(m, f.twins);
  return b;
}

export class Mason {
  readonly model: Model;
  readonly facts: Facts;
  readonly old: boolean;
  readonly lean: boolean;
  private shared: boolean;
  carved?: (w: Win) => boolean;
  strays?: Claimed;
  private trial?: Face;
  private last?: Span;
  private masses: MassInfo[] = [];
  private spans: Span[] = [];
  private framing?: Framing;
  private cur?: { wall: Wall; mass: number };
  private skin = new Map<Wall, [number, number]>();
  private from: number;
  private budget: number;
  private mode: string;
  private generic: boolean;
  private fittedUp = false;
  private claimed: Cell[] = [];
  private spent = 0;
  private lifts = new Set<Span>();
  private keep = new Map<Wall, Rect[]>();
  private utmost: number;

  constructor(model: Model, from: number, shared: boolean) {
    this.model = model; this.from = from; this.shared = shared;
    this.facts = factsOf(model.id); this.old = historic(model);
    this.generic = isGeneric(model.b) && model.b.provenance?.status !== 'verified';
    this.mode = (model.b.style ?? '').toLowerCase();
    const perimeter = this.old ? model.masses.reduce((n, q) => n + edgesOf(q.poly[0] ?? []).reduce((t, e) => t + e.len, 0), 0) : 0;
    this.lean = brickwork.level < 2 || perimeter * Math.min(model.height, 30) > 9000;
    this.budget = (model.arch === 'house' ? 2000 : this.old ? 18000 : 5000) * (brickwork.level < 2 ? 0.4 : 1);
    this.utmost = model.base + (brickwork.level < 2 ? 12 : this.old ? 30 : 13);
    model.masses.forEach((q, i) => {
      const d = model.detail![i], st = d.style, kind: Manner = !this.old || this.facts.f.includes('f') || /deco/.test(this.mode) || ((model.b.yearBuilt ?? 0) >= 1955 && !/colonial|georgian|classic|tudor/.test(this.mode)) ? 'plain' : st.arch === 'gothic' || /gothic|tudor|romanesque/.test(this.mode) ? 'gothic' : 'classic';
      const solid = durable(st.wall.s) || !!st.ground && isMasonry(st.ground.wall.s);
      this.masses.push({ q, d, kind, on: this.old && solid && st.arch !== 'canopy' && !/chimney|smokestack|silo|penthouse/.test(q.kind ?? ''), courses: [], gr: ground(model, q) });
    });
    const scheme = brickwork.level > 1 ? schemeOf(model, this.old) : null;
    if (scheme) this.framing = new Framing(model, scheme);
  }

  private has(c: string) { return this.facts.f.includes(c); }
  private info(q: Mass) { return this.masses[this.model.masses.indexOf(q)]; }
  private infoOfEdge(e: Edge) { return this.masses.find((M) => M.d.walls.some((w) => w.e === e)); }


  enter(m: MeshBuf, w: Wall, q: Mass) { this.cur = { wall: w, mass: this.model.masses.indexOf(q) }; if (!w.arc) this.skin.set(w, [m.ni, -1]); }
  leave(m: MeshBuf) { const r = this.cur && this.skin.get(this.cur.wall); if (r) r[1] = m.ni; }

  private takes(win: Win) {
    if (!this.cur || !win.mode || win.frameW < 0 || this.carved?.(win)) return false;
    if (win.mode === MODE.store) return this.facts.heads.some((h) => h.head.includes('o'));
    return win.mode <= MODE.pointed || win.mode === MODE.round;
  }
  private guessed(w: Wall, M: MassInfo, win: Win, own?: Partial<Facade>) {
    const f = M.q.facade ?? {}, side = w.side !== undefined ? f.sides?.[w.side] : undefined, st = w.style;
    const zone = win === st.ground?.win ? side?.ground?.surround ? side.ground : f.ground : win === st.top?.win ? side?.top?.surround ? side.top : f.top : side?.surround ? side : f;
    return silent(own?.surround ? own : zone ?? f) && !st.feat.has('lintel') && !st.feat.has('surround') && !st.feat.has('keystone');
  }
  private add(e: Edge, a: number, bw: number, n: number, win: Win, i0: number, i1: number, p: number, t: number, surf: Surf, lo: number, hi: number, m: MeshBuf) {
    if (t < p + 0.01 || p > this.utmost) return;
    const { wall, mass } = this.cur!, M = this.masses[mass];
    const top = M.q.y1 + (M.d.roof.shape === 'flat' ? M.d.style.parapet : 0);
    this.spans.push(...followBasement<Span>({ e, wall, mass, win, bw, a, i0, i1, n, y0: p, y1: t, surf, holes: m.cuts?.e === e ? m.cuts.list : undefined, lo, hi, top, o: 0, guess: this.guessed(wall, M, win) }, (w) => this.takes(w)));
  }
  cells(m: MeshBuf, e: Edge, a: number, bw: number, win: Win, cut: number[], yEnd: number, y0: number, fh: number, shift: number, coat: (i: number) => Surf, s0: number, s1: number) {
    if (this.cur) this.framing?.cells(this.cur.wall, a, bw, win, cut, yEnd, fh);
    if (!this.takes(win)) return !!this.carved?.(win);
    if (Math.abs(fh - win.floorH) > 0.01) return false;
    for (let i = 0; i < cut.length; i++) {
      if (Number.isNaN(cut[i])) continue;
      const s = coat(i);
      if (win.uneven) {
        for (let p = cut[i]; p < yEnd - 0.01; p += fh) if (((i * 7919 + Math.round((p - y0) / fh) * 104729 + (shift + 3) * 1299709 + Math.round(win.seed) * 31) >>> 0) % 97 >= 30 || cut.length === 1) this.add(e, a, bw, cut.length, win, i, i + 1, p, p + fh, s, s0, s1, m);
        continue;
      }
      let j = i + 1;
      while (j < cut.length && cut[j] === cut[i] && coat(j) === s) j++;
      this.add(e, a, bw, cut.length, win, i, j, cut[i], yEnd, s, s0, s1, m); i = j - 1;
    }
    return !this.shared && !this.cur!.wall.arc && wanted(win, coat(0), '', this.old);
  }
  broken(m: MeshBuf, e: Edge, a: number, bw: number, n: number, win: Win, i: number, from: number, list: [number, number][], yEnd: number, surf: Surf, s0: number, s1: number) {
    if (this.cur) this.framing?.broken(this.cur.wall, a, bw, n, win, i, from, list, yEnd);
    if (!this.takes(win)) return;
    for (const [u, v] of [...list, [yEnd, yEnd]]) { this.add(e, a, bw, n, win, i, i + 1, from, u, surf, s0, s1, m); from = Math.max(from, v); }
  }


  private live(q: Mass) { const M = this.info(q); return M?.on ? M : undefined; }

  course(m: MeshBuf, q: Mass, r: Ring, y: number, h: number, o: number, surf: Surf, skip: (i: number) => boolean, gaps: (i: number) => [number, number][] | undefined) {
    this.framing?.course(q, y, h, o);
    const M = this.info(q);
    if (!M) return false;
    M.courses.push([y, h, o]);
    if (!M.on) { m.paint(surf); return false; }
    orn.course(m, r, courseProfile(isBrick(surf.s) ? 'brick' : M.kind, y, h, o * 1.15), surf, skip, gaps, M.gr);
    return true;
  }

  plinth(m: MeshBuf, q: Mass, r: Ring, foot: number, y: number, surf: Surf, skip: (i: number) => boolean, gaps: (i: number) => [number, number][] | undefined) {
    const M = this.info(q);
    if (!M || (!M.on && !durable(surf.s))) return false;
    orn.course(m, r, orn.plinthProfile(isBrick(surf.s) ? 'brick' : M.kind, foot, y, q.y0), surf, skip, gaps, M.gr, 0, 0.035);
    return true;
  }

  private teethOf(M: MassInfo): orn.Teeth {
    if (this.has('m')) return M.kind === 'plain' ? 'dentil' : 'modillion';
    if (this.has('d')) return 'dentil';
    if (this.generic && M.kind === 'classic' && M.d.style.cornice >= 0.4 && !M.d.style.feat.has('brackets')) return M.d.style.arch === 'classical' ? 'modillion' : 'dentil';
    return 'none';
  }
  private corbelled(M: MassInfo) { return isBrick((M.d.style.top?.wall ?? M.d.style.wall).s) && (this.has('c') || this.has('a') || (this.generic && /romanesque/.test(this.mode))); }

  cornice(m: MeshBuf, q: Mass, r: Ring, y: number, k: number, h: number, surf: Surf, skip: (i: number) => boolean, gaps: (i: number) => [number, number][], walls: Wall[]) {
    const M = this.live(q);
    if (!M || k < 0.25) return false;
    const t = this.teethOf(M), st = M.d.style, wall = st.top?.wall ?? st.wall, corb = this.corbelled(M);
    if (t === 'none' && !corb) return false;
    const E = edgesOf(r), rich = !this.lean && E.reduce((n, e, i) => n + (laidOn(skip)(i) ? 0 : e.len), 0) < (t === 'modillion' ? 120 : 45);
    const each = (f: (e: Edge, a: number, b: number, w: Wall) => void) => E.forEach((e, i) => { if (!skip(i)) for (const [a, b] of outside(0, 1, union(gaps(i), 1e-4))) f(e, a * e.len, b * e.len, walls[i]); });
    m.style = 0;
    if (corb && t === 'none' && !st.trimGiven && !st.feat.has('brackets') && st.arch !== 'classical') {
      const H = Math.min(h, 0.55), K = Math.min(k, 0.28);
      orn.course(m, r, [[0, y - H], [K * 0.25, y - H], [K * 0.25, y - H * 0.7], [K * 0.55, y - H * 0.7], [K * 0.55, y - H * 0.4], [K, y - H * 0.4], [K, y], [0, y + 0.03]], wall, skip, gaps, 0);
      if (this.has('a') || (this.generic && /romanesque/.test(this.mode))) each((e, a, b, w) => { const room = this.roomUnder(w.style, q, y - H); orn.corbels(m, e, a, b, y - H, wall, true, room, rich); });
      else each((e, a, b) => { if (b - a > 1) dentilStrip(m, e, a, b, y - H * 0.98, y - H * 0.72, K * 0.55, wall, rich); });
      return true;
    }
    orn.course(m, r, orn.corniceProfile(y, k, h, t === 'none' ? 'dentil' : t), surf, skip, gaps, 0);
    if (t !== 'none') each((e, a, b) => orn.teeth(m, e, a, b, y, k, h, t, surf, rich));
    if (corb) each((e, a, b, w) => { const room = this.roomUnder(w.style, q, y - h); if (room > 0.25) orn.corbels(m, e, a, b, y - h, wall, this.has('a'), room, rich); });
    m.style = 0;
    return true;
  }

  private roomUnder(st: Style, q: Mass, y: number) {
    const u0 = q.y0 + (st.ground?.h ?? 0), z = st.top ?? (st.floors > 0 ? { win: st.win, h: st.floors * st.floorH } : st.ground);
    if (!z || !z.win.mode) return 2;
    const base = st.top ? u0 + st.floors * st.floorH : st.floors > 0 ? u0 : q.y0;
    return y - (base + z.h - z.win.floorH + z.win.sill + z.win.h);
  }

  quoins(m: MeshBuf, q: Mass, w: Wall, nx: Wall, y0: number, y1: number, surf: Surf, fits: (y: number) => boolean) {
    const M = this.info(q);
    if (!M || !this.old || w.arc || nx.arc) return false;
    const st = M.d.style, wall = this.has('q') && isBrick(st.wall.s) ? st.wall : surf;
    const top = Math.min(y1 + 0.4, q.y1 - (M.d.roof.shape === 'flat' ? Math.max(0, st.cornice * 1.5 - st.parapet + 0.25) : st.cornice * 1.5 + 0.05));
    let reach = 0.72;
    for (const S of this.spans) {
      if (S.o || S.y1 < y0 || S.y0 > top || (S.e !== w.e && S.e !== nx.e)) continue;
      const gapW = (S.bw - S.win.w) / 2;
      reach = Math.min(reach, (S.e === w.e ? w.e.len - (S.a + S.i1 * S.bw) : S.a + S.i0 * S.bw) + gapW - 0.05);
    }
    orn.quoins(m, w.e, nx.e, y0, Math.max(top, Math.min(y1, y0 + 1)), wall, M.kind, M.gr, this.lean || (y1 - y0) > 18, fits, Math.max(0.3, Math.min(reach, w.e.len * 0.45, nx.e.len * 0.45)));
    m.style = 0;
    return true;
  }

  bracket(m: MeshBuf, q: Mass, e: Edge, s: number, top: number, h: number, d: number, surf: Surf) {
    const M = this.live(q);
    if (!M) return false;
    orn.bracket(m, e, s, top, h, d, 0.085, surf, this.lean);
    m.style = 0;
    return true;
  }
  pilaster(m: MeshBuf, q: Mass, e: Edge, s: number, hw: number, y0: number, y1: number, d: number, surf: Surf) {
    const M = this.live(q);
    if (!M) return false;
    if (this.has('x')) { m.style = 0; return true; }
    orn.pilaster(m, e, s, hw, y0, y1, d, surf, M.kind, M.gr); m.style = 0;
    return true;
  }
  pier(m: MeshBuf, q: Mass, w: Wall, s: number, y0: number, y1: number, surf: Surf) {
    const M = this.live(q);
    if (!M || !(isMasonry(surf.s) || surf.s === SURF.stucco)) return false;
    if (this.has('x') && w.style.ground) this.adornedPier(m, M, w, s, y0, y1, surf);
    else orn.pier(m, w.e, s, 0.4, y0, y1, q.grounded ? q.y0 : -1e4, 0.3, surf, w.style.trim, M.gr);
    m.style = 0;
    return true;
  }
  column(m: MeshBuf, e: Edge, s: number, o: number, y0: number, y1: number, r: number, surf: Surf, round: boolean, order: string) {
    if (!this.old || surf.s === SURF.metal || y1 - y0 < 1.2 || r < 0.08 || order === 'plain_round') return false;
    if (!round) return false;
    orn.column(m, e, s, o, y0, y1, r, surf, order, this.lean);
    m.style = 0;
    return true;
  }
  private adornedPier(m: MeshBuf, M: MassInfo, w: Wall, s: number, y0: number, y1: number, surf: Surf) {
    const st = w.style, q = M.q, g = st.ground!, u0 = q.y0 + g.h, stone = carvedOf(st), f = orn.faceOn(m, w.e, M.gr), d = 0.3;
    f.paint(g.wall).block(s - 0.45, s + 0.45, y0, u0 - 0.1, d + 0.04, 0.015);
    f.paint(stone).run(s - 0.52, s + 0.52, [[0, u0 - 0.35], [d + 0.06, u0 - 0.35], [d + 0.14, u0 - 0.2], [d + 0.14, u0 - 0.05], [0, u0 + 0.05]]);
    f.run(s - 0.5, s + 0.5, [[d + 0.1, y0], [d + 0.1, q.y0 + 0.35], [d, q.y0 + 0.42], [0, q.y0 + 0.42]]);
    orn.medallion(f.on(m, w.e, d + 0.04), s, u0 - 1.1, 0.26, stone);
    orn.pier(m, w.e, s, 0.4, u0, y1, -1e4, d, surf, st.trim, 0);
    f.on(m, w.e, d);
    for (let i = 1; i <= st.floors; i++) orn.diamond(f, s, u0 + i * st.floorH + 0.1, 0.22, stone);
    const ty = u0 + st.floors * st.floorH + (st.top ? st.top.win.sill + st.top.win.h * 0.55 : -1.2);
    f.paint(stone).prism([[s, ty - 0.55], [s + 0.28, ty - 0.25], [s + 0.3, ty + 0.3], [s, ty + 0.5], [s - 0.3, ty + 0.3], [s - 0.28, ty - 0.25]], 0.06, 0.03);
    f.o0 = d + 0.06; orn.diamond(f, s, ty, 0.15, stone); f.o0 = 0;
  }
  flatColumn(m: MeshBuf, e: Edge, mass: number, s: number, r: number, y0: number, y1: number, surf: Surf, d: number) {
    const M = this.masses[mass];
    if (!M?.on) return false;
    if (isBrick(surf.s)) { orn.pier(m, e, s, r, y0, y1, M.q.grounded ? M.q.y0 : -1e4, d, surf, M.d.style.trim, M.gr); }
    else orn.pilaster(m, e, s, r, y0, y1, d, surf, M.kind, M.gr);
    m.style = 0;
    return true;
  }
  balustrade(m: MeshBuf, q: Mass, e: Edge, y: number, surf: Surf) {
    if (e.len < 1 || surf.s === SURF.metal || !this.old) return false;
    orn.balustrade(m, e, y, surf, this.lean || edgesOf(q.poly[0]).reduce((n, x) => n + x.len, 0) > 100); m.style = 0;
    return true;
  }
  merlon(m: MeshBuf, st: Style, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (!this.old || !isMasonry(st.wall.s)) return false;
    orn.merlon(m, e, s0, s1, y0, y1, o0, o1, st.wall, carvedOf(st)); m.style = 0;
    return true;
  }
  band(m: MeshBuf, q: Mass, w: Wall, B: Band, p: number, r: number) {
    const M = this.info(q), h = B.y1 - B.y0;
    if (!M || (!M.on && this.shared) || h > 0.8 || B.depth > 0.4 || B.depth < 0.02) return false;
    const brick = isBrick(B.surf.s);
    if (!brick && !(isStone(B.surf.s) || B.surf.s === SURF.dressed || B.surf.s === SURF.concrete || B.surf.s === SURF.concrete_precast)) return false;
    const surf = brick ? B.surf : h < 0.5 ? { c: B.surf.c, s: SURF.dressed } : B.surf, f = orn.faceOn(m, w.e, M.gr);
    const o = B.depth, yc = (B.y0 + B.y1) / 2;
    if (brick) {
      if (h >= 0.16 && h <= 0.45) soldiers(f, p, r, B.y0, B.y1, o, surf); else f.paint(surf).run(p, r, courseProfile('brick', yc, h, o));
    } else orn.jointed(f, surf, p, r - p, 1.2).run(p, r, h < 0.1 ? courseProfile('plain', yc, h, o) : courseProfile(M.kind, yc, h, o));
    m.style = 0;
    return true;
  }
  arch(m: MeshBuf, w: Wall, s0: number, s1: number, y0: number, y1: number, wall: Surf = w.style.ground?.wall ?? w.style.wall) {
    const M = this.infoOfEdge(w.e);
    if (!M || !isMasonry(wall.s) || (!this.old && MODERN.test(this.mode + w.style.arch))) return;
    orn.portalArch(m, w.e, s0, s1, y0, y1, wall, carvedOf(w.style), M.gr); m.style = 0;
  }
  doorArch(m: MeshBuf, o: Door, e: Edge, y: number, surf: Surf) {
    const M = this.masses[o.mass];
    if (!M?.on || surf.s === SURF.metal) return false;
    orn.doorArch(m, e, o.s, y, y + o.h, o.w / 2, surf, isBrick(surf.s) ? 'plain' : M.kind);
    return true;
  }

  private headFor(S: Span, i: number, base: number, wall: Surf) {
    const win = S.win;
    let head = this.headAt(S, S.raised?.base ?? base);
    if (win.mode === MODE.store) return head.includes('o') ? 'o' : '';
    head = head.replace('o', '');
    if (head.includes('E') || head.includes('F')) {
      const end = this.outer(S, i), door = head.includes('E') && (this.model.doors ?? []).some((o) => o.wall === S.wall && o.main && Math.abs(o.s - (S.a + (i + 0.5) * S.bw)) < o.w / 2 + S.bw * 1.1);
      head = head.replace(/[EF]/, '') + (end || door ? 'e' : '');
    }
    const own = win.dressed && dressOf(win);
    if (!head && own && (own.head || own.bare)) return own.head;
    if (head || !S.guess || win.mode !== MODE.punched || !isBrick(wall.s) || win.trimBits & (TRIM.lintel | TRIM.keystone | TRIM.surround | TRIM.spandrel) || win.w > 3.2) return head;
    const sills = win.trimBits & TRIM.sill ? '' : 'r';
    if (MODERN.test(this.mode + S.wall.style.arch) || S.wall.style.arch === 'tower' || (this.model.b.yearBuilt ?? 0) > 1965) return head;
    return (this.old && this.model.seed % 2 ? 'j' : 's') + sills;
  }

  private outer(S: Span, i: number) {
    return S.n >= 3 && (i === 0 || i === S.n - 1);
  }

  private plan(S: Span, i: number, row: number, rows: number, signs: readonly SignSpot[], cut: number): Cell | undefined {
    const M = this.masses[S.mass], w = S.wall, win = S.win.mode === MODE.store ? { ...S.win, mode: MODE.punched, trimBits: 0 } : asDrawn(S.win);
    const s = S.a + (i + 0.5) * S.bw, base = S.y0 + row * win.floorH, y = base + win.sill, y2 = y + win.h, hw = win.w / 2;
    if (base > this.utmost) return undefined;
    const R: Rect = { s0: s - hw - 0.1, s1: s + hw + 0.1, y0: y - 0.1, y1: y2 + 0.25 };
    let wall = S.surf;
    if (S.holes) for (const c of S.holes) {
      if (!hit(c, { s0: s - hw, s1: s + hw, y0: y, y1: y2 })) { if ((!c.coat || c.blank) && hit(c, R)) return undefined; continue; }
      if (!c.coat || c.blank) return undefined;
      if (c.s0 <= s && c.s1 >= s && c.y0 <= (y + y2) / 2 && c.y1 >= (y + y2) / 2) wall = c.coat;
    }
    const head = this.headFor(S, i, base, wall);
    if (S.win.mode === MODE.store ? !head || w.taken.length > 0 : !wanted(win, wall, head, this.old)) return undefined;
    if (cut && !archMode(win.mode) && !((this.facts.heads.length || dressOf(win)?.head) && /[^rp]/.test(head)) && !(this.old && (head.includes('j') || win.trimBits & TRIM.keystone || (M.kind !== 'plain' && win.trimBits & TRIM.surround)))) return undefined;
    const gable = S.segs;
    if (!gable) {
      let K = this.keep.get(w);
      if (!K) this.keep.set(w, (K = this.keepOut(w, M, signs, true)));
      if (K.some((k) => hit(k, R))) return undefined;
    }
    const last = row === rows - 1, room = (S.bw - win.w) / 2, plinth = !S.o && w.style.plinthH > 0.15 ? M.q.y0 + w.style.plinthH : -1e4;
    let above = last ? S.top - y2 : win.floorH - win.h - 0.2, below = Math.min(y - Math.max(plinth, win.band > 0.05 ? base + win.band : -1e4), row ? 2 : Math.max(win.sill, 0.3));
    if (S.raised) { below = Math.min(below, y - S.raised.below - 0.12); above = Math.min(above, S.raised.above - y2 - 0.2); }
    if (last && !gable) {
      const cor = M.d.style.cornice;
      if (cor > 0) above = Math.min(above, (M.d.roof.shape === 'flat' ? S.top - 0.25 : M.q.y1 - 0.05) - cor * 1.5 - y2);
      else if (M.d.roof.shape === 'flat' && M.d.style.parapet > 0) above -= 0.2;
    }
    if (gable) { const g = { segs: gable, base: -1e4 }; if (Math.min(heightOn(g, s - hw), heightOn(g, s + hw)) < (win.mode === MODE.pointed || win.mode === MODE.arched ? y2 - 0.3 : y2)) return undefined; above = Math.min(above, heightOn(g, s) - y2); }
    if (!S.o) {
      for (const [cy, ch] of M.courses) { if (cy - ch / 2 >= y2 - 0.02) above = Math.min(above, cy - ch / 2 - y2); else if (cy + ch / 2 <= y + 0.05) below = Math.min(below, y - cy - ch / 2); }
      for (const B of w.fit?.bands ?? []) if (B.depth > 0.005 && B.s0 < s && B.s1 > s) { if (B.y0 >= y2 - 0.05) above = Math.min(above, B.y0 - y2); else if (B.y1 <= y + 0.05) below = Math.min(below, y - B.y1); }
    }
    if (S.e === w.e) for (const r of w.runs) if (r.s0 < s && r.s1 > s) { if (r.hide > y || r.clear < 1) return undefined; below = Math.min(below, y - r.g1); }
    const side = Math.min(room - 0.02, Math.min(s - hw - (i === S.i0 ? S.lo : -1e9), (i === S.i1 - 1 ? S.hi : 1e9) - s - hw));
    const st = w.style, shop = st.arch === 'storefront' || st.arch === 'apartment' || /italianate|commercial/.test(this.mode);
    let dress = carvedOf(st, win.trim);
    if (!this.old && (st.trim.s === SURF.metal || (st.arch === 'house' && win.trimBits & TRIM.surround))) dress = { c: win.trim, s: st.trim.s === SURF.metal ? SURF.metal : SURF.plain };
    const pri = (w.front ? 0 : 1) + (y - this.model.base) * 0.15 - (archMode(win.mode) ? 2 : 0) - (head && (this.facts.heads.length || dressOf(win)?.head) ? 1 : 0);
    const lift = this.lifts.has(S) || (cut && !S.o && base < M.q.y0 + (st.ground?.h ?? st.floorH) - 0.1 && this.rusticated(M, w)) ? 0.04 : 0;
    return { S, i, row, pri, lite: this.lean || !this.old || y > this.model.base + 14 || !!w.arc, O: { s, y, win, bay: S.bw, wall, side: Math.max(0.02, gable ? 0.4 : side), above: Math.max(0, Math.min(above, 2)), below: Math.max(0, below), head, kind: M.kind === 'plain' ? 'plain' : M.kind === 'gothic' ? 'gothic' : shop ? 'shop' : 'classic', lift, dress, cut } };
  }

  claim(e: Edge, s: number, y: number, depth: number, signs: readonly SignSpot[] = []): boolean {
    if (!this.shared) return false;
    const fits = (S: Span) => { const w = S.win; return Math.abs(S.a + (Math.floor((s - S.a) / S.bw) + 0.5) * S.bw - s) < 0.1 && Math.abs(S.y0 + Math.floor((y - S.y0) / w.floorH) * w.floorH + w.sill + w.h / 2 - y) < 0.1; };
    const S = this.find(e, s, y, fits);
    if (!S) return false;
    const c = this.plan(S, Math.floor((s - S.a) / S.bw), Math.floor((y - S.y0) / S.win.floorH), Math.round((S.y1 - S.y0) / S.win.floorH), signs, Math.max(depth, 0.03));
    if (!c) return false;
    const n = cost(c);
    if (this.spent + n > this.budget * 2) return false;
    if (this.spent + n > this.budget) c.lite = true;
    if (!archDressed(c.O)) {
      const T = (this.trial ??= new Face(new MeshBuf(256), S.e));
      T.m.nv = T.m.ni = 0; T.on(T.m, S.e); T.lite = c.lite; T.du = T.dv = 0;
      if (!dressOpening(T, c.O)) return false;
    }
    this.spent += n;
    this.claimed.push(c);
    this.strays?.claim(c.O);
    return true;
  }
  private find(e: Edge, s: number, y: number, fits?: (S: Span) => boolean) {
    this.fit();
    const has = (S: Span) => y > S.y0 && y < S.y1 && s > S.a + S.i0 * S.bw && s < S.a + S.i1 * S.bw && (S.e === e || (Math.abs(S.e.a[0] - e.a[0]) < 1e-3 && Math.abs(S.e.a[1] - e.a[1]) < 1e-3 && S.e.nx * e.nx + S.e.nz * e.nz > 0.999));
    const ok = (S: Span) => has(S) && (!fits || fits(S));
    const S = this.last && ok(this.last) ? this.last : this.spans.find(ok);
    if (S) { S.cut = true; this.last = S; }
    return S;
  }
  pierced(e: Edge, s: number, y: number) { if (this.shared) this.find(e, s, y); }


  *finish(m: MeshBuf, signs: readonly SignSpot[], slice = Infinity): Generator<void> {
    active.delete(m);
    m.cuts = null;
    let pause = m.nv + slice;
    this.strays?.settle();
    this.fit();
    for (const M of this.masses) if (M.on) { this.rusticate(m, M, signs); this.extras(m, M, signs); if (m.nv > pause) { yield; pause = m.nv + slice; } }
    let scratch: MeshBuf | undefined;
    const flat: Cell[] = [];
    for (const S of this.spans) {
      if (S.cut || (this.shared && !S.o && !S.segs)) continue;
      const rows = Math.round((S.y1 - S.y0) / S.win.floorH);
      for (let row = 0; row < rows; row++) for (let i = S.i0; i < S.i1; i++) { const c = this.plan(S, i, row, rows, signs, 0); if (c) flat.push(c); }
    }
    flat.sort((a, b) => a.pri - b.pri);
    let spent = 0, n = 0;
    for (; n < flat.length && spent < this.budget; n++) { if (spent > this.budget * 0.5) flat[n].lite = true; spent += cost(flat[n]); }
    flat.length = n;
    const todo = this.claimed.concat(flat);
    const F = new Face(m, edgeAB([0, 0], [1, 0])), end = m.ni;
    const marks = new Map<Span, Uint8Array>();
    for (const c of todo) {
      if (m.nv > pause) { yield; pause = m.nv + slice; }
      const { S, O } = c, A: Arc | undefined = S.wall.arc?.wall === S.wall ? S.wall.arc : undefined;
      let dst = m;
      if (A) { dst = scratch ??= new MeshBuf(1024); dst.nv = dst.ni = 0; }
      F.on(dst, S.e); F.gr = S.o ? 0 : this.masses[S.mass].gr; F.du = F.dv = 0; F.lite = c.lite;
      this.strays?.begin();
      const mark = dressOpening(F, O);
      if (!A) this.strays?.laid(O, S.e);
      if (O.head.includes('I') && S.win.mode === MODE.arched) {
        const win = S.win, grp = Math.max(1, win.group), lw = win.w / grp / 2 - (grp > 1 ? 0.12 : 0), sp = O.y + win.h / 2 + archOf(win, lw).sp, x = win.w / 2 - (grp > 1 ? 0.12 : 0);
        F.paint(O.dress);
        for (const [a, b] of [[O.s - S.bw / 2, O.s - x], [O.s + x, O.s + S.bw / 2]]) F.run(a, b, courseProfile('plain', sp - 0.08, 0.16, 0.06), 0);
      }
      if (A) { bend(A, dst, m); continue; }
      if (mark && !O.cut) {
        const W = S.i1 - S.i0;
        let b = marks.get(S);
        if (!b) marks.set(S, (b = new Uint8Array(W * Math.round((S.y1 - S.y0) / S.win.floorH))));
        b[c.row * W + c.i - S.i0] = mark;
      }
    }
    const ease = !this.shared && brickwork.level > 1 && this.skin.size > 0;
    if (marks.size || ease) {
      const list = marks.size ? sheets(m, this.from, end, true) : [];
      for (const [S, b] of marks) { const G = { e: S.e, a: S.a, bw: S.bw, i0: S.i0, i1: S.i1, y0: S.y0, fh: S.win.floorH, rows: b.length / (S.i1 - S.i0) }; markGrid(m, list, G, b); if (S.segs) markClipped(m, this.from, end, G, b); }
      if (ease) this.corners(m);
    }
    if (this.framing) yield* this.framing.draw(m, this.from, signs, this.shared && !this.lean, slice !== Infinity);
    m.style = 0; m.bay = 0;
  }

  private corners(m: MeshBuf) {
    for (const { q, d } of this.masses) {
      if (!q.grounded || d.style.win.mode === MODE.curtain) continue;
      const ws = d.walls.filter((w) => !w.ring), got = new Map<Wall, Sheet[]>(), wins = new Map<number, Win>();
      for (const [st, ids] of d.ids) [st.win, st.ground?.win, st.top?.win].forEach((win, k) => { if (win && ids[k]) wins.set(ids[k], win); });
      const clear = (sh: Sheet) => {
        if (!sh.id) return durable(sh.s) || sh.y1 < q.y0 + 0.01 ? Infinity : 0;
        const win = wins.get(Math.floor(sh.id));
        return win && durable(sh.s) && (win.mode <= MODE.pointed || win.mode === MODE.round) && !(win.band > 0.01) ? (sh.bay - win.w) / 2 - 0.1 : 0;
      };
      const of = (w: Wall) => {
        let l = got.get(w);
        if (!l) { const r = this.skin.get(w)!; got.set(w, (l = sheets(m, r[0], r[1]))); }
        return l;
      };
      const W = 0.05;
      const open = (w: Wall, last: boolean) => {
        const r = w.runs[last ? w.runs.length - 1 : 0], k = this.skin.get(w), end = last ? w.e.len : 0, by = (s0: number, s1: number) => s0 < end + 0.3 && s1 > end - 0.3;
        return !!k && k[1] > k[0] && !!r && !w.arc && r.hide === -Infinity && r.clear > 1 && !w.taken.some(([s, t]) => by(s, t))
          && !w.fit?.cuts.some((c) => (!c.coat || c.blank) && by(c.s0, c.s1)) && !w.fit?.panels.some((p) => by(p.s0, p.s1)) && !w.fit?.bows.some((p) => by(p.s0, p.s1));
      };
      const gr = ground(this.model, q);
      ws.forEach((a, i) => {
        const b = ws[(i + 1) % ws.length];
        if (a.e.len < 1 || b.e.len < 1 || a.e.nx * b.e.nx + a.e.nz * b.e.nz > 0.7 || !isConvex(a.e, b.e) || !open(a, true) || !open(b, false)) return;
        easeCorner(m, of(a), of(b), a.e, b.e, Math.max(q.y0, Math.min(a.runs[a.runs.length - 1].g0, b.runs[0].g0)), q.y1 - 0.01, W, clear, gr);
      });
    }
  }

  private headAt(S: Span, base: number) {
    if (!this.facts.heads.length) return '';
    const M = this.masses[S.mass], st = S.wall.style, H = this.model.height || 1;
    const fh = st.floors ? st.floorH : st.ground?.win.floorH ?? st.floorH;
    const mid = base + Math.min(S.raised ? fh : S.win.floorH, fh * 1.5) / 2, lowest = this.model.base + Math.max(2.6, st.ground?.win.floorH ?? fh);
    const highest = Math.max(M.q.y1, this.model.base + H * 0.8) - Math.max(fh, 2.6) * 0.95;
    const isLow = mid < lowest, isTop = !isLow && mid > highest;
    const dir = compassOf(S.wall.e.nx, S.wall.e.nz);
    let out = '';
    for (const h of this.facts.heads) {
      if (h.sides[0] !== '*' && !h.sides.includes(dir)) continue;
      const ok = h.tier === 'a' || (h.tier === 'l' && isLow) || (h.tier === 'u' && !isLow) || (h.tier === 't' && isTop) || (h.tier === 'm' && !isLow && !isTop);
      if (ok) out += h.head;
    }
    return out;
  }

  private fit() {
    if (this.fittedUp) return;
    this.fittedUp = true;
    this.masses.forEach((M, mi) => this.fitted(M, mi));
  }

  private fitted(M: MassInfo, mi: number) {
    if (M.d.style.arch === 'canopy') return;
    const ok = (win: Win | undefined) => !!win?.mode && (win.mode <= MODE.pointed || win.mode === MODE.round) && (this.old || !this.shared);
    const off = (e: Edge, o: number) => edgeAB(pt2(e, 0, o), pt2(e, e.len, o));
    const push = (wall: Wall, L: Lights, rows: number, e: Edge, surf: Surf, o: number, lo: number, hi: number, top: number, segs?: Seg[]) => {
      if (L.id && !L.fill && !this.carved?.(L.win) && ok(L.win) && (this.old || isMasonry(surf.s))) this.spans.push({ e, wall, mass: mi, win: L.win, bw: L.bw, a: L.a, i0: 0, i1: L.n, n: L.n, y0: L.y, y1: L.y + rows * L.win.floorH, surf, lo, hi, top, segs, o, guess: false });
    };
    for (const w of M.d.walls) {
      const fit = w.fit;
      if (!fit || w.arc) continue;
      for (const p of fit.panels) {
        if (!p.win || !p.id || !ok(p.win) || this.carved?.(p.win) || p.glass !== undefined) continue;
        const deep = Math.abs(p.depth) > 0.01, top = Math.min(p.y1, p.base + p.rows * p.win.floorH);
        let holes = p.holes;
        if (!deep) { const i = fit.cuts.findIndex((c) => c.s0 === p.s0 && c.s1 === p.s1 && c.y1 === (p.loft?.from ?? p.y1) && !c.coat); holes = i < 0 ? undefined : fit.cuts.slice(i + 1); }
        const wallTop = M.q.y1 + (M.d.roof.shape === 'flat' ? M.d.style.parapet : 0);
        this.spans.push({ e: deep ? off(w.e, p.depth) : w.e, wall: w, mass: mi, win: p.win, bw: p.bw, a: p.a, i0: 0, i1: p.n, n: p.n, y0: p.base, y1: top, surf: p.wall, holes, lo: deep ? p.s0 : 0, hi: deep ? p.s1 : w.e.len, top: deep || p.loft ? p.y1 : wallTop, o: deep ? p.depth : 0, segs: p.loft?.segs, guess: false });
      }
      for (const B of fit.bows) {
        const pts = B.outline.map(([s, o]) => pt2(w.e, s, o));
        for (let i = 1; i < pts.length; i++) { const L = B.faces[i - 1], e = edgeAB(pts[i - 1], pts[i]); if (L) push(w, L, B.rows, e, B.surf, B.depth, 0, e.len, B.y1 - 0.05); }
      }
    }
    for (const G of M.d.gables ?? []) {
      if (!G.lights || G.timber !== undefined) continue;
      const w = M.d.walls.find((x) => x.e.nx * G.end.e.nx + x.e.nz * G.end.e.nz > 0.95) ?? M.d.walls[0];
      if (w) push(w, G.lights, 1, off(G.end.e, 0.03), G.surf ?? M.d.style.top?.wall ?? M.d.style.wall, 0.03, G.end.s0, G.end.s1, G.end.top, G.end.segs);
    }
  }

  private keepOut(w: Wall, M: MassInfo, signs: readonly SignSpot[], light: boolean): Rect[] {
    const e = w.e, out: Rect[] = takenOn(this.model.cover, e).map((t) => ({ s0: t.a, s1: t.b, y0: t.lo, y1: t.hi }));
    for (const g of signs) {
      if (g.nx * e.nx + g.nz * e.nz < 0.9) continue;
      const dx = g.p[0] - e.a[0], dz = g.p[2] - e.a[1], o = dx * e.nx + dz * e.nz, s = dx * e.tx + dz * e.tz;
      if (o > -0.3 && o < 0.45 && s > -g.w && s < e.len + g.w) out.push({ s0: s - g.w / 2 - 0.05, s1: s + g.w / 2 + 0.05, y0: g.p[1] - g.h / 2 - 0.05, y1: g.p[1] + g.h / 2 + 0.05 });
    }
    for (const b of w.fit?.balconies ?? []) if (b.kind !== 'balcony' || !light) out.push({ s0: b.s0, s1: b.s1, y0: b.y - 0.1, y1: b.y + b.h });
    for (const [a, b] of w.taken) out.push({ s0: a, s1: b, y0: -1e4, y1: M.q.y0 + (w.style.ground?.h ?? w.style.floorH) + 0.1 });
    for (const o of this.model.doors ?? []) {
      if (o.wall !== w && !(w.arc && o.wall.arc === w.arc)) continue;
      const y = o.ground + o.rise + o.h, big = o.kind === 'portico' || o.kind === 'porch';
      const hw = big ? Math.max(o.w, o.span) / 2 + 0.4 : o.kind === 'surround' || o.kind === 'arch' ? o.w / 2 + 1.15 : o.kind === 'vestibule' ? o.w / 2 + 0.7 : o.w / 2 + (light ? 0.45 : 0.75);
      const up = o.kind === 'arch' ? y + o.w / 2 + 0.65 : o.kind === 'surround' ? y + 1.5 + (o.w + 1.4) * 0.22 : big ? y + (o.cols ? Math.max(0.5, o.cols.h - o.h) : 1.2) + 1.3 : o.kind === 'canopy' || o.kind === 'awning' ? y + 1.3 : y + 0.35;
      out.push({ s0: o.s - hw, s1: o.s + hw, y0: -1e4, y1: up });
    }
    if (!light) for (const k of this.model.columns ?? []) if (k.wall === w && k.out < 1) for (const s of k.at) out.push({ s0: s - k.r - 0.1, s1: s + k.r + 0.1, y0: -1e4, y1: k.y0 + k.h });
    for (const b of w.fit?.bows ?? []) out.push({ s0: b.s0, s1: b.s1, y0: b.y0, y1: b.y1 });
    return out;
  }

  private rusticated(M: MassInfo, w: Wall) {
    const rec = this.has('r'), g = w.style.ground;
    if (!M.on || !M.q.grounded || w.arc || w.ring || (!rec && !(this.generic && M.kind === 'classic' && g))) return false;
    const z = g ?? { wall: w.style.wall, win: w.style.win, frontOnly: false }, s = z.wall.s;
    if (z.frontOnly || z.win.mode === MODE.store || z.win.mode === MODE.curtain || z.win.mode === MODE.ribbon) return false;
    return isStone(s) || (rec && (s === SURF.concrete_precast || s === SURF.concrete || s === SURF.dressed));
  }

  private rusticate(m: MeshBuf, M: MassInfo, signs: readonly SignSpot[]) {
    const rec = this.has('r'), { q, d } = M;
    if (!q.grounded || !d.walls.some((w) => this.rusticated(M, w))) return;
    const F = new Face(m, d.walls[0].e), D = 0.04, mi = this.masses.indexOf(M);
    for (const w of d.walls) {
      if (!this.rusticated(M, w)) continue;
      const st = w.style, z = st.ground ?? { wall: st.wall, h: st.floorH };
      const mine = this.spans.filter((S) => S.mass === mi && S.wall === w && Math.abs(S.o) < 0.001 && S.y0 < q.y0 + z.h - 0.1);
      let y1 = q.y0 + Math.min(z.h, rec ? 9 : 7);
      for (const [cy, ch] of M.courses) if (Math.abs(cy - y1) < 1.2) y1 = Math.min(y1, cy - ch / 2);
      for (const B of w.fit?.bands ?? []) if (B.depth > 0 && B.y0 > q.y0 + 2 && B.y0 < y1 + 0.5) y1 = Math.min(y1, B.y0);
      const y0 = q.y0 + (st.plinthH > 0.15 && !w.taken.length ? st.plinthH : 0);
      if (y1 - y0 < 1.2) continue;
      const n = Math.max(3, Math.round((y1 - y0) / 0.42)), h = (y1 - y0) / n, gap = 0.035;
      const bare = this.keepOut(w, M, signs, false);
      for (const c of w.fit?.cuts ?? []) if (!c.coat || c.blank || c.coat.s !== z.wall.s) bare.push(c);
      for (const S of mine) {
        this.lifts.add(S);
        const win = S.win, rows = Math.round((S.y1 - S.y0) / win.floorH), hw = win.w / 2 - (win.group > 1 ? 0.12 : 0);
        for (let i = S.i0; i < S.i1; i++) for (let r = 0; r < rows; r++) {
          const c = S.a + (i + 0.5) * S.bw, y = S.y0 + r * win.floorH + win.sill;
          if (win.mode === MODE.arched && win.group <= 1) {
            const A = archOf(win, hw), cy = y + win.h / 2;
            bare.push({ s0: c - hw, s1: c + hw, y0: y - 0.1, y1: cy + A.sp });
            for (let k = 0; k < 6; k++) { const p = A.at((k / 6) * 0.5).a, t = A.at(((k + 1) / 6) * 0.5).a; bare.push({ s0: c + p[0], s1: c - p[0], y0: cy + p[1] - 0.01, y1: cy + t[1] }); }
          } else bare.push({ s0: c - hw, s1: c + hw, y0: y - 0.1, y1: y + win.h });
        }
      }
      F.on(m, w.e); F.gr = M.gr; F.lite = this.lean;
      const surf: Surf = { c: z.wall.c, s: isLimestone(z.wall.s) ? SURF.dressed : z.wall.s };
      for (const r of w.runs) {
        if (r.hide > q.y0 || r.clear < 1.5) continue;
        for (let k = 0; k < n; k++) {
          const a = y0 + k * h, b = a + h, open = union(bare.filter((o) => o.s0 < r.s1 && o.s1 > r.s0 && o.y0 < b - 0.04 && o.y1 > a + 0.04).map((o): [number, number] => [o.s0, o.s1]), 0.12);
          for (const [p, t] of outside(r.s0, r.s1, open)) {
            if (t - p < 0.08) continue;
            const v = hash(p, a, w.i);
            if (F.lite || t - p < 0.7) { F.paint(surf, 0, 0.97 + v * 0.05); F.du = 0; } else orn.jointed(F, surf, p - (k % 2) * 0.6, t - p, 1.2);
            const x0 = p - (p < 0.01 ? D : 0), x1 = t + (t > w.e.len - 0.01 ? D : 0);
            F.run(x0, x1, [[0, a], [D, a + gap * 0.8], [D, b - gap * 0.8], [0, b]], (x0 < p ? 0 : 1) | (x1 > t ? 0 : 2));
          }
        }
      }
    }
    F.m.style = 0;
  }

  private extras(m: MeshBuf, M: MassInfo, signs: readonly SignSpot[]) {
    const { q, d } = M, mi = this.masses.indexOf(M), st = d.style, F = new Face(m, d.walls[0].e);
    F.gr = M.gr;
    if (st.cornice <= 0 && !d.roof.slab && this.corbelled(M) && q.y1 - q.y0 > 3) {
      const y = d.roof.shape === 'flat' ? q.y1 + st.parapet - (st.parapet > 0 ? 0.18 : 0.25) : q.y1 - 0.1;
      for (const w of d.walls) for (const r of w.runs) if (!w.ring && !w.arc && r.hide < y && (w.front || r.street || st.arch !== 'storefront') && !w.fit?.crests.length && !w.fit?.crossings.length) {
        const room = this.roomUnder(w.style, q, y), wall = w.style.top?.wall ?? w.style.wall;
        if (room > 0.3 && isBrick(wall.s)) orn.corbels(m, w.e, r.s0 + 0.1, r.s1 - 0.1, y, wall, this.has('a'), room, !this.lean && r.s1 - r.s0 < 50);
      }
    }
    const mine = this.spans.filter((S) => S.mass === mi && !S.o && d.walls.includes(S.wall));
    if (this.has('u') && q.grounded && !st.feat.has('piers') && !st.feat.has('pilasters')) for (const S of mine) {
      const w = S.wall, win = S.win;
      if (S.y0 > q.y0 + 0.5 || S.i1 - S.i0 < 2 || w.ring || w.front || !isMasonry(S.surf.s)) continue;
      if ((this.model.columns ?? []).some((k) => k.wall === w)) continue;
      const r = w.runs.find((x) => x.s0 <= S.a + 0.01 && x.s1 >= S.a + S.bw - 0.01);
      if (!r || r.clear < 2.5) continue;
      const hw = Math.min(0.4, (S.bw - win.w) / 2 - 0.3);
      if (hw < 0.2) continue;
      const K = this.keepOut(w, M, signs, false), top = Math.min(S.y1, q.y1 - st.cornice * 1.5 - 0.1, S.y0 + Math.round((S.y1 - S.y0) / win.floorH - 1) * win.floorH + win.sill + win.h + 0.3);
      F.on(m, w.e);
      for (let i = S.i0 + 1; i < S.i1; i++) {
        const s = S.a + i * S.bw, R = { s0: s - hw, s1: s + hw, y0: q.y0, y1: top };
        if (top - q.y0 < 3 || K.some((k) => hit(k, R)) || w.fit?.cuts.some((c) => (!c.coat || c.blank) && hit(c, R))) continue;
        orn.buttress(F, s, hw, Math.min(q.y0, r.g0) - 0.6, top, top - q.y0 > 6 ? 0.45 : 0.35, S.surf, carvedOf(w.style));
      }
    }
    const round = this.has('o');
    if (round || this.has('v')) for (const S of mine) {
      const w = S.wall;
      if (!w.front || w.ring) continue;
      const win = S.win, y2 = S.y1 - win.floorH + win.sill + win.h, ceil = (d.roof.shape === 'flat' ? q.y1 + st.parapet - 0.25 : q.y1) - st.cornice * 1.5;
      if (S.y1 < q.y1 - 3) continue;
      const gapW = (S.bw - win.w) / 2, inGap = ceil - y2 < (round ? 1.1 : 0.7), R = inGap ? Math.min(0.3, gapW - 0.25) : Math.min(0.4, (ceil - y2) * 0.3);
      if (R < 0.14) continue;
      F.on(m, w.e);
      const K = this.keepOut(w, M, signs, true);
      for (let i = S.i0 + (inGap ? 1 : 0); i < S.i1; i++) {
        const s = S.a + (i + (inGap ? 0 : 0.5)) * S.bw, y = inGap ? y2 - 0.3 : (y2 + ceil) / 2 + 0.1;
        if (!K.some((k) => hit(k, { s0: s - R, s1: s + R, y0: y - R, y1: y + R }))) (round ? orn.medallion : orn.diamond)(F, s, y, round ? R : Math.min(R, 0.22), carvedOf(w.style));
      }
    }
    if (this.has('O') && this.model.front) {
      const fr = this.model.front, G = gablesOf(d.roof).filter((g) => g.e.nx * fr[0] + g.e.nz * fr[1] > 0.8 && g.top - g.base > 1.8 && !d.gables?.some((o) => o.end.e === g.e && (o.lights || o.timber !== undefined))).sort((a, b) => (b.top - b.base) - (a.top - a.base))[0];
      if (G && !d.walls.some((w) => w.fit?.panels.some((p) => p.loft))) { F.on(m, G.e); orn.medallion(F, G.apex, G.base + (G.top - G.base) * 0.36, Math.min(0.55, (G.top - G.base) * 0.2), carvedOf(st)); }
    }
    m.style = 0;
  }
}

const archDressed = (o: Opening) => o.win.mode === MODE.arched || o.win.mode === MODE.pointed;
const cost = ({ O, lite }: Cell) => (archMode(O.win.mode) ? (lite ? 60 : 180) * Math.max(1, O.win.group) : O.head.includes('o') ? 500 : lite ? 24 : 50 + (O.win.trimBits & TRIM.surround || O.head.includes('e') ? 40 : 0));

function dentilStrip(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, d: number, surf: Surf, rich: boolean) {
  const f = orn.faceOn(m, e), n = Math.max(2, Math.round((b - a) / 0.22)), step = (b - a) / n;
  if (rich) { f.paint(surf, 0, 0.96); for (let i = 0; i < n; i++) { const s = a + (i + 0.5) * step; f.slab(s - 0.06, s + 0.06, y0, y1, d, NO.top, d * 0.4); } return; }
  f.paint(surf, joints(JOINT.dentil, step)); f.du = -a; f.dv = -y0; f.front(a, b, y0, y1, d * 0.6);
}
