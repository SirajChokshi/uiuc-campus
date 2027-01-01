import { peacefulStarts } from '../peaceful-start/start.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { RunDown } from '../brawl/lend.ts';
import type { Fighter, FighterState, MeleeBody, MeleeEnd } from '../melee/api.ts';
import type { Ground } from '../melee/footing.ts';
import { wrap } from '../melee/rules.ts';
import type { LentBody, LentSource, MeleePunch, MeleeReply } from './api.ts';
import { Stride } from './stride.ts';

export interface Surroundings {
  ground: Ground;
  guess?(x: number, z: number, y: number): number | undefined;
  drop(b: Adapter): void;
  withdraw(b: Adapter): void;
}

type Inner = Character & { driven?: boolean; dead?: boolean; m?: { anim?: { anim?: Anim } } };

export const isCharacter = (c: unknown): c is Character => {
  const o = c as Character | null;
  return !!o && typeof o === 'object' && !!o.object?.position && typeof o.play === 'function' && typeof o.update === 'function';
};
const seated = (a: string | undefined) => !!a && /^(sit|drive|ride|down|car_enter|car_exit|tumble|lie|sleep)/.test(a);
const gait = (a: string) => a === 'walk' || a === 'run' || a === 'sprint';
export const showing = (c: Character): Anim | undefined => { const a = (c as Inner).m?.anim?.anim; return typeof a === 'string' ? a : undefined; };

export function swap<T extends object, K extends keyof T>(o: T, k: K, make: (was: T[K]) => T[K]) {
  const own = Object.prototype.hasOwnProperty.call(o, k), was = o[k], now = make(was);
  o[k] = now;
  return () => { if (o[k] !== now) return; if (own) o[k] = was; else delete o[k]; };
}

function writable(o: object, k: string) {
  for (let q: object | null = o; q; q = Object.getPrototypeOf(q)) {
    const d = Object.getOwnPropertyDescriptor(q, k);
    if (d) return d.set ? true : !!d.writable;
  }
  return false;
}

function visible(c: Character) {
  if ((c as Inner).dead || !c.object.parent) return false;
  for (let o: typeof c.object | null = c.object; o; o = o.parent) if (o.visible === false) return false;
  return true;
}

function worldOf(c: Character, out: V3) {
  const o = c.object;
  if (o.parent?.parent && o.getWorldPosition) { const w = o.getWorldPosition(o.position.clone()); out.x = w.x; out.y = w.y; out.z = w.z; }
  else { out.x = o.position.x; out.y = o.position.y; out.z = o.position.z; }
  return out;
}
function turnOf(c: Character) {
  let y = 0;
  for (let o: typeof c.object | null = c.object; o; o = o.parent) y += o.rotation?.y ?? 0;
  return y;
}

let nextId = 1_500_000;

interface Grip {
  c: Character; parent: unknown; play: Character['play']; update: Character['update'];
  undo: (() => void)[]; asked?: [Anim, number | undefined]; before?: Anim; owner: boolean; live: boolean;
}

export class Adapter implements LentBody {
  readonly brawler = true as const;
  readonly id: number;
  private src: LentSource;
  private env: Surroundings;
  private at: V3 = { x: 0, y: 0, z: 0 };
  private facing = 0;
  private grip: Grip | null = null;
  private feet: Stride | null = null;
  private f: Fighter | null = null;
  private gone = false;
  private writeYaw: boolean;
  private writeAt: boolean;
  extra?: (b: Adapter) => () => void;
  react?: (punch: MeleePunch) => MeleeReply | void;
  runOver?: (hit: RunDown) => boolean | void;
  struck?: MeleeBody['struck'];

  constructor(src: LentSource, env: Surroundings) {
    this.src = src; this.env = env; this.id = src.id ?? nextId++;
    this.writeYaw = typeof src.yaw === 'number' && writable(src, 'yaw');
    this.writeAt = !!src.position && writable(src.position, 'x');
    if (src.react) this.react = (p) => src.react!(p);
    if (src.runOver) this.runOver = (h) => src.runOver!(h);
    if (src.struck) this.struck = (h) => src.struck!(h);
  }

  character(): Character | null {
    if (this.grip) return this.grip.c;
    const c = this.src.character, got = typeof c === 'function' ? c() : c;
    return isCharacter(got) ? got : null;
  }
  body() { return this; }
  get held() { return !!this.grip; }
  get fighter() { return this.f; }
  get position(): V3 {
    if (!this.grip) this.read();
    return this.at;
  }
  get yaw() { if (!this.grip) this.read(); return this.facing; }
  set yaw(v: number) { if (this.grip && Number.isFinite(v)) { this.facing = wrap(v); this.write(); } }

