
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { divide, type Chunk } from '../modules/propfx/fracture.ts';
import type { Piece } from '../modules/propfx/pieces.ts';
import type { Elsewhere, Outside } from '../modules/propfx/split.ts';
import type { Prop, PropPhysService } from '../modules/propphys/api.ts';
import type { Breakable, Breakables } from '../modules/world/api.ts';
import { propKey, type HidingEngine, type Stand } from './hide.ts';

 
export interface Shape { pos: Float32Array; count: number; sign: string; like: string; alive(): boolean }
export interface Drawn { readonly gone: boolean; place(i: number, m: Float64Array | null): void; flush(): void; free(): void }
export interface Cut { readonly S: { alive(): boolean } }
export interface Shatterer {
  stats: Record<string, number>;
  sign(key: string): string;
  read(key: string, frame: Float64Array): Promise<Shape | null>;
  cut(s: Shape, chunks: number[][], like?: Cut): Cut;
  make(c: Cut): Drawn | null;
}

export type Divider = (pos: Float32Array, count: number, want: number) => Promise<Chunk[] | null>;

const REACH = 70, EVERY = 0.4, MOST = 12;
const IDLE = 8;

interface Made { chunks: Chunk[] | null; cut: Cut | null; tris: number }
interface Ready extends Made { key: string; frame: Float64Array; sign: string; failed?: string; job: Promise<void> | null; seen: number }

const rows = (m: Matrix4, out = new Float64Array(12)) => {
  const e = m.elements;
  for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) out[r * 4 + q] = e[q * 4 + r];
  return out;
};
const frameOf = (x: number, y: number, z: number, yaw: number) => rows(new Matrix4().makeRotationY(yaw).setPosition(x, y, z).invert());

export const breaks = (p: Pick<Prop, 'id' | 'source' | 'profile'>) =>
  p.source === 'world' && !p.id.startsWith('streetlife:') && !(p.profile.gush && p.profile.fixing === 'fixed') &&
  (p.profile.fractureAt !== undefined || !!p.profile.bands?.some((b) => b.outcome === 'shatter'));

const later = () => new Promise((ok) => setTimeout(ok, 0));
const M = new Matrix4(), V = new Vector3(), Q = new Quaternion(), ONE = new Vector3(1, 1, 1);

class Pieces implements Elsewhere {
  private B: Drawn;
  private into: Matrix4[] = [];
  private frame: Matrix4;
  private w = new Float64Array(12);
  readonly at: ([number, number, number] | null)[] = [];
  readonly tris: number;
  constructor(B: Drawn, frame: Float64Array, tris: number) {
    this.B = B; this.tris = tris;
    const f = frame;
    this.frame = new Matrix4().set(f[0], f[1], f[2], f[3], f[4], f[5], f[6], f[7], f[8], f[9], f[10], f[11], 0, 0, 0, 1);
  }
  get gone() { return this.B.gone; }
  add(i: number, into: Matrix4) { this.into[i] = into.clone().multiply(this.frame); }
  put(i: number, p: Piece, y: number) {
    this.at[i] = [p.x, y, p.z];
    this.B.place(i, rows(M.compose(V.set(p.x, y, p.z), Q.set(p.qx, p.qy, p.qz, p.qw), ONE).multiply(this.into[i]), this.w));
  }
  hide(i: number) { this.at[i] = null; this.B.place(i, null); }
  done() { this.B.flush(); }
  free() { this.B.free(); }
}

export class Shatter {
  readonly stats = { prepared: 0, whole: 0, cut: 0, missed: 0, cutMs: 0, worstMs: 0, lookMs: 0 };
  private S: Shatterer;
  private E: HidingEngine;
  private P: PropPhysService;
  private set: Breakables;
  private rnd: () => number;
  private divide: Divider;
  private all = new Map<string, Ready>();
  private can = new WeakMap<Breakable, boolean>();
  private keys = new Set<string>();
  private alike = new Map<string, Made>();
  private spare = new Set<Drawn>();
  last: Pieces | null = null;
  private due = 0; private x = 0; private z = 0;
  private looks = 0;
  private chain: Promise<void> = Promise.resolve();

  constructor(E: HidingEngine, S: Shatterer, P: PropPhysService, set: Breakables, rnd: () => number, divider?: Divider) {
    this.E = E; this.S = S; this.P = P; this.set = set; this.rnd = rnd;
    this.divide = divider ?? (async (pos, count, want) => divide({ pos: pos.slice(), count }, want, rnd));
    const carry = E.carry;
    E.carry = (key: string, at: Stand) => {
      const l = carry(key, at);
      if (!l?.view || !this.keys.has(key)) return l;
      let hid = false;
      (l.view as Object3D & Outside).outside = () => this.take(key, at, () => { hid = true; E.hide(key, true); });
      const back = l.restore;
      l.restore = () => { back.call(l); if (hid) { hid = false; E.hide(key, false); } };
      return l;
    };
  }

