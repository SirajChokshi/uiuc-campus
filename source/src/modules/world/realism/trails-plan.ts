import { securityLook } from './trails-security.ts';
import type { Bounds, XZ } from '../../../core/data.ts';
import { cagesOf, type Cage } from './trails-cages.ts';
import { zoneBox, type Zone } from '../areas.ts';
import type { Model } from '../model.ts';
import type { Barrier } from '../props.ts';
import { L, surf } from '../surfaces.ts';
import { Grid, bbox, chunkId, clamp, dist, edgeDist, inPoly, obbPt, push, segDist, type OBB } from '../util.ts';
import { gameLayout, type GameLayout } from './trails-games.ts';
import { golfOf, type GolfShape } from './trails-golf.ts';
import { hubFences } from './trails-hub.ts';
import { moundOf, type Mound } from './trails-infield.ts';
import { GONE, KNOWN, REGIONS, type Look } from './trails-known.ts';
import { S, SURF, type SurfId } from './trails-mesh.ts';
import { matchDrawnHeight } from '../nfence/fence-height.ts';

export type Game = 'soccer' | 'hockey' | 'rugby' | 'football' | 'flag' | 'tennis' | 'pickleball' | 'basketball' | 'volley' | 'diamond' | 'oval' | 'runway' | 'pit' | 'circle' | 'sector' | 'wade' | 'four' | 'plain';

export interface Field {
  z: Zone; o: OBB; game: Game; look: Look;
  surf: number; color: number; inner: number; line: number; accent: number;
  wear: number; mow: number; natural: boolean;
  rank: number;
  bank?: Bank;
  diamond?: Diamond;
  play?: GameLayout;
  under: boolean;
  b: Bounds;
}
export interface Bank { o: OBB; ring: XZ[]; fields: Field[]; surf: number; color: number; fenced: boolean; look: Look }
export interface Diamond { home: XZ; dx: number; dz: number; base: number; reach: number; skinned: boolean; mound: boolean; foul: [number, number]; pro: boolean }

export interface FenceLook { style: 'link' | 'club' | 'pad' | 'backstop' | 'farm' | 'security'; color: number; screen?: number; h: number;   side: number }

const DEF: Record<number, [SurfId, number]> = {
  [L.grass]: ['grass', 0x4f6b2e], [L.turf]: ['turf', 0x41692f], [L.court]: ['court', 0x4f7a58], [L.track]: ['track', 0x9a4a3a],
  [L.dirt]: ['clay', 0xa27a58], [L.sand]: ['sand', 0xbba584], [L.asphalt]: ['asphalt', 0x666664], [L.concrete]: ['concrete', 0xa6a196], [L.sidewalk]: ['concrete', 0xa6a196],
  [L.gravel]: ['gravel', 0xa39d92], [L.wood]: ['wood', 0x7b6650],
};
const DEFCOL: Record<string, number> = Object.fromEntries(Object.values(DEF));
const KEY: Record<string, string> = { grass: 'grass', turf: 'artificial_turf', court: 'asphalt', track: 'asphalt', clay: 'dirt', sand: 'sand', asphalt: 'asphalt', concrete: 'concrete', gravel: 'gravel', wood: 'wood' };

const GAMES: Record<string, Game> = {
  soccer: 'soccer', lacrosse: 'soccer', ultimate: 'soccer', futsal: 'soccer', field_hockey: 'hockey', rugby: 'rugby', rugby_union: 'rugby', rugby_league: 'rugby',
  american_football: 'football', canadian_football: 'football', flag_football: 'flag', tennis: 'tennis', pickleball: 'pickleball', basketball: 'basketball',
  volleyball: 'volley', beachvolleyball: 'volley', baseball: 'diamond', softball: 'diamond', four_square: 'four', foursquare: 'four',
};
export const SIZE: Partial<Record<Game, [number, number]>> = { tennis: [11.885, 5.485], pickleball: [6.705, 3.05], basketball: [12.8, 7.62], volley: [8, 4] };

