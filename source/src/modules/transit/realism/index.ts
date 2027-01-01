import * as THREE from 'three/webgpu';
import { streamFor } from '../../../core/stream.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { PlantSpot } from '../../nature/api.ts';
import { KeptBatch, KeptPads } from '../hillclimb/sccars-kept.ts';
import { SHELTER_DEPTH, bodies, type ShelterSpot, type Site } from '../layout.ts';
import { drawBanner, drawCase, drawPlate, drawRoutes } from './art.ts';
import { Authored, SHELTER, SIGN, caseAspect, liveHeight, replacement, stance } from './hifi.ts';
import { type Lod, type Shape } from './kit.ts';
import { makeLook, type Look } from './material.ts';
import { PLATE, Panes, UNIT, postLines, benchModel, postModel, shelterModel, solids, unitAt, unitsFor, type Model, type Solid, type Style } from './models.ts';
import { TOP, Fit, type Foot, type Slab } from './pad.ts';
import { makeSheet, type Sheet } from './sheet.ts';

const RANGE: Record<Quality, [number, number]> = { low: [0, 30], medium: [18, 50], high: [26, 80], ultra: [40, 110] };
const BUDGET: Record<Quality, number> = { low: 0, medium: 2, high: 4, ultra: 7 };
const BEST: Record<Quality, Lod> = { low: 1, medium: 0, high: 0, ultra: 0 };
export const SHARP = 6;
const KERF = 0.3;
const CASE_ASPECT = UNIT.caseW / (UNIT.caseY1 - UNIT.caseY0 - UNIT.live);
const SPEND: Record<Quality, number> = { low: 12000, medium: 30000, high: 60000, ultra: 150000 };

function hashId(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; }

export function styleAt(ctx: Pick<Ctx, 'data'>, s: Site): Style {
  if (ctx.data?.manifest?.fixture) return 'arch';
  const [x, z] = s.stop.data.at;
  const wright = Math.abs(x + 140) < 45 && z > -790 && z < 400, green = Math.abs(z + 325) < 40 && x > -140 && x < 360, white = Math.abs(z + 772) < 35 && x > -860 && x < -130;
  return wright || green || white ? 'arch' : 'hip';
}

interface Slot { x: number; y: number; w: number; h: number; key: string; used: boolean }
type Rect = [number, number, number, number];

class Atlas {
  private sheet: Sheet; tex: THREE.Texture;
  banner: Rect; sharp: Slot[] = []; plates: Slot[] = []; cases: Slot[] = [];
  constructor(scale: number, aspect: number, renderer?: THREE.WebGPURenderer) {
    this.sheet = makeSheet(renderer, 4096 * scale, 2048 * scale); this.tex = this.sheet.tex;
    const slot = (x: number, y: number, w: number, h: number): Slot => ({ x: x * scale, y: y * scale, w: w * scale, h: h * scale, key: '', used: false });
    for (let c = 0; c < SHARP; c++) this.sharp.push(slot(c * 520, 0, 512, 740));
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) this.plates.push(slot(3128 + c * 193, r * 270, 186, 262));
    const cw = Math.min(616, Math.round(640 * aspect)), ch = Math.round(cw / aspect);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 5; c++) this.cases.push(slot(c * 624, 748 + r * (ch + 8), cw, ch));
    const b = slot(3128, 1890, 540, 151);
    this.sheet.paint(b, drawBanner);
    this.banner = this.rect(b);
  }
  private rect(s: Slot): Rect { const { width: W, height: H } = this.tex.image as { width: number; height: number }; return [(s.x + 1) / W, 1 - (s.y + s.h - 1) / H, (s.x + s.w - 1) / W, 1 - (s.y + 1) / H]; }
  begin() { for (const s of [...this.sharp, ...this.plates, ...this.cases]) s.used = false; }
  claim(pool: Slot[], key: string, keep: Set<string>, draw: (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void): Rect | null {
    let s = pool.find((q) => q.key === key);
    if (!s) {
      s = pool.find((q) => !q.used && !keep.has(q.key.endsWith('#') ? q.key.slice(0, -1) : q.key));
      if (!s) return null;
      s.key = key; this.sheet.paint(s, draw);
    }
    s.used = true;
    return this.rect(s);
  }
  end() { this.sheet.flush(); }
}

