

import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import type { Enclosure } from '../../../core/enclosure.ts';
import { Enclosed } from '../../../core/enclosure-view.ts';
import { yawForward } from '../../../core/geo.ts';
import { FOREIGN, type Limb } from '../../../core/limbs.ts';
import { Occlusion } from '../../../core/occlusion.ts';
import { outlook } from '../../../core/outlook.ts';
import type { Ctx } from '../../../core/types.ts';
import { isWalking, landingOf, walkOf, walksOf, type WalkStair } from '../climb/walkstair-spec.ts';
import { inPoly, inRect, rectOf } from '../geom.ts';
import { sealedNow, windowsOf } from '../hero-open.ts';
import { openLevels } from '../hero-outlook.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroHop, HeroLevel, HeroSpec, Place } from '../hero-spec.ts';
import { heroCells } from '../intrusion.ts';
import { hostOf } from '../intrusion-rules.ts';

export const DEEP = 10, CLIMB = 4;
const AT_WELL = 1.5;
const THEIRS = /^(vehicles|streetlife|transit|traffic)([.:]|$)/;
const BEHIND = 0.6, THIN = 0.1;
const RELIGHT = 120;

type Any = any;
type Root = THREE.Object3D & { _outdoor?: boolean };
interface Pipe { project: (o: THREE.Object3D, cam: THREE.Camera, order: number, list: Any, clip: Any) => unknown; occlusion: Occlusion; indoor?: { active: boolean; sealed: boolean } }
type Cube = { get(f: number): { most: number }; inView(f: number, u0: number, u1: number, v0: number, v1: number): boolean };

export function reach(dx: number, dy: number, dz: number) {
  const flat = Math.hypot(dx, dz), up = Math.abs(dy);
  return up < 1.5 ? flat : flat + up * CLIMB;
}

export function depthInView(room: Enclosure): number {
  const C = room as unknown as Cube;
  if (typeof C.get !== 'function' || typeof C.inView !== 'function') return Infinity;
  let most = 0;
  for (let f = 0; f < 6; f++) {
    if (!C.inView(f, -1, 1, -1, 1)) continue;
    const m = C.get(f).most;
    if (!(m < Infinity)) return Infinity;
    if (m > most) most = m;
  }
  return most > 0 ? most : Infinity;
}

export function openings(spec: Pick<HeroSpec, 'windows' | 'exits'>, shown: readonly HeroLevel[]): Float64Array {
  const out: number[] = [], seen = new Set(shown.map((l) => l.level));
  const add = (x: number, y: number, z: number, nx: number, nz: number, hw: number, hh: number) => {
    const cx = x + nx * BEHIND, cz = z + nz * BEHIND, ex = Math.abs(nz) * hw + Math.abs(nx) * THIN, ez = Math.abs(nx) * hw + Math.abs(nz) * THIN;
    out.push(cx - ex, y - hh, cz - ez, cx + ex, y + hh, cz + ez);
  };
  const done = new Set<unknown>();
  for (const l of shown) {
    for (const w of windowsOf(l, spec.windows.filter((w) => w.level === l.level || (!!w.n && w.y + w.h / 2 > l.y + 1 && w.y - w.h / 2 < l.y + l.h)))) {
      if (done.has(w)) continue;
      done.add(w);
      if (w.n) add(w.at[0], w.y, w.at[1], -w.n[0], -w.n[1], w.w / 2, w.h / 2);
      else out.push(w.at[0] - w.w / 2, w.y + BEHIND, w.at[1] - w.h / 2, w.at[0] + w.w / 2, w.y + BEHIND + THIN, w.at[1] + w.h / 2);
    }
  }
  for (const e of spec.exits) {
    if (!seen.has(e.at.level)) continue;
    const [nx, nz] = yawForward(e.at.yaw);
    add(e.at.at[0], e.at.y + 1.2, e.at.at[1], nx, nz, e.width / 2, 1.2);
  }
  return Float64Array.from(out);
}

export function stairGaps(stairs: readonly WalkStair[], shown: readonly HeroLevel[] = []): Float64Array {
  return Float64Array.from(stairs.flatMap((w) => {
    const b = rectOf([...w.well, ...landingOf(w), w.hop.at.at]), l = shown.find((q) => q.level === w.hop.at.level);
    let lo = Math.min(w.y, w.hop.at.y) - 0.2, hi = Math.max(w.y, w.hop.at.y) + w.height;
    if (l) { lo = Math.max(lo, l.y + 0.1); hi = Math.max(lo + 0.5, Math.min(hi, l.y + l.h - 0.1)); }
    return [b.x0, lo, b.z0, b.x1, hi, b.z1];
  }));
}