function lookOf(z: Zone, o: OBB): Look {
  if (GONE.includes(z.a.id)) return { plain: true };
  for (const k of KNOWN) if (k.id === z.a.id && inPoly(z.poly, k.at[0], k.at[1])) return k.look;
  return REGIONS.find((r) => r.sport === z.sport && o.cx > r.box[0] && o.cz > r.box[1] && o.cx < r.box[2] && o.cz < r.box[3])?.look ?? {};
}

const takes = (z: Zone) => !z.water && !z.patch && !z.a.landmark && (z.a.kind === 'pitch' || z.a.kind === 'track' || (z.a.kind === 'grass' && z.sport === 'tennis'));

function gameOf(z: Zone, o: OBB, look: Look): Game {
  if (look.plain) return 'plain';
  const fillK = z.size / (o.hl * o.hw * 4);
  if (z.a.kind === 'grass') return 'plain';
  if (z.a.kind === 'track') {
    if ((o.hl > 55 || (z.size > 1500 && o.hw > 20)) && o.hw > 20) return 'oval';
    return o.hw < 2.5 && o.hl > o.hw * 4 ? 'runway' : 'wade';
  }
  if (z.sport === 'athletics' || z.sport === 'running' || /jump|throw|shot_put|discus/.test(z.sport)) {
    if (z.s.layer === L.sand) return 'pit';
    if (z.s.layer === L.track) return o.hw < 2.5 ? 'runway' : 'wade';
    if (fillK < 0.68 && o.hl > 8) return 'sector';
    if (z.size < 220 && (z.hard || look.base === 'track')) return 'circle';
    return 'plain';
  }
  const g = GAMES[z.sport];
  if (g) return g;
  if ((!z.sport || z.sport === 'multi') && fillK > 0.8) return o.hl > 35 ? 'soccer' : o.hl > 12 && z.hard ? 'basketball' : 'plain';
  return 'plain';
}

const plans = new WeakMap<Model, Plan>();
export const planOf = (M: Model) => plans.get(M);

export class Plan {
  fields: Field[] = [];
  mounds: Mound[] = [];
  golf: GolfShape[] = [];
  cages: Cage[] = [];
  byZone = new Map<Zone, Field>();
  banks: Bank[] = [];
  fences = new Map<Barrier, FenceLook>();
  M: Model;
  level: number;

  constructor(M: Model, level: number) { this.M = M; this.level = level; }

  static make(M: Model, level: number) {
    let p = plans.get(M);
    if (!p) { p = new Plan(M, level); plans.set(M, p); p.layout(); p.golf = golfOf(M); p.cages = cagesOf(M); }
    p.prune();
    return p;
  }
  private owner = new Map<Barrier, Field[]>();
  private prune() {
    for (const f of this.fields) if (f.z.bare) this.byZone.delete(f.z);
    this.fields = this.fields.filter((f) => !f.z.bare);
    this.mounds = this.fields.flatMap((f) => (f.diamond ? (moundOf(f.diamond) ?? []) : []));
    this.banks = this.banks.filter((b) => {
      if (b.fields.every((f) => !f.z.bare)) return true;
      for (const f of b.fields) { f.bank = undefined; f.b = { ...f.z.b }; }
      return false;
    });
    for (const [b, fs] of this.owner) if (fs.some((f) => f.z.bare)) b.off = true;
  }