class Faces {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; face: number[] = []; idx: number[] = [];
  put(F: Frame, x: number, y: number, z: number, w: number, h: number, s: number, r: Rect, lit: number, round = 0) {
    const out: [number, number][] = [];
    if (round) for (let c = 0; c < 4; c++) for (let i = 0; i <= 3; i++) { const t = ((c + i / 3) * Math.PI) / 2; out.push([(c === 0 || c === 3 ? 1 : -1) * (w / 2 - round) + Math.cos(t) * round, (c < 2 ? 1 : -1) * (h / 2 - round) + Math.sin(t) * round]); }
    else out.push([-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]);
    const i0 = this.pos.length / 3;
    for (const [a, b] of out) {
      const lx = x + a * s, u = a / w + 0.5, v = b / h + 0.5;
      this.pos.push(F.x + lx * F.dx - z * F.dz, F.y + y + b + F.gx * lx + F.gz * z, F.z + lx * F.dz + z * F.dx);
      this.nor.push(-F.dz * s, 0, F.dx * s); this.uv.push(r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v); this.face.push(lit, v, 1, 0);
    }
    for (let i = 1; i < out.length - 1; i++) this.idx.push(i0, i0 + i, i0 + i + 1);
  }
  build() {
    const g = new THREE.BufferGeometry();
    for (const [n, d, k] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['face', this.face, 4]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(d, k));
    g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  }
}
interface Frame { x: number; y: number; z: number; dx: number; dz: number; gx: number; gz: number }

export interface Host {
  ground(x: number, z: number): number;
  terrain(x: number, z: number): number;
  collide(s: Site, x: number, y: number, z: number, b: Solid): void;
  lamp(x: number, y: number, z: number): void;
}

export interface Choice { lod: Lod; shelter: number; sign: number }

function slabOf(q: ShelterSpot): Slab {
  const f = { x: q.sx, z: q.sz, dx: q.sdx, dz: q.sdz };
  return q.shelter ? { ...f, half: q.shelter / 2 + 0.8, z0: -Math.max(SHELTER_DEPTH / 2 + 1, q.reach), z1: SHELTER_DEPTH / 2 + 0.4 } : { ...f, half: 1.3, z0: -0.7, z1: 0.7 };
}

export class StopLook {
  readonly look: Look;
  private atlas: Atlas; private faceMat: THREE.Material; private aspect: number;
  private ctx: Ctx; private range: [number, number]; private best: Lod; private budget: number; private spend: number;
  private models = new Map<string, Model>(); private shapes = new Map<string, Shape>();
  private fits = new Map<string, Fit>();
  readonly shelter: Authored | null = null; readonly sign: Authored | null = null;
  version = 0;

  constructor(ctx: Ctx, sites: Site[], radius: number, changed: () => void) {
    this.ctx = ctx; const q = ctx.config.quality;
    this.range = RANGE[q] ?? RANGE.high; this.best = BEST[q] ?? 0; this.budget = BUDGET[q] ?? 4; this.spend = SPEND[q] ?? SPEND.high;
    this.look = makeLook(ctx);
    const cover = replacement(ctx.assets, SHELTER), post = replacement(ctx.assets, SIGN);
    const load = (e: NonNullable<typeof cover>, at: { x: number; z: number }[]) => new Authored(e, ctx.assets, streamFor(ctx), q, at, radius, () => { this.version++; changed(); });
    if (cover) this.shelter = load(cover, sites.filter((s) => s.shelter).map((s) => ({ x: s.sx, z: s.sz })));
    if (post) this.sign = load(post, sites.map((s) => ({ x: s.x, z: s.z })));
    this.aspect = cover ? caseAspect(cover) : CASE_ASPECT;
    this.atlas = new Atlas(q === 'low' ? 0.25 : q === 'medium' ? 0.5 : 1, this.aspect, ctx.renderer);
    this.faceMat = this.look.sign(this.atlas.tex);
  }