  ready(key: string) { const r = this.all.get(key); return !!r?.cut?.S.alive(); }
  list() { return Object.fromEntries([...this.all.values()].filter((r) => !r.job && (r.sign || r.failed)).map((r) => [r.key, r.chunks?.length ?? 0])); }

  update(dt: number, x: number, z: number) {
    if (this.spare.size) { for (const B of this.spare) B.free(); this.spare.clear(); }
    if ((this.due -= dt) > 0 && Math.abs(x - this.x) + Math.abs(z - this.z) < REACH / 2) return;
    this.due = EVERY; this.x = x; this.z = z;
    void this.look(x, z);
  }

  look(x: number, z: number): Promise<void> {
    const t0 = performance.now(), H = this.E.hiding!;
    this.looks++;
    const near = this.set.near(x, z, REACH);
    if (near.some((b) => !this.can.has(b))) {
      const yes = new Set<string>();
      for (const p of this.P.near(x, z, REACH)) if (breaks(p)) yes.add(p.key);
      for (const b of near) if (!this.can.has(b)) {
        const ok = yes.has(`world:${b.key ?? b.id}`) && H.movable(propKey(b));
        this.can.set(b, ok);
        if (ok) this.keys.add(propKey(b));
      }
    }
    let want = near.filter((b) => this.can.get(b));
    if (want.length > MOST) want = want.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, MOST);
    const jobs: Promise<void>[] = [];
    for (const b of want) {
      const key = propKey(b), sign = this.S.sign(key);
      let r = this.all.get(key);
      if (!r) this.all.set(key, (r = { key, frame: frameOf(b.x, b.y, b.z, (b as { yaw?: number }).yaw ?? 0), sign: '', cut: null, chunks: null, tris: 0, job: null, seen: 0 }));
      r.seen = this.looks;
      if (!r.job && sign && sign !== r.sign && sign !== r.failed) this.prepare(r, sign);
      if (r.job) jobs.push(r.job);
    }
    for (const [k, r] of this.all) if (this.looks - r.seen > IDLE && !r.job) this.all.delete(k);
    this.stats.lookMs = performance.now() - t0;
    return Promise.all(jobs).then(() => {});
  }

  private prepare(r: Ready, sign: string) {
    const got = this.S.read(r.key, r.frame).catch(() => null);
    r.job = this.chain = this.chain.then(() => got).then(async (shape) => {
      if (!shape) { r.failed = sign; return; }
      let m = this.alike.get(shape.like);
      if (m) this.alike.delete(shape.like);
      else {
        const chunks = await this.divide(shape.pos, shape.count, 5 + ((this.rnd() * 2) | 0));
        let cut: Cut | null = null;
        if (chunks) { await later(); const t0 = performance.now(); cut = this.S.cut(shape, chunks.map((c) => c.tris)); this.spent(t0); }
        m = { chunks, cut, tris: shape.count };
        if (this.alike.size >= MOST) this.alike.delete(this.alike.keys().next().value!);
      }
      this.alike.set(shape.like, m);
      this.stats[m.chunks ? 'prepared' : 'whole']++;
      r.sign = sign; r.tris = m.tris; r.chunks = m.chunks; r.cut = m.chunks && m.cut ? this.S.cut(shape, m.chunks.map((c) => c.tris), m.cut) : null;
    }).catch((e) => { r.failed = sign; console.warn('[shatter]', e); }).finally(() => { r.job = null; });
  }

  private take(key: string, at: Stand, hide: () => void): ReturnType<NonNullable<Outside['outside']>> {
    let r = this.all.get(key);
    if (!r) {
      this.all.set(key, (r = { key, frame: frameOf(at.x, at.y, at.z, at.yaw), sign: '', cut: null, chunks: null, tris: 0, job: null, seen: this.looks }));
      const sign = this.S.sign(key);
      if (sign) this.prepare(r, sign);
    }
    r.seen = this.looks;
    const { cut, chunks, frame, tris } = r;
    if (!chunks && r.sign) return null;
    const B = cut && this.S.make(cut);
    if (!B || !chunks) { this.stats.missed++; return null; }
    this.spare.add(B);
    return { chunks, draw: () => {
      if (!this.spare.delete(B)) return null;
      this.stats.cut++;
      hide();
      return (this.last = new Pieces(B, frame, tris));
    } };
  }

  private spent(t0: number) { const ms = performance.now() - t0; this.stats.cutMs += ms; this.stats.worstMs = Math.max(this.stats.worstMs, ms); }
}