  private layout() {
    const M = this.M;
    const roofs = M.input.buildings.filter((b) => b.polygon?.[0]?.length >= 3);
    const rb = roofs.map((b) => ({ p: b.polygon, b: bbox(b.polygon[0]) }));
    for (const z of M.zones.list) {
      if (!takes(z)) continue;
      let o = zoneBox(z);
      const look = lookOf(z, o);
      if (z.a.kind === 'grass' && !look.base) continue;
      if (rb.some((r) => o.cx > r.b.minX && o.cx < r.b.maxX && o.cz > r.b.minZ && o.cz < r.b.maxZ && inPoly(r.p, o.cx, o.cz))) continue;
      const game = gameOf(z, o, look);
      const play = game === 'basketball' || (game === 'football' && !look.fields) ? (gameLayout(z.a) ?? undefined) : undefined;
      if (play) o = play.o;
      let [s, col] = DEF[z.s.layer] ?? ['grass', 0x4f6b2e];
      if (z.s.layer === L.turf && z.s.key !== 'artificial_turf' && z.a.tags?.surface !== 'turf') { s = 'grass'; col = DEFCOL.grass; }
      if (look.base) { s = look.base; col = DEFCOL[s]; }
      let inner = 0x3f658f, accent = 0x9a5140, line = 0xe8e6de;
      if (game === 'basketball') { if (s === 'court') { s = 'asphalt'; col = 0x807e7a; } inner = 0; accent = 0; }
      if (game === 'pickleball') { col = 0x6f8794; }
      if (game === 'football' && s === 'turf') accent = 0x7a4a2c;
      else if (game !== 'basketball' && game !== 'tennis' && game !== 'pickleball') accent = look.accent ?? 0;
      if (game === 'volley') line = 0x2f4f9a;
      if (game === 'flag') line = 0xd8b84a;
      if (game === 'hockey') line = 0xd8b84a;
      if (s === 'turf') col = 0x3f6a36;
      const f: Field = {
        z, o, game, look, play, surf: S[s], color: look.color ?? look.outer ?? col, inner: look.inner ?? inner, line: look.line ?? line, accent: look.accent ?? accent,
        wear: look.wear ?? (s === 'turf' ? 0.15 : game === 'basketball' || game === 'oval' ? 0.6 : 0.4), mow: look.mow ?? (s === 'grass' || s === 'turf' ? 1 : 0),
        natural: s === 'grass', rank: 0, under: false, b: { ...z.b },
      };
      if (look.outer && look.inner) f.surf = S.court;
      if (game === 'sector' || game === 'circle' || game === 'plain') f.mow = 0;
      const kind = SURF[f.surf];
      if (look.base) z.s = kind === 'grass' ? surf('grass') : surf(kind === 'turf' ? 'turf' : kind === 'clay' ? 'dirt' : kind === 'gravel' ? 'gravel' : kind === 'sand' ? 'sand' : kind === 'concrete' ? 'concrete' : kind === 'court' ? 'court' : kind === 'track' ? 'track' : 'asphalt', KEY[kind], z.s.tint);
      this.fields.push(f); this.byZone.set(z, f);
    }
    for (const f of this.fields) {
      if (f.game === 'hockey' || f.game === 'soccer' || f.game === 'flag') {
        let hard = 0;
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
          const [x, y] = obbPt(f.o, i * f.o.hl * 0.5, j * f.o.hw * 0.5);
          if (this.near(x, y).some((q) => q !== f && q.game === 'basketball' && inPoly(q.z.poly, x, y))) hard++;
        }
        if (hard >= 5) { f.under = true; f.line = 0xd8c070; }
      }
      if (f.game === 'diamond') f.diamond = diamondOf(f);
      if ((f.game === 'runway' || f.game === 'wade') && !f.look.color) { const host = this.fields.find((q) => q.game === 'oval' && q.look.color && overlap(q.z.b, f.z.b)); if (host) { f.color = host.color; f.wear = host.wear; } }
    }
    const order = (f: Field) => (f.z.a.kind === 'grass' ? 0 : f.natural || f.surf === S.turf ? 10 : 20) + (f.game === 'oval' ? 0 : 1);
    [...this.fields].sort((a, b) => order(a) - order(b) || b.z.size - a.z.size).forEach((f, i, all) => {
      let r = 0;
      for (const g of all.slice(0, i)) if (overlap(g.z.b, f.z.b)) r = Math.max(r, g.rank + 1);
      f.rank = Math.min(r, 3);
    });
    this.layBanks();
    this.layFences();
  }
  near(x: number, y: number) { const out: Field[] = []; for (const z of this.M.zones.grid.at(x, y)) { const f = this.byZone.get(z); if (f) out.push(f); } return out; }

  private layBanks() {
    const M = this.M, todo = this.fields.filter((f) => {
      if (f.game !== 'tennis' && f.game !== 'pickleball' && f.game !== 'volley' && !(f.game === 'basketball' && f.look.apron)) return false;
      const [l, w] = SIZE[f.game]!;
      return f.o.hl - l < 3.2 && f.o.hw - w < 2.4 && f.o.hl > l * 0.7 && f.surf !== S.grass;
    });
    const left = new Set(todo);
    const gapIn = (a: OBB, b: OBB) => {
      const du = (b.cx - a.cx) * a.ux + (b.cz - a.cz) * a.uz, dv = -(b.cx - a.cx) * a.uz + (b.cz - a.cz) * a.ux;
      return [Math.abs(du) - a.hl - b.hl, Math.abs(dv) - a.hw - b.hw];
    };
    const split = (a: OBB, b: OBB, gu: number, gv: number) => {
      const endwise = gu > gv;
      if (endwise ? gu < 2.5 : gv < 6) return false;
      return [0.4, 0.5, 0.6].some((t) => M.g.near(a.cx + (b.cx - a.cx) * t, a.cz + (b.cz - a.cz) * t, 3, (e) => !e.hidden).some((h) => {
        const along = Math.abs(h.dx * a.ux + h.dz * a.uz);
        return h.d < h.e.hw && (endwise ? along < 0.6 : along > 0.8);
      }));
    };
    for (const f of todo) {
      if (!left.delete(f)) continue;
      const join = f.look.join ?? (f.game === 'volley' ? 10 : 8), group = [f];
      for (let i = 0; i < group.length; i++) for (const g of left) {
        if (g.game !== f.game || g.look !== f.look && (g.look.apron || f.look.apron) || Math.abs(g.o.ux * f.o.ux + g.o.uz * f.o.uz) < 0.98) continue;
        const [a, b] = gapIn(group[i].o, g.o);
        if (a < join && b < join && !split(group[i].o, g.o, a, b)) { left.delete(g); group.push(g); }
      }
      const { ux, uz } = f.o;
      const toU = (x: number, z: number) => x * ux + z * uz, toV = (x: number, z: number) => -x * uz + z * ux;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const g of group) for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [x, z] = obbPt(g.o, a * g.o.hl, b * g.o.hw); u0 = Math.min(u0, toU(x, z)); u1 = Math.max(u1, toU(x, z)); v0 = Math.min(v0, toV(x, z)); v1 = Math.max(v1, toV(x, z)); }
      const W = (u: number, v: number): XZ => [u * ux - v * uz, u * uz + v * ux];
      const [back, side] = f.look.apron ?? (f.game === 'tennis' ? [5.5, 3.2] : f.game === 'pickleball' ? [2.6, 1.8] : [2.2, 2.2]);
      const mine = new Set(group.map((g) => g.z));
      const stops = (p: XZ, from: XZ) => {
        if (M.L.onRoad(p[0], p[1], 0.6) || M.L.band(p[0], p[1]) || M.F.inBuilding(p[0], p[1], 0.4)) return true;
        const q = M.zones.at(p[0], p[1]);
        if (q && !mine.has(q) && (q.water || q.hard || q.a.kind === 'pitch' || q.a.kind === 'track' || q.patch || q.a.kind === 'garden')) return true;
        if (this.fenceHits(from, p)) return true;
        return M.g.near(p[0], p[1], 4, (e) => e.cls === 'walk' && !e.hidden).some((h) => h.d < h.e.hw && !inside(h.x, h.z));
      };
      const inside = (x: number, z: number) => { const u = toU(x, z), v = toV(x, z); return u > u0 - 0.5 && u < u1 + 0.5 && v > v0 - 0.5 && v < v1 + 0.5; };
      const grow = (axis: 0 | 1, sg: number, want: number) => {
        const n = Math.max(3, Math.round(((axis ? u1 - u0 : v1 - v0)) / 3));
        const at = (k: number, d: number) => (axis ? W(u0 + ((u1 - u0) * (k + 0.5)) / n, (sg > 0 ? v1 : v0) + sg * d) : W((sg > 0 ? u1 : u0) + sg * d, v0 + ((v1 - v0) * (k + 0.5)) / n));
        for (let d = 0.5; d <= want + 0.01; d += 0.5) {
          let hits = 0, hard = 0;
          for (let k = 0; k < n; k++) {
            const p = at(k, d);
            if (this.fenceHits(at(k, d - 0.5), p) || M.F.inBuilding(p[0], p[1], 0.3)) hard++;
            if (stops(p, at(k, d - 0.5))) hits++;
          }
          if (hard >= Math.max(1, n * 0.3) || hits > n * 0.45) return Math.max(0.3, d - 0.6);
        }
        return want;
      };
      const a0 = grow(0, -1, back), a1 = grow(0, 1, back), b0 = grow(1, -1, side), b1 = grow(1, 1, side);
      u0 -= a0; u1 += a1; v0 -= b0; v1 += b1;
      const [cx, cz] = W((u0 + u1) / 2, (v0 + v1) / 2);
      const o: OBB = { cx, cz, ux, uz, hl: (u1 - u0) / 2, hw: (v1 - v0) / 2 };
      const bank: Bank = { o, ring: [W(u0, v0), W(u1, v0), W(u1, v1), W(u0, v1)], fields: group, surf: f.surf, color: f.color, fenced: false, look: f.look };
      for (const g of group) { g.bank = bank; g.b = bbox(bank.ring); }
      this.banks.push(bank);
      for (const g of group) g.rank = Math.max(g.rank, 1);
    }
  }

  private segs?: Grid<[XZ, XZ, Barrier]>;
  private fenceGrid() {
    if (!this.segs) {
      this.segs = new Grid(16);
      for (const b of this.M.F.barriers) if (!b.off) for (let i = 1; i < b.pts.length; i++) { const a = b.pts[i - 1], c = b.pts[i]; if (this.segs) this.segs.add([a, c, b], a[0], a[1], c[0], c[1]); }
    }
    return this.segs;
  }
  private fenceHits(a: XZ, b: XZ) {
    const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    return this.fenceGrid().some(x, z, 1, (s) => segDist(x, z, s[0], s[1]) < 0.35);
  }
  fenceNear(x: number, z: number, r: number) { return this.fenceGrid().some(x, z, r, (s) => segDist(x, z, s[0], s[1]) < r); }

  private addFence(id: string, pts: XZ[], look: FenceLook, owner: Field[]) {
    const F = this.M.F;
    const b: Barrier = { id: `trails:${id}`, kind: 'chain', pts, h: look.h, tags: { barrier: 'fence', fence_type: 'chain_link', inferred: 'height,position' } };
    this.owner.set(b, owner);
    F.barriers.push(b); push(F.barByChunk, chunkId(pts[0][0], pts[0][1]), b);
    this.fences.set(b, look);
    return b;
  }
  private runs(pts: XZ[], open: (x: number, z: number) => boolean) {
    const out: XZ[][] = []; let cur: XZ[] = [];
    const flush = () => { let l = 0; for (let i = 1; i < cur.length; i++) l += dist(cur[i - 1], cur[i]); if (l > 2.5) out.push(thin(cur)); cur = []; };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = dist(a, b), n = Math.max(1, Math.ceil(l / 0.5));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) {
        const p: XZ = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        if (open(p[0], p[1])) flush(); else cur.push(p);
      }
    }
    flush();
    return out;
  }
  blocked(x: number, z: number, pad = 0.8) {
    const M = this.M;
    if (M.L.onRoad(x, z, 1) || M.L.band(x, z) || M.F.inBuilding(x, z, 0.5)) return true;
    if (M.g.near(x, z, 6, (e) => e.cls !== 'drive' && !e.bridge).some((h) => h.d < Math.max(h.e.hw, 0.9) + pad)) return true;
    return (M.F.byChunk.get(chunkId(x, z)) ?? []).some((it) => !it.off && Math.abs(it.x - x) < 1 && Math.hypot(it.x - x, it.z - z) < 0.9);
  }

  private layFences() {
    const M = this.M;
    for (const b of M.F.barriers) { const own = securityLook(b); if (own) this.fences.set(b, own); }
    const seen = new Map<string, FenceLook | null>(), byId = new Map<string, Barrier[]>();
    for (const b of M.F.barriers) if (b.kind === 'chain' || b.kind === 'fence') push(byId, b.id, b);
    for (const b of M.F.barriers) {
      if (b.off || (b.kind !== 'chain' && b.kind !== 'fence') || b.tags?.barrier === 'chain' || /rail/.test(`${b.tags?.barrier} ${b.tags?.fence_type}`)) continue;
      let got = seen.get(b.id);
      if (got === undefined) {
        let look: FenceLook | null = null;
        const pieces = byId.get(b.id)!, guess = /height/.test(b.tags?.inferred ?? '');
        let host: Field | undefined, hd = 9;
        for (const q of pieces) for (const [x, z] of q.pts) for (const zn of M.zones.grid.near(x, z, 10)) {
          const f = this.byZone.get(zn);
          if (!f || f.game === 'plain' || f.game === 'pit' || f.game === 'runway' || f.game === 'circle' || f.game === 'sector') continue;
          const d = inPoly(zn.poly, x, z) ? 0 : edgeDist(zn.poly, x, z);
          if (d < hd) { hd = d; host = f; }
        }
        if (/barbed/.test(b.tags?.fence_type ?? '') && !host) look = { style: 'farm', color: 0x6e665c, h: guess ? 1.25 : b.h, side: 1 };
        else if (host && (host.game === 'tennis' || host.game === 'pickleball' || host.game === 'basketball') && b.kind === 'chain') look = { style: 'link', color: 0x2a2d2e, h: guess ? 3.05 : b.h, side: 1 };
        else if (b.kind === 'chain') look = { style: 'link', color: host ? 0x2a2d2e : 0x9a9d9c, h: b.h, side: 1 };
        got = look;
        seen.set(b.id, got);
      }
      if (!got) continue;
      this.fences.set(b, got);
    }
    matchDrawnHeight(M, this.fences);
    for (const k of this.banks) {
      const f = k.fields[0], how = k.look.fence ?? (f.game === 'tennis' ? 'link' : 'none');
      if (how === 'none' || (f.game !== 'tennis' && f.game !== 'pickleball')) continue;
      const ring = [...k.ring, k.ring[0]];
      if (k.ring.some((p) => this.fenceNear(p[0], p[1], 4)) || ring.slice(1).some((p, i) => this.fenceNear((p[0] + ring[i][0]) / 2, (p[1] + ring[i][1]) / 2, 5))) continue;
      if (k.o.hl < f.o.hl + 2 && k.o.hw < f.o.hw + 1.5) continue;
      const vs = k.fields.map((g) => -(g.o.cx - k.o.cx) * k.o.uz + (g.o.cz - k.o.cz) * k.o.ux).sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 3);
      const gate = vs.length > 1 ? (vs[Math.floor((vs.length - 2) / 2)] + vs[Math.floor((vs.length - 2) / 2) + 1]) / 2 : 0;
      const gates = vs.length > 1 ? [obbPt(k.o, k.o.hl, gate), obbPt(k.o, -k.o.hl, gate)] : [obbPt(k.o, 0, k.o.hw), obbPt(k.o, 0, -k.o.hw)];
      const club = how === 'club';
      const look: FenceLook = { style: club ? 'club' : 'link', color: 0x26292b, screen: club ? k.look.screen ?? 0x1d2f52 : undefined, h: 3.05, side: 1 };
      let runs = this.runs(ring, (x, z) => gates.some((g) => Math.hypot(g[0] - x, g[1] - z) < 1.1) || this.blocked(x, z, 0.5));
      if (runs.length > 1 && dist(runs[0][0], runs[runs.length - 1][runs[runs.length - 1].length - 1]) < 0.1) runs = [[...runs[runs.length - 1], ...runs[0].slice(1)], ...runs.slice(1, -1)];
      runs.forEach((r, i) => this.addFence(`${f.z.a.id}#${i}`, r, { ...look, side: sideOf(r, [k.o.cx, k.o.cz]) }, k.fields));
      k.fenced = runs.length > 0;
    }
    for (const f of this.fields) {
      const d = f.diamond;
      if (!d) continue;
      if (f.look.hub) { hubFences(d).forEach((q, i) => this.addFence(`${f.z.a.id}#b${i}`, q.pts, q.look, [f])); continue; }
      const at = (a: number, s: number): XZ => [d.home[0] + d.dx * a - d.dz * s, d.home[1] + d.dz * a + d.dx * s];
      const back = clamp(d.base * 0.3, 5, 9);
      let depth = back;
      while (depth > 3.5 && ![-1, 0, 1].every((s) => { const p = at(-depth, s * 4); return inPoly(f.z.poly, p[0], p[1]); })) depth -= 0.5;
      const wing = d.base * 0.45;
      const pts = [at(wing - depth * 0.9, -wing - depth * 0.9), at(-depth * 0.45, -depth * 0.95), at(-depth, -depth * 0.4), at(-depth, depth * 0.4), at(-depth * 0.45, depth * 0.95), at(wing - depth * 0.9, wing + depth * 0.9)];
      const taken = pts.some((p) => this.fenceNear(p[0], p[1], 4));
      if (!taken && !d.pro) this.runs(pts, (x, z) => this.blocked(x, z, 0.6) || this.near(x, z).some((q) => q !== f && q.game !== 'plain' && inPoly(q.z.poly, x, z))).forEach((r, i) =>
        this.addFence(`${f.z.a.id}#b${i}`, r, { style: 'backstop', color: 0x30343a, h: d.base > 24 ? 6 : 4.5, side: sideOf(r, d.home) }, [f]));
      const wall = f.look.outfield ?? (f.game === 'diamond' && d.pro ? 'pad' : 'none');
      if (wall === 'none') continue;
      const R = f.z.poly[0], n = R.length;
      const far = (p: XZ) => { const a = (p[0] - d.home[0]) * d.dx + (p[1] - d.home[1]) * d.dz, s = -(p[0] - d.home[0]) * d.dz + (p[1] - d.home[1]) * d.dx; return Math.hypot(a, s) > d.base * 2 && Math.abs(s) < a + 12; };
      if (R.filter((p) => far(p)).length / n === 0) continue;
      let start = R.findIndex((p) => !far(p)); if (start < 0) start = 0;
      const arc: XZ[] = [];
      for (let i = 0; i < n; i++) { const p = R[(start + i) % n]; if (far(p)) { const l = dist(p, d.home); arc.push([p[0] + ((d.home[0] - p[0]) / l) * 0.8, p[1] + ((d.home[1] - p[1]) / l) * 0.8]); } }
      if (arc.length < 2) continue;
      if (!f.look.outfield && arc.filter((p) => this.fenceNear(p[0], p[1], 5)).length > arc.length * 0.5) continue;
      this.runs(arc, (x, z) => (!f.look.outfield && this.fenceNear(x, z, 4)) || M.L.onRoad(x, z, 0.5)).forEach((r, i) =>
        this.addFence(`${f.z.a.id}#o${i}`, r, { style: wall, color: wall === 'pad' ? f.accent || 0x1f3a2c : 0x30343a, h: wall === 'pad' ? 2.44 : 1.8, side: sideOf(r, d.home) }, [f]));
    }
  }
}