  paving(sites: Site[]) {
    const all = sites.flatMap(bodies).map((b) => {
      const f = slabOf(b), m = (f.z0 + f.z1) / 2, sx = (f.half + KERF) * 2, sz = f.z1 - f.z0 + KERF * 2;
      const spot: PlantSpot = { x: f.x - m * f.dz, z: f.z + m * f.dx, yaw: Math.atan2(-f.dz, f.dx), sx, sy: TOP, sz };
      return { spot, r: Math.hypot(sx, sz) / 2 };
    });
    return {
      key: all.map(({ spot: p }) => `${p.x.toFixed(2)},${p.z.toFixed(2)},${p.yaw.toFixed(3)}`).join('|'),
      near: (x: number, z: number, r: number) => all.filter((q) => Math.abs(q.spot.x - x) < r + q.r && Math.abs(q.spot.z - z) < r + q.r).map((q) => q.spot),
    };
  }

  levels(near: Site[], x: number, z: number): Choice[] {
    let left = this.budget, spend = this.spend;
    const A = this.shelter?.ready ? this.shelter : null, S = this.sign?.ready ? this.sign : null;
    return near.map((s) => {
      const far = Math.hypot(s.x - x, s.z - z), d = Math.min(far, s.shelter || s.bench ? Math.hypot(s.sx - x, s.sz - z) - s.shelter / 2 : Infinity);
      let l = Math.max(d < this.range[0] ? 0 : d < this.range[1] ? 1 : 2, this.best), shelter = -1;
      if (s.shelter && A) {
        let w = A.level(d);
        if (w === 0 && A.reach.length > 1) {
          const cost = A.tris * bodies(s).reduce((n, q) => n + A.units(q.shelter), 0);
          if (spend < this.spend && cost > spend) w = 1; else spend -= cost;
        }
        shelter = A.pick(w);
        if (w > 0 && l === 0) l = 1;
      } else if (l === 0 && s.shelter) {
        if (left <= 0) l = 1;
        else left -= [s, ...s.more].reduce((n, q) => n + unitsFor(q.shelter), 0);
      }
      return { lod: l as Lod, shelter, sign: S ? S.pick(S.level(far)) : -1 };
    });
  }
  update(night: number) { this.look.night.value = night; this.shelter?.light(night); this.sign?.light(night); }
  private shape(k: string, f: () => Shape) { let s = this.shapes.get(k); if (!s) this.shapes.set(k, (s = f())); return s; }
  private model(st: Style, n: number, l: Lod) { const k = `${st}${st === 'arch' ? n : 1}:${l}`; let m = this.models.get(k); if (!m) this.models.set(k, (m = shelterModel(st, st === 'arch' ? n : 1, l))); return m; }

  private fit(q: ShelterSpot, host: Host) {
    const k = `${q.sx},${q.sz},${q.shelter},${q.sdx}`;
    let c = this.fits.get(k);
    if (!c) {
      const half = !q.shelter ? 0.8 : this.shelter ? (this.shelter.units(q.shelter) * this.shelter.pitch) / 2 - 0.3 : (unitsFor(q.shelter) - 1) * (UNIT.pitch / 2) + UNIT.hw;
      this.fits.set(k, (c = new Fit(slabOf(q), host.ground, host.terrain, q.shelter ? [half, UNIT.hd] : [half, 0.3], q.shelter > 0)));
    }
    return c;
  }

  live(s: Site, host: Host) {
    const F = this.fit(s, host);
    let x: number, y: number, z: number, w: number, h: number;
    if (this.shelter?.ready) {
      const c = this.shelter.card;
      if (!c) return null;
      h = liveHeight(c.h); w = c.w; x = this.shelter.offset(this.shelter.units(s.shelter), 0) + c.x; y = c.y + c.h / 2 - h / 2; z = c.z - 0.003;
    } else { x = unitAt(unitsFor(s.shelter), 0) + UNIT.caseX; y = UNIT.caseY1 - UNIT.live / 2; z = UNIT.caseZ - 0.003; w = UNIT.caseW; h = UNIT.live; }
    return stance(s.sx, F.seat(0, 0), s.sz, s.sdx, s.sdz, F.gx, F.gz).multiply(new THREE.Matrix4().set(-w, 0, 0, x, 0, h, 0, y, 0, 0, -1, z, 0, 0, 0, 1));
  }