const nearBox = (G: Float64Array, i: number, x: number, y: number, z: number) =>
  x > G[i] - AT_WELL && x < G[i + 3] + AT_WELL && z > G[i + 2] - AT_WELL && z < G[i + 5] + AT_WELL && y > G[i + 1] - AT_WELL && y < G[i + 4] + AT_WELL;

function within(levels: readonly HeroLevel[], x: number, y: number, z: number) {
  for (const l of levels) {
    if (y < l.low - 0.5 || y > l.y + l.h + 30 || !inRect(l.box, x, z)) continue;
    for (const r of l.rooms) if (y < r.y + Math.max(r.h, l.h) + 0.5 && inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) return true;
  }
  return false;
}

function lightsUnder(l: Limb, out: THREE.Light[]) {
  if (l.kind === FOREIGN) { l.o.traverse((o) => { if ((o as THREE.Light).isLight) out.push(o as THREE.Light); }); return; }
  for (const k of l.kids) lightsUnder(k, out);
}

interface Stay { key: string; root: THREE.Object3D; shown: HeroLevel[]; gaps: Float64Array; ways: { x: number; y: number; z: number; hop?: HeroHop }[]; stairs: WalkStair[]; wells: Float64Array; on: boolean }

export class ClosedView {
  enabled = true;
  closed = false;
  frames = 0;
  private ctx: Ctx;
  private pipe: Pipe;
  private stay: Stay | null = null;
  private rev = -1; private walked = 0; private of: Stay | null = null; private answer = false;
  private hid: THREE.Object3D[] = [];
  private lamps = new WeakMap<THREE.Object3D, { at: number; list: THREE.Light[] }>();
  private tick = 0;

  constructor(ctx: Ctx, pipe: Pipe) {
    this.ctx = ctx; this.pipe = pipe;
    const project = pipe.project, self = this, scene = ctx.scene, view = ctx.camera;
    pipe.project = function (o, cam, order, list, clip) {
      if (o !== scene || cam !== view || !self.stay || clip?.shadowPass || self.hid.length) return project.call(this, o, cam, order, list, clip);
      return self.project(this, project, o, cam, order, list, clip);
    };
  }

  get key() { return this.stay?.key; }
  set(stay: Stay | null) { this.stay = stay; this.of = null; if (!stay) this.closed = false; }

  private project(host: unknown, project: Pipe['project'], o: THREE.Object3D, cam: THREE.Camera, order: number, list: Any, clip: Any) {
    const r = this.ctx.renderer as Any;
    this.closed = this.enabled && !r._precompilationState && !r._renderObjectFunction && this.judge(cam);
    if (!this.closed) return project.call(host, o, cam, order, list, clip);
    this.frames++; this.tick++;
    const ch = o.children as Root[], hid = this.hid;
    try {
      for (let i = 0; i < ch.length; i++) {
        const c = ch[i];
        if (c._outdoor === true && c.visible && mine(c)) { c.visible = false; hid.push(c); }
      }
      const out = project.call(host, o, cam, order, list, clip);
      for (let i = 0; i < hid.length; i++) { const L = this.lights(hid[i]); for (let j = 0; j < L.length; j++) if (L[j].layers.mask & cam.layers.mask && lit(L[j], hid[i])) list.pushLight(L[j]); }
      return out;
    } finally {
      for (let i = 0; i < hid.length; i++) hid[i].visible = true;
      hid.length = 0;
    }
  }

  private lights(c: THREE.Object3D) {
    let k = this.lamps.get(c);
    if (!k || this.tick - k.at > RELIGHT) {
      const list: THREE.Light[] = [], l = (c as Any)._limb as Limb | undefined;
      if (l?.live) lightsUnder(l, list); else if (!l) c.traverse((o) => { if ((o as THREE.Light).isLight) list.push(o as THREE.Light); });
      this.lamps.set(c, (k = { at: this.tick + ((c.id * 7) % RELIGHT), list }));
    }
    return k.list;
  }

  private judge(cam: THREE.Camera) {
    const S = this.stay!;
    if (!S.on || !outlook.thin || outlook.parked) return false;
    const p = this.ctx.services.player?.position;
    if (!p) return false;
    for (const w of S.ways) if (!(w.hop && isWalking(w.hop) && S.stairs.some((q) => q.hop === w.hop)) && reach(p.x - w.x, p.y - w.y, p.z - w.z) < DEEP) return false;
    let walked = 0;
    for (let i = 0; i < S.stairs.length; i++) {
      if (!isWalking(S.stairs[i].hop)) continue;
      const e = cam.position;
      if (nearBox(S.wells, i * 6, p.x, p.y, p.z) || nearBox(S.wells, i * 6, e.x, e.y, e.z)) return false;
      walked = walked * 2 + i + 1;
    }
    const O = this.pipe.occlusion;
    if (!O.enclosed.occupied || (O.enclosed as Any).root !== S.root) return false;
    O.update(cam);
    const room = (O as Any).room as Enclosure | null;
    if (!O.active || !room) return false;
    if (this.rev === O.revision && this.of === S && this.walked === walked) return this.answer;
    this.rev = O.revision; this.of = S; this.walked = walked;
    return (this.answer = this.look(S, O));
  }