const overlap = (a: Bounds, b: Bounds) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
function sideOf(pts: XZ[], c: XZ) {
  let best = 0, sg = 1;
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = dist(a, b); if (l > best) { best = l; sg = (-(b[1] - a[1]) * (c[0] - a[0]) + (b[0] - a[0]) * (c[1] - a[1])) > 0 ? 1 : -1; } }
  return sg;
}
function thin(p: XZ[]) {
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = out[out.length - 1], b = p[i], c = p[i + 1];
    if (segDist(b[0], b[1], a, c) > 0.02 || dist(a, c) > 24) out.push(b);
  }
  out.push(p[p.length - 1]);
  return out;
}

function diamondOf(f: Field): Diamond | undefined {
  const r = f.z.poly[0], n = r.length, L_ = f.look;
  type E = { a: XZ; dx: number; dz: number; l: number };
  const sides: E[] = [];
  let i0 = 0;
  for (let i = 0; i < n; i++) { const a = r[(i + n - 1) % n], b = r[i], c = r[(i + 1) % n]; const t = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); if (t > 0.35) { i0 = i; break; } }
  for (let k = 0; k < n;) {
    const a = r[(i0 + k) % n]; let m = k + 1, b = r[(i0 + m) % n], l = dist(a, b) || 1e-6;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    while (m < n) { const c = r[(i0 + m + 1) % n], q = dist(b, c) || 1e-6; if (((c[0] - b[0]) * dx + (c[1] - b[1]) * dz) / q < 0.985) break; b = c; m++; }
    l = dist(a, b);
    if (l > 1) sides.push({ a, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l, l });
    k = m;
  }
  sides.sort((p, q) => q.l - p.l);
  let home: XZ | undefined = L_.home, dx = 0, dz = 0, inset = 0;
  if (home && L_.dir !== undefined) { dx = Math.cos((L_.dir * Math.PI) / 180); dz = Math.sin((L_.dir * Math.PI) / 180); }
  else {
    let best = 0;
    for (let i = 0; i < Math.min(8, sides.length); i++) for (let j = i + 1; j < Math.min(8, sides.length); j++) {
      const A = sides[i], B = sides[j];
      if (Math.abs(A.dx * B.dx + A.dz * B.dz) > 0.42) continue;
      const den = A.dx * B.dz - A.dz * B.dx, t = ((B.a[0] - A.a[0]) * B.dz - (B.a[1] - A.a[1]) * B.dx) / den;
      const P: XZ = [A.a[0] + A.dx * t, A.a[1] + A.dz * t];
      const toA = t < A.l / 2 ? 1 : -1, tb = (P[0] - B.a[0]) * B.dx + (P[1] - B.a[1]) * B.dz, toB = tb < B.l / 2 ? 1 : -1;
      const gapA = Math.max(0, -t, t - A.l), gapB = Math.max(0, -tb, tb - B.l);
      let bx = A.dx * toA + B.dx * toB, bz = A.dz * toA + B.dz * toB; const bl = Math.hypot(bx, bz); bx /= bl; bz /= bl;
      const sc = Math.min(A.l, B.l) + 0.5 * Math.max(A.l, B.l) - (gapA + gapB) * 2;
      if (sc <= best || !inPoly(f.z.poly, P[0] + bx * Math.min(A.l, B.l) * 0.6, P[1] + bz * Math.min(A.l, B.l) * 0.6)) continue;
      best = sc; home = P; dx = bx; dz = bz; inset = L_.back ?? clamp(Math.min(A.l, B.l) * 0.14, 3.5, 16);
      home = [P[0] + dx * inset, P[1] + dz * inset];
    }
  }
  if (!home) return undefined;
  const H = home;
  const ray = (ang: number) => {
    const c = Math.cos(ang), s = Math.sin(ang), ex = dx * c - dz * s, ez = dz * c + dx * s;
    let d = 10; while (d < 200 && inPoly(f.z.poly, H[0] + ex * (d + 1), H[1] + ez * (d + 1))) d += 1;
    return d;
  };
  const reach = ray(0), foul: [number, number] = [ray(-Math.PI / 4 * 0.97), ray(Math.PI / 4 * 0.97)];
  if (reach < 30) return undefined;
  const soft = f.z.sport === 'softball' || reach < 92;
  const base = L_.bases ?? (soft ? clamp(18.29 * Math.min(1, reach / 58), 12, 18.29) : 27.43);
  const pro = !!f.look.outfield && f.look.outfield === 'pad' || !soft && reach > 105;
  return { home: H, dx, dz, base, reach, foul, skinned: L_.skinned ?? base < 24, mound: L_.mound ?? base > 24, pro };
}
