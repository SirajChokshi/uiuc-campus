import { shield } from '../../peaceful-missions/jobs/people.ts';
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { heading, straightLeg } from '../../../pedestrians/people-pop/onward.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { Figure, Stage, type Shift } from '../../packs/jobs/shift.ts';
import { enrol, enrolled, forget, held, SOURCE } from '../../play-real/jobs/enrol.ts';
import { shiftPerson } from '../../play-real/jobs/shift.ts';
import { findPath, gapTo, type Block, type Ground } from '../../play-jobs/fire/rescue/path.ts';
import type { Sites } from '../../sites.ts';
import type { Part } from './layout.ts';
import { castLook, shownLook, type Cast } from '../persona.ts';

export interface Grounds { ctx: Ctx; sites: Sites; ground(p: XZ, dy?: number): { x: number; y: number; z: number } }

export class Yard {
  readonly stage: Stage;
  readonly root: THREE.Group;
  readonly folk = new Set<Folk>();
  readonly g: Grounds;
  constructor(g: Grounds) {
    this.g = g;
    this.stage = new Stage({ ctx: g.ctx, ground: (p: XZ, dy?: number) => g.ground(p, dy) } as unknown as Session);
    this.root = this.stage.root; this.root.name = 'fire-scenes';
  }
}
const yards = new WeakMap<object, Yard>();
export function yardOf(g: Grounds): Yard {
  let y = yards.get(g.ctx);
  if (!y) yards.set(g.ctx, (y = new Yard(g)));
  if (!y.root.parent) g.ctx.scene.add(y.root);
  return y;
}
export const figures = (ctx: Ctx): Figure[] => [...(yards.get(ctx)?.folk ?? [])].map((k) => k.f);

const LINGER: Record<Part, [number, number]> = { crowd: [5, 11], owner: [14, 22], victim: [10, 16] };
const LOUD = /^(wave|cheer|clap|cower|shiver|point|hands_on_hips|catch_breath|dance|film)/;

let serial = 0;

export class Folk {
  readonly id = `folk${++serial}`;
  readonly f: Figure;
  readonly look: Appearance;
  readonly home: XZ;
  readonly part: Part;
  private yard: Yard;
  state: 'wait' | 'on' | 'off' = 'wait';
  gone = false;
  private wait = 0; private off = 0; private from: XZ = [0, 0]; private grace = 0; private walking = false; private legs = 0; private pause = 0; private missed = 0;
  private pace = 1.4; private spread = 0;
  private around: () => Block[] = () => [];
  private scripted = 0;
  private arrived?: () => boolean;
  private pose: Anim; private yaw: number;

  static make(y: Yard, at: XZ, yaw: number, anim: Anim, asked: Appearance, part: Part, who?: Cast): Folk | null {
    const C = y.g.ctx.services.characters;
    if (!C) return null;
    const look = castLook(asked, { role: part === 'crowd' ? 'bystander' : part, ...who }, C);
    const ch = C.create(look);
    y.root.add(ch.object);
    const a = anim !== 'idle' && C.clipInfo && !C.clipInfo(anim) ? 'idle' : anim;
    return new Folk(y, new Figure(y.stage, ch, at, yaw, a), look, at, part);
  }
  private constructor(y: Yard, f: Figure, look: Appearance, at: XZ, part: Part) {
    this.yard = y; this.f = f; this.look = look; this.home = [at[0], at[1]]; this.part = part; this.pose = f.anim; this.yaw = f.yaw;
    y.folk.add(this);
  }

  private get me(): XZ { const p = this.yard.g.ctx.services.player?.position; return p ? [p.x, p.z] : this.f.p; }

  free(at: XZ, part: Part, seen: (p: XZ) => boolean) {
    const f = this.f;
    if (this.gone || this.state !== 'off' || this.part !== part || f.carried || f.each || held(f.ch)) return false;
    const d = dist(f.p, at);
    if (!seen(f.p) && !seen(at)) return d < 120;
    return part !== 'victim' && d < 45;
  }