  private look(S: Stay, O: Occlusion) {
    const e = O.eye;
    if (!within(S.shown, e.x, e.y, e.z)) return false;
    if (depthInView((O as Any).room) === Infinity) return false;
    const G = S.gaps;
    for (let i = 0; i < G.length; i += 6) {
      if (!O.outside(G[i], G[i + 1], G[i + 2], G[i + 3], G[i + 4], G[i + 5]) && !O.hidesAt(G, i, -1)) return false;
    }
    const W = S.wells;
    for (let i = 0; i < W.length; i += 6) {
      if (isWalking(S.stairs[i / 6].hop) && !O.outside(W[i], W[i + 1], W[i + 2], W[i + 3], W[i + 4], W[i + 5]) && !O.hidesAt(W, i, -1)) return false;
    }
    return true;
  }
}

const ours = new WeakMap<THREE.Object3D, boolean>();
function mine(c: THREE.Object3D) { let m = ours.get(c); if (m === undefined) ours.set(c, (m = !THEIRS.test(c.name))); return m; }

function lit(l: THREE.Object3D, root: THREE.Object3D) {
  for (let n: THREE.Object3D | null = l; n; n = n.parent) { if (n === root) return true; if (!n.visible) return false; }
  return false;
}

const hosts = new WeakMap<object, ClosedView | null>();
function hostOfView(ctx: Ctx) {
  const pipe = ctx.renderer?.drawingPipeline as unknown as Pipe | undefined;
  if (!pipe) return null;
  let h = hosts.get(pipe);
  if (h === undefined) {
    h = pipe.occlusion instanceof Occlusion && pipe.occlusion.enclosed instanceof Enclosed && typeof pipe.project === 'function' ? new ClosedView(ctx, pipe) : null;
    hosts.set(pipe, h);
    if (h) Object.defineProperty(pipe, 'closedView', { value: h, configurable: true });
  }
  return h;
}

interface Known { ways: Stay['ways']; barred: Set<number> | null }
const known = new WeakMap<HeroSpec, Known>();
function know(e: AssetEntry, spec: HeroSpec): Known {
  let k = known.get(spec);
  if (k) return k;
  const F = fittingOf(spec), open = openLevels(e, spec);
  const out: Place[] = [...spec.exits.flatMap((x) => [x.at, x.inside]), ...spec.hops.filter((h) => h.leave).map((h) => h.at), ...(spec.behind?.ways ?? []).map((w) => w.at), ...(F?.links ?? []).map((k) => k.at)];
  const stairs = new Map(spec.hops.filter((h) => walkOf(h)).map((h) => [h.at, h]));
  const ways = out.map((p) => ({ x: p.at[0], y: p.y, z: p.at[1], hop: stairs.get(p) }));
  let barred: Set<number> | null = null;
  if (open && !F?.wells?.length) {
    barred = new Set(open);
    for (const l of F?.clear ?? []) barred.add(l.level);
    const host = hostOf(spec.b, spec.layout?.kind), cells = heroCells(spec, e?.extra?.interior, host);
    if (host.use === 'parking' || host.use === 'stadium') barred = null;
    else for (const l of spec.levels) if (cells.some((c) => c.keeps && l.rooms.some((r) => r.room.polygon === c.polygon))) barred.add(l.level);
  }
  known.set(spec, (k = { ways, barred }));
  return k;
}

let owner: HeroSpec | null = null;
export function watchClosed(ctx: Ctx, e: AssetEntry, spec: HeroSpec, root: THREE.Object3D | undefined, l: HeroLevel | null, shown: (q: HeroLevel) => boolean = () => false) {
  if (!l || !root) { if (owner === spec) { owner = null; hostOfView(ctx)?.set(null); } return; }
  const h = hostOfView(ctx);
  if (!h) return;
  owner = spec;
  const levels = spec.levels.filter((q) => q === l || shown(q)), shut = sealedNow(l), key = `${root.id}:${shut}:${levels.map((q) => q.level)}`;
  if (h.key === key) return;
  const k = know(e, spec), on = !!k.barred && !shut && !levels.some((q) => k.barred!.has(q.level));
  const stairs = on ? walksOf(spec).filter((w) => levels.some((q) => q.level === w.hop.at.level)) : [];
  h.set({ key, root, shown: levels, gaps: on ? openings(spec, levels) : new Float64Array(0), ways: k.ways, stairs, wells: stairGaps(stairs, levels), on });
}