  private read() {
    const s = this.src, y = s.yaw, q = s.position, c = this.character();
    if (q && Number.isFinite(q.x + q.y + q.z)) { this.at.x = q.x; this.at.y = q.y; this.at.z = q.z; }
    else if (c) worldOf(c, this.at);
    this.facing = typeof y === 'number' && Number.isFinite(y) ? y : c ? turnOf(c) : this.facing;
  }

  ready() {
    if (this.gone || this.grip) return false;
    const c = this.character();
    return !!c && visible(c) && !seated(showing(c)) && (this.src.alive?.() ?? true);
  }
  open() { return this.ready() && (this.src.open?.() ?? true); }
  lend() { return peacefulStarts() && this.ready() ? this : null; }
  alive() {
    const g = this.grip;
    if (!g) return false;
    const c = this.src.character;
    if (typeof c === 'function' && c() !== g.c) return false;
    return !this.gone && g.c.object.parent === g.parent && visible(g.c) && (this.src.alive?.() ?? true);
  }

  take(f: Fighter | null, by: { position: V3; size?: V3 } | null = null) {
    const c = this.character();
    if (this.grip || !c || !peacefulStarts()) return;
    this.read();
    const g: Grip = { c, parent: c.object.parent, play: c.play, update: c.update, undo: [], before: showing(c), owner: (c as Inner).driven !== false, live: true };
    this.grip = g; this.f = f;
    g.undo.push(swap(c, 'play', (was) => (a, s) => { if (g.live) g.asked = [a, s]; else was.call(c, a, s); }));
    g.undo.push(swap(c, 'update', (was) => (dt) => { if (g.live) { g.owner = true; this.write(); } else was.call(c, dt); }));
    c.oneShot?.(null);
    const s = this.src, ox = this.at.x, oz = this.at.z, r = s.radius;
    const bars = r && r > 0 ? (x: number, z: number) => Math.hypot(x - ox, z - oz) > r || !!s.blocked?.(x, z) : s.blocked ? (x: number, z: number) => s.blocked!(x, z) : undefined;
    this.feet = new Stride(this.env.ground, this.at, bars, this.env.guess);
    this.feet.by = by;
    g.play.call(c, 'idle', 0);
    if (this.extra) g.undo.push(this.extra(this));
    s.taken?.(f);
  }

  shuns(x: number, z: number) { return !!this.feet?.barred(x, z); }
  passing: { position: V3; size?: V3 } | null = null;
  move(vx: number, vz: number, dt: number) { if (this.feet) { this.feet.move(vx, vz, dt); this.write(); } }
  play(anim: Anim, speed?: number) {
    const g = this.grip;
    if (!g) return;
    g.play.call(g.c, anim, speed);
  }
  changed(s: FighterState) { this.src.changed?.(s); }
  quit() { return this.src.quit?.() ?? null; }

  frame(dt: number) {
    const g = this.grip;
    if (!g) return;
    this.write();
    if (g.owner) g.update.call(g.c, dt);
  }

  private write() {
    const g = this.grip;
    if (!g || g.c.object.parent !== g.parent) return;
    const p = this.at, s = this.src, o = g.c.object;
    if (this.writeAt) { s.position!.x = p.x; s.position!.y = p.y; s.position!.z = p.z; }
    if (this.writeYaw) s.yaw = this.facing;
    s.place?.(p, this.facing);
    const up = o.parent;
    if (up?.parent && up.worldToLocal) { o.position.set(p.x, p.y, p.z); up.worldToLocal(o.position); o.rotation.y = this.facing - (turnOf(g.c) - o.rotation.y); }
    else { o.position.x = p.x; o.position.y = p.y; o.position.z = p.z; o.rotation.y = this.facing; }
  }

  back(why: MeleeEnd) {
    const g = this.grip;
    if (!g) return;
    if (this.passing) { this.feet!.by = this.passing; this.passing = null; this.f = null; return; }
    const here = g.c.object.parent === g.parent && !(g.c as Inner).dead;
    if (here) { this.feet!.land(); this.write(); }
    g.live = false;
    for (const u of g.undo.reverse()) u();
    this.grip = null; this.feet = null; this.f = null;
    if (here) {
      const r = this.src.rest, rest = typeof r === 'function' ? r() : r;
      const [a, s] = rest ? [rest, 0] : g.asked ?? [g.before ?? 'idle', 0];
      if (!rest && !g.asked && (gait(a) || seated(a))) g.c.play('idle', 0); else g.c.play(a, s);
    }
    this.src.back?.(why);
  }

  release() { if (this.grip) this.env.drop(this); }
  dispose() { this.env.withdraw(this); this.release(); this.gone = true; }
}