  recall(at: XZ, yaw: number, anim: Anim, seen: (p: XZ) => boolean) {
    const f = this.f;
    f.callOff(); f.goal = undefined; f.each = undefined; f.watch(null);
    this.state = 'wait'; this.walking = false; this.scripted = 0; this.pose = anim; this.yaw = yaw;
    this.home[0] = at[0]; this.home[1] = at[1];
    if (dist(f.p, at) < 0.6 || (!seen(f.p) && !seen(at))) { f.p = [at[0], at[1]]; f.yaw = yaw; f.lift = 0; f.place(); f.play(anim, 'idle'); return; }
    f.play('idle');
    this.comeHome();
  }

  enter(from: XZ) { this.f.p = [from[0], from[1]]; this.f.yaw = yawFromDir(this.home[0] - from[0], this.home[1] - from[1]); this.f.place(); this.comeHome(); }

  private comeHome() {
    const f = this.f, to: XZ = [this.home[0], this.home[1]];
    const end = () => { f.face([to[0] - Math.sin(this.yaw) * 5, to[1] - Math.cos(this.yaw) * 5]); f.play(this.arrived?.() ? 'talk' : this.pose, 'idle'); };
    this.route(to, dist(f.p, to) > 14 ? 3 : 1.8, end);
  }

  private named(sh: Shift<unknown>) {
    const v = (sh as unknown as { call?: { recipe: { victims?: { name: string; at: XZ }[] } } }).call?.recipe.victims?.find((o) => dist(o.at, this.home) < 0.05);
    return v ? { name: v.name } : {};
  }

  join(sh: Shift<unknown>) {
    const f = this.f, was = f.p, real = this.yard.g.ctx.services.real;
    this.state = 'on';
    this.arrived = () => !!(sh as unknown as { arrived?: boolean }).arrived;
    sh.stage.figs.add(f);
    const had = enrolled(f.ch);
    if (had?.alive && real) {
      shield(real.person(f.ch, { role: this.part === 'crowd' ? 'extra' : 'client', ...(this.part === 'victim' ? this.named(sh) : {}), activity: sh.s.activity ?? null, ...this.hooks() }));
      return;
    }
    f.p = [this.home[0], this.home[1]];
    try { shiftPerson(sh, f, this.look); } finally { f.p = was; }
  }

  idle(dt: number) {
    if (this.f.moving || dist(this.f.p, this.me) < 120) this.f.tick(dt);
  }

  dismiss(won: boolean, n: number, around: () => Block[]) {
    const f = this.f;
    this.state = 'off'; this.walking = false; this.legs = 0; this.missed = 0; this.pause = 0; this.spread = n; this.around = around; this.scripted = 0; this.off = 0; this.from = [f.p[0], f.p[1]];
    this.grace = won ? 0 : 25;
    const [lo, hi] = LINGER[this.part];
    this.wait = (won ? lo + (hi - lo) * ((n * 0.618 + 0.3) % 1) : 1.5 + (n % 6) * 0.5);
    this.pace = 1.25 + (n % 4) * 0.1;
    if (!f.each) {
      f.callOff();
      if (f.goal) { f.goal = undefined; f.play('idle'); }
      f.after(won ? 3 + (n % 3) : 0.6 + (n % 5) * 0.3, () => {
        if (f.moving) return;
        if (LOUD.test(f.anim)) f.play(won && this.part !== 'crowd' ? 'talk' : 'idle', 'idle');
        if (!won && n % 3 === 0) f.act((n % 2 ? 'shrug' : 'shake_head') as Anim);
      });
    }
    const p = enrolled(f.ch);
    if (p?.alive && !p.released) {
      p.role = 'extra';
      if (!f.each) this.loosen();
    } else if (!p) enrol(this.yard.g.ctx, f.ch, { role: 'extra', look: shownLook(f.ch, this.look, { role: this.look.role }, this.yard.g.ctx.services.characters), activity: null, source: SOURCE, ...this.hooks() });
  }
  private hooks() {
    const f = this.f;
    return { touchable: () => !f.carried && f.lift <= 0.05 && f.ch.object.parent === this.yard.root && !(f.each && /^(run|sprint|walk|jump|fall|roll|land|stumble|wobble|car_)/.test(f.anim)), seize: () => {}, resume: (at: { x: number; z: number }, yaw: number) => f.handBack([at.x, at.z], yaw) };
  }
  private loosen() {
    const p = enrolled(this.f.ch);
    if (p?.alive && !p.released) this.yard.g.ctx.services.real?.person(this.f.ch, { role: 'extra', ...this.hooks() });
  }