  build(near: Site[], picks: Choice[], host: Host): THREE.Object3D[] {
    const close = new KeptBatch(), far = new KeptBatch(), pads = new KeptPads(), panes = new Panes(), faces = new Faces();
    const placed = new Map<Authored, Map<number, THREE.Matrix4[]>>();
    const place = (a: Authored, i: number, m: THREE.Matrix4) => {
      let by = placed.get(a); if (!by) placed.set(a, (by = new Map()));
      const l = by.get(i); if (l) l.push(m); else by.set(i, [m]);
    };
    const key = (s: Site) => `${s.stop.data.id}|${s.lines.map((l) => l.label + l.headsign).join(',')}`;
    const sharpN = this.atlas.sharp.length, keepS = new Set(near.slice(0, sharpN).map(key)), keep = new Set(near.slice(sharpN).map(key)), keepC = new Set(near.filter((s) => s.shelter).slice(0, this.atlas.cases.length).map(key));
    this.atlas.begin();
    let cased = 0, plated = 0, spare = this.atlas.banner;
    for (const [at, s] of near.entries()) {
      const { lod: l, shelter: sl, sign: gl } = picks[at], seed = hashId(s.stop.data.id), B = l < 2 ? close : far, fine = l === 0;
      const mine = bodies(s).map((q) => this.fit(q, host));
      const y = host.ground(s.x, s.z), G0: Frame = { x: s.x, y: Math.max(y, mine[0]?.over(s.x, s.z) ?? -Infinity), z: s.z, dx: s.dz, dz: -s.dx, gx: 0, gz: 0 };
      host.collide(s, s.x, y, s.z, { x: 0, y: 1.2, z: 0, w: 0.12, h: 2.4, d: 0.12 });
      const big = plated++ < sharpN, draw = gl >= 0 ? drawRoutes : drawPlate;
      const cards = gl >= 0 ? this.sign!.tier(gl).cards : [];
      const r = gl >= 0 && !cards.length ? null : this.atlas.claim(big ? this.atlas.sharp : this.atlas.plates, key(s) + (gl >= 0 ? '#' : ''), big ? keepS : keep, (g, x, yy, w, h) => draw(g, x, yy, w, h, s));
      if (gl >= 0) {
        place(this.sign!, gl, stance(G0.x, G0.y, G0.z, G0.dx, G0.dz));
        if (r) for (const c of cards) faces.put(G0, c.x, c.y, c.z, c.w, c.h, c.back ? 1 : -1, r, 0);
      } else {
        B.put(this.shape(`p${l}`, () => postModel(l)), G0.x, G0.y, G0.z, G0.dx, G0.dz, seed);
        if (r) for (const k of [-1, 1]) faces.put(G0, 0, PLATE.y, k * (PLATE.z + (l === 2 ? 0.006 : 0.0015)), PLATE.w - 0.002, PLATE.h - 0.002, k, r, 0, l === 2 ? 0 : PLATE.r);
      }
      if (s.shelter) {
        const st = styleAt(this.ctx, s), A = sl >= 0 ? this.shelter : null, card = A?.tier(sl).cards[0];
        const map = !A || card ? (cased++ < this.atlas.cases.length ? this.atlas.claim(this.atlas.cases, key(s), keepC, (g, x, y, w, h) => drawCase(g, x, y, w, h, s, this.aspect)) : null) ?? spare : spare;
        spare = map;
        const put = (F: Frame, x: number, bottom: number, z: number, w: number, h: number, live: number) => {
          faces.put(F, x, bottom + (h - live) / 2, z, w, h - live, -1, map, 1);
          faces.put(F, x, bottom + h - live / 2, z, w, live, -1, this.atlas.banner, 1);
        };
        bodies(s).forEach((b, bi) => {
          const q: Site = bi ? { ...s, ...b } : s, fit = mine[bi], y = fit.seat(0, 0), { gx, gz } = fit;
          const F: Frame = { x: q.sx, y, z: q.sz, dx: q.sdx, dz: q.sdz, gx, gz };
          const X = (o: number) => q.sx + o * q.sdx, Z = (o: number) => q.sz + o * q.sdz;
          const feet: Foot[] = [];
          const sink = (c: Solid) => {
            const d = c.y - c.h / 2 < 0.5 ? (Math.abs(gx) * c.w + Math.abs(gz) * c.d) / 2 : 0;
            host.collide(q, q.sx, fit.seat(c.x, c.z) - TOP, q.sz, { ...c, y: c.y - d / 2, h: c.h + d });
          };
          if (A) {
            const n = A.units(q.shelter);
            for (let i = 0; i < n; i++) {
              const o = A.offset(n, i);
              place(A, sl, stance(X(o), fit.seat(o, 0), Z(o), q.sdx, q.sdz, gx, gz));
              if (card) put(F, o + card.x, card.y - card.h / 2, card.z, card.w, card.h, liveHeight(card.h));
              if (fine) feet.push({ x: o, z: 0.1, hx: A.length / 2 - 0.2, hz: 0.6, k: 0.2, soft: 0.8 });
              for (const c of A.solids) {
                if (fine && c.y + c.h / 2 < 1) feet.push({ x: o + c.x, z: c.z, hx: c.w / 2, hz: c.d / 2, k: 0.4, soft: 0.45 });
                sink({ ...c, x: o + c.x });
              }
            }
          } else {
            const n = unitsFor(q.shelter), M = this.model(st, n, l);
            if (st === 'arch') { B.put(M.solid, F.x, y, F.z, F.dx, F.dz, seed, gx, gz); panes.put(M.panes, F.x, y, F.z, F.dx, F.dz, seed, gx, gz); }
            for (let i = 0; i < n; i++) {
              const o = unitAt(n, i);
              if (st === 'hip') {
                const sd = (seed + i * 0.29) % 1, oy = fit.seat(o, 0);
                B.put(M.solid, X(o), oy, Z(o), F.dx, F.dz, sd, gx, gz); panes.put(M.panes, X(o), oy, Z(o), F.dx, F.dz, sd, gx, gz);
              }
              put(F, o + UNIT.caseX, UNIT.caseY0, UNIT.caseZ, UNIT.caseW, UNIT.caseY1 - UNIT.caseY0, UNIT.live);
              if (fine) feet.push({ x: o + UNIT.benchX, z: UNIT.benchZ, hx: 0.8, hz: 0.1, k: 0.4, soft: 0.45 }, { x: o, z: 0.1, hx: UNIT.hw, hz: 0.6, k: 0.18, soft: 0.8 });
            }
            if (fine) postLines(st, n).forEach((a, i) => { for (const b of i % (st === 'arch' ? 2 : 3) === 1 ? [UNIT.hd] : [-UNIT.hd, UNIT.hd]) feet.push({ x: a, z: b, hx: 0.1, hz: 0.1, k: 0.5, soft: 0.3 }); });
            solids(st, n).forEach(sink);
          }
          host.lamp(q.sx, y + 2.16, q.sz);
          pads.add(fit, feet, fine, seed, q.shelter);
        });
      } else if (s.bench) {
        const fit = mine[0];
        B.put(this.shape(`b${l}`, () => benchModel(l)), s.sx - 0.1 * s.sdz, fit.seat(0, 0.1), s.sz + 0.1 * s.sdx, s.sdx, s.sdz, seed, fit.gx, fit.gz);
        pads.add(fit, [{ x: 0, z: 0.1, hx: 0.85, hz: 0.15, k: 0.45, soft: 0.45 }], fine, seed);
        host.collide(s, s.sx, fit.seat(0, 0) - TOP, s.sz, { x: 0, y: 0.4, z: 0.1, w: 1.8, h: 0.8, d: 0.5 });
      }
    }
    this.atlas.end();
    const out: THREE.Object3D[] = [];
    const add = (g: THREE.BufferGeometry, m: THREE.Material, cast: boolean, name: string) => { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; out.push(o); };
    if (!close.empty) add(close.build(), this.look.solid, true, 'near');
    if (!far.empty) add(far.build(), this.look.solid, false, 'far');
    if (!pads.empty) add(pads.build(), this.look.pad, false, 'pads');
    if (faces.idx.length) add(faces.build(), this.faceMat, false, 'faces');
    if (panes.idx.length) add(panes.build(), this.look.glass, false, 'glass');
    for (const [a, by] of placed) for (const [i, list] of by) out.push(...a.draw(i, list));
    return out;
  }
}