  after(dt: number): boolean {
    const f = this.f, d = dist(f.p, this.me);
    if (f.each) {
      f.tick(dt);
      this.scripted += dt;
      if (!!f.each && (this.scripted < 30 || f.carried || f.lift > 0.3)) return false;
      f.each = undefined; this.loosen();
      return false;
    }
    this.off += dt;
    const may = this.off > this.grace;
    if (d > 160) return may;
    f.tick(dt);
    if (held(f.ch)) return false;
    if (!this.walking) {
      if ((this.wait -= dt) > 0) return false;
      this.walking = true; f.callOff(); f.watch(null);
      if (f.anim !== 'idle') f.play('idle');
    }
    const far = may && (d > 60 || (d > 30 && dist(f.p, this.from) > 25) || (this.missed > 6 && d > 30));
    if (f.goal) return far;
    if ((this.pause -= dt) > 0) return far;
    this.stride();
    return far;
  }

  private stride() {
    const f = this.f, g = this.yard.g.sites;
    if (typeof g?.nearby !== 'function') { this.pause = 3; return; }
    const yaw = heading(f.p, this.me, this.legs ? f.yaw : undefined, this.legs + this.missed + this.spread) + (this.legs ? 0 : ((this.spread % 5) - 2) * 0.4);
    const to = straightLeg(g, f.p, yaw, this.legs + this.missed + this.spread);
    if (!to) {
      const out = this.missed % 2 ? g.nearby(f.p, 10, 18, yaw + this.missed) : null;
      if (out && dist(f.p, out) > 5 && this.route(out, this.pace, undefined, true)) { this.legs++; this.missed = 0; this.pause = 0.4; return; }
      this.missed++; this.pause = this.missed > 5 ? 4 : 0.8; return;
    }
    this.legs++; this.missed = 0; this.pause = 0.4;
    this.route(to, this.pace);
  }

  private blocks(): Block[] {
    const f = this.f, out = [...this.around()];
    for (const v of this.yard.g.ctx.services.vehicles?.near?.(f.p[0], f.p[1], 24) ?? []) if (v.size.z > 2) out.push(carBlock(v));
    return out;
  }

  private route(to: XZ, speed: number, done?: () => void, must = false) {
    const f = this.f, blocks = this.blocks(), g = this.yard.g.sites;
    let way: XZ[] = [to];
    const n = Math.ceil(dist(f.p, to));
    let hit = false;
    for (let i = 1; i < n && !hit; i++) { const p: XZ = [f.p[0] + ((to[0] - f.p[0]) * i) / n, f.p[1] + ((to[1] - f.p[1]) * i) / n]; hit = blocks.some((b) => gapTo(b, p) < 0.3); }
    if ((hit || must) && typeof g?.solidAt === 'function') {
      const ground: Ground = { solid: (p) => !!g.solidAt(p[0], p[1]), fenced: (a, b) => g.fenced(a, b) };
      const found = findPath(f.p, to, blocks, ground, 5);
      if (found && found.length > 1) way = found.slice(1); else if (must) return false;
    } else if (must) return false;
    const leg = (i: number) => { const p = way[i]; f.walk(() => p, speed, i < way.length - 1 ? () => leg(i + 1) : done); };
    leg(0);
    return true;
  }

  setAround(around: () => Block[]) { this.around = around; }

  drop() {
    if (this.gone) return;
    this.gone = true; this.yard.folk.delete(this);
    const ch = this.f.ch;
    this.f.each = undefined;
    forget(ch); ch.object.removeFromParent(); ch.dispose();
  }
}

export const carBlock = (v: Vehicle): Block => ({ at: [v.position.x, v.position.z], yaw: v.yaw, hw: v.size.x / 2, hl: v.size.z / 2 });
