
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Anim, Character, CharactersService } from '../../characters/api.ts';
import type { PlayerService } from '../../player/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, dist } from '../nav.ts';
import { abreast, type Abreast } from '../ncrowd/abreast.ts';
import { Framing } from './frame.ts';
import { ahead, lengthOf, openBearing, toLocal, toWorld, wayRound, wayTo, type Ground, type V3 } from './ground.ts';
import { SAY } from './lines.ts';
import { kneelSpot, PAIR, pairView, type Pair } from './pair.ts';

export type Kind = 'ticket' | 'escort' | 'takedown';
export const kindFor = (level: number): Kind => (level <= 1 ? 'ticket' : level <= 3 ? 'escort' : 'takedown');

export interface Cast { id: number; position: V3; yaw: number; state: string; ch: Character; speed: number; anim: string; car?: { v: Vehicle } | null }
export interface Cruiser { v: Vehicle; d: { x: number; z: number; speed: number }; mode: string; crew?: number; pulling?: boolean }

export interface Stage extends Ground {
  player(): PlayerService;
  chars(): CharactersService | undefined;
  eye(): V3;
  cops(): readonly Cast[];
  cars(): readonly Cruiser[];
  anim(c: Cast, a: Anim, speed?: number): void;
  deploy(c: Cruiser): void;
  say(text: string): void;
  sound(name: string, at: V3, volume?: number): void;
  letGoHere(at: V3): boolean;
  clear(x: number, z: number, r: number, draw: boolean): () => void;
  rng(): number;
  pair?: Pair;
}

export const REACH = 1.2, OPEN = 0.25, CLIMB = 1, LATEST = 7.2, SKIP = 1.5;
const QUICK = 0.55;
const FAST = 6.5, WALK = 1.45, FAR = 22;

interface Part { c: Cast; way: XZ[]; pace: number; pose: Anim; face: XZ | null; arrived: boolean; pointed: boolean }
type Phase = 'reach' | 'open' | 'climb' | 'act' | 'walk' | 'over';
interface Beat { at: number; run: () => void }

interface Scene {
  kind: Kind; fine: number; phase: Phase; t: number; total: number;
  at: V3; yaw: number; shown: number;
  lead: Part; others: Map<Cast, Part>;
  rode: Vehicle | null; door: { x: number; z: number } | null;
  mark: XZ;
  beats: Beat[]; length: number;
  walk: XZ | null; walked: number; side: number; ride: Cruiser | null;
  abreast?: Abreast;
  lying: boolean; pinned: boolean;
  view: Framing | null; done: () => void;
  skipped: boolean; stopped: boolean;
  hauled?: Vehicle;
}

export class Arrest {
  private S: Stage;
  scene: Scene | null = null;
  constructor(S: Stage) { this.S = S; }

  get lead() { return this.scene?.lead.c; }
  get kind(): Kind | null { return this.scene?.kind ?? null; }
  get here() { return this.scene?.kind === 'ticket'; }
  get skippable() { const s = this.scene; return !!s && s.total > SKIP && s.phase !== 'over'; }

  private pick(a: string[]) { return a[Math.floor(this.S.rng() * a.length)]; }
  private has(a: Anim, or: Anim): Anim { return this.S.chars()?.clipInfo?.(a) ? a : or; }
  private cuffed(or: Anim): Anim { return this.has('cuffed' as string as Anim, or); }

  begin(level: number, fine: number, rode: Vehicle | null, pinned = false): boolean {
    this.end();
    const S = this.S, P = S.player(), spot = P.lead?.();
    if (!spot || P.vehicle || !P.character || P.cameraShotActive) return false;
    let at = { x: spot.x, y: spot.y, z: spot.z };
    let kind = kindFor(level);
    if (kind === 'ticket' && (pinned || !S.letGoHere(at))) kind = 'escort';
    if (pinned) kind = 'takedown';
    const hauled = rode && !pinned && S.pair?.on() ? rode : null;
    if (hauled && kind === 'ticket') {
      const by = this.nearest(at);
      S.pair!.drop(hauled);
      const to = P.lead?.();
      if (to) at = { x: to.x, y: to.y, z: to.z };
      if (this.stage(kind, fine, rode, pinned, at)) return true;
      if (by && !P.boarding) S.pair!.start(hauled, by.ch);
      return false;
    }
    return this.stage(kind, fine, rode, pinned, at, hauled);
  }

  private nearest(at: V3) {
    const gap = (c: Cast) => dist(c.position.x, c.position.z, at.x, at.z);
    return this.S.cops().filter((c) => c.state === 'hold' && Math.abs(c.position.y - at.y) < 2.5).sort((a, b) => gap(a) - gap(b))[0] ?? null;
  }

  private stage(kind: Kind, fine: number, rode: Vehicle | null, pinned: boolean, at: V3, hauled: Vehicle | null = null): boolean {
    const S = this.S, P = S.player();
    const seated = rode && P.boarding === 'exit' ? rode : null;

    const near = (c: Cruiser) => dist(c.d.x, c.d.z, at.x, at.z);
    const cars = S.cars().filter((c) => c.mode !== 'patrol' && c.mode !== 'leave' && near(c) < 45).sort((a, b) => near(a) - near(b));
    for (const c of cars) if (Math.abs(c.d.speed) < 8) { c.mode = 'parked'; c.pulling = false; }
    const gap = (c: Cast) => dist(c.position.x, c.position.z, at.x, at.z);
    const able = () => S.cops().filter((c) => c.state === 'hold' && gap(c) < FAR && Math.abs(c.position.y - at.y) < 2).sort((a, b) => gap(a) - gap(b));
    const want = kind === 'takedown' ? 3 : 1;
    for (const c of cars) {
      if (able().filter((o) => gap(o) < 12).length >= want) break;
      if (c.mode === 'parked' && (c.crew ?? 0) > 0 && near(c) < (kind === 'takedown' ? 20 : 12)) {
        S.deploy(c);
        for (const o of S.cops()) if (o.state === 'chase') o.state = 'hold';
      }
    }
    const cops = able();
    if (!cops.length) return false;

    const lead = cops[0], o = lead.position;
    const s: Scene = {
      kind, fine, phase: 'reach', t: 0, total: 0, at, yaw: P.yaw, shown: P.yaw, lead: this.part(lead), others: new Map(),
      rode: seated, door: null, mark: [o.x, o.z], beats: [], length: 0, walk: null, walked: 0, side: 1,
      ride: cars.find((c) => c.mode === 'parked' && near(c) < 30) ?? null, lying: false, pinned, view: null, done: () => {}, skipped: false, stopped: false,
    };
    if (hauled) return this.haul(s, hauled, cops);
    if (!this.lay(s)) return false;

    let first = this.firstStop(s);
    if (seated) {
      const [lx, lz] = toLocal(seated, at.x, at.z), side = Math.sign(lx) || -1, hw = seated.size.x / 2;
      s.door = { x: side * 0.4, z: seated.seat?.z ?? lz };
      const stops = [[hw + 0.55, lz + 1.15], [hw + 0.6, lz + 1.7], [hw + 0.9, lz + 1.3], [hw + 0.7, lz - 1.5]].map(([x, z]) => toWorld(seated, side * x, z));
      first = stops.find((q) => S.can(at.x, at.z, q[0], q[1], at.y)) ?? first;
    }
    let chosen: Cast | null = null;
    for (const c of cops.slice(0, 3)) {
      const from: XZ = [c.position.x, c.position.z], way = wayRound(S, from, first, at.y, [at.x, at.z], 0.6);
      if (!way || lengthOf(from, way) > REACH * FAST) continue;
      chosen = c; s.lead = this.part(c); this.send(s.lead, way, REACH); break;
    }
    if (!chosen) return false;

    this.scene = s;
    this.frame(s);
    if (s.kind === 'escort' && s.walk && s.view) {
      const end = s.walk, spot = (q: Abreast): XZ => this.beside(at.x, at.z, s.yaw, q.side, 0.6, 0.3);
      const way = (q: Abreast) => wayRound(S, [chosen.position.x, chosen.position.z], spot(q), at.y, [at.x, at.z], 0.6);
      const pick = abreast(s.view.bearing - s.yaw, s.side, (q) => {
        const m = spot(q), e = this.beside(end[0], end[1], s.yaw, q.side, q.back, q.off);
        return S.can(at.x, at.z, m[0], m[1], at.y) && S.can(m[0], m[1], e[0], e[1], at.y) && !!way(q);
      });
      if (pick) { s.side = pick.side; s.mark = spot(pick); s.abreast = pick; if (!seated) this.send(s.lead, way(pick)!, REACH); }
    }
    if (s.lying && s.view && Math.sin(s.view.bearing - s.yaw) * s.side > 0.3) {
      const m = this.beside(at.x, at.z, s.yaw, -s.side, -0.5, 0.8);
      if (S.can(at.x, at.z, m[0], m[1], at.y)) { s.side = -s.side; s.mark = m; }
    }
    this.place(s, cops.filter((c) => c !== chosen));
    const eye = s.view?.pose.from ?? at;
    s.done = S.clear((at.x + eye.x) / 2, (at.z + eye.z) / 2, 6, kind !== 'ticket');
    if (seated) {
      P.lead?.(null, undefined, 0);
      seated.doors?.close();
      S.say(this.pick(kind === 'takedown' ? SAY.outHard : SAY.out));
    } else {
      P.character.oneShot?.(null);
      if (!pinned) P.character.play(kind === 'takedown' ? 'cower' : 'idle');
      if (kind === 'takedown' && !pinned) S.say(this.pick(SAY.down));
    }
    return true;
  }

  private haul(s: Scene, v: Vehicle, cops: Cast[]): boolean {
    const S = this.S, P = S.player(), by = this.nearest(s.at);
    if (!by || !S.pair!.start(v, by.ch)) return false;
    s.hauled = v; s.at = kneelSpot(v, s.at.y); s.yaw = v.yaw;
    s.lead = this.part(by); s.lead.arrived = true; s.mark = [s.at.x, s.at.z];
    this.scene = s;
    if (P.cameraShot) { s.view = Framing.find(S, pairView(v, s.at), S.eye(), [], true); this.show(s, 0.6); }
    this.place(s, cops.filter((c) => c !== by));
    const eye = s.view?.pose.from ?? s.at;
    s.done = S.clear((s.at.x + eye.x) / 2, (s.at.z + eye.z) / 2, 6, true);
    P.character.oneShot?.(null);
    this.go(s, 'act');
    S.say(this.pick(s.kind === 'takedown' ? SAY.outHard : SAY.out));
    this.beat(s, PAIR.grab, () => S.sound('cloth', s.at, 1));
    this.beat(s, PAIR.cuff, () => { this.cuff(s); S.say(this.pick(SAY.held)); });
    this.beat(s, PAIR.cuff + 0.5, () => { const p = [...s.others.values()].find((q) => q.arrived); if (p) p.pose = this.has('phone_call', 'phone'); });
    s.length = PAIR.end;
    return true;
  }

  private part(c: Cast): Part { return { c, way: [], pace: 0, pose: 'idle', face: null, arrived: false, pointed: false }; }

  private send(p: Part, way: XZ[], within: number, least = 1.8) {
    const l = lengthOf([p.c.position.x, p.c.position.z], way);
    p.way = way; p.arrived = false;
    p.pace = clamp(l / Math.max(0.2, within), least, FAST);
  }

  private lay(s: Scene): boolean {
    const S = this.S, { x, y, z } = s.at, o = s.lead.c.position;
    const to = s.rode ? s.rode.yaw + Math.PI : yawFromDir(o.x - x, o.z - z);
    switch (s.kind) {
      case 'ticket': {
        const a = openBearing(S, x, z, y, to, 1.3);
        if (a === null) return false;
        s.yaw = a; s.mark = ahead(x, z, a, 1.05);
        return true;
      }
      case 'escort': {
        const goal = s.ride ? this.rearDoor(s) : null;
        const aim = goal ? yawFromDir(goal[0] - x, goal[1] - z) : to + Math.PI;
        const far = goal ? clamp(dist(x, z, goal[0], goal[1]), 0, 4.2) : 3.6;
        for (const len of [far, 2.4, 1.4]) {
          if (len < 1.2) continue;
          for (const t of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 2, -2, Math.PI]) {
            const a = aim + t, end = ahead(x, z, a, len);
            if (!S.can(x, z, end[0], end[1], y)) continue;
            for (const side of [1, -1]) {
              const m = this.beside(x, z, a, side, 0.6, 0.15), e = this.beside(end[0], end[1], a, side, 0.5, 0.5);
              if (S.can(x, z, m[0], m[1], y) && S.can(m[0], m[1], e[0], e[1], y)) {
                s.yaw = a; s.side = side; s.mark = m; s.walk = end;
                if (Math.abs(t) > 1) s.ride = null;
                return true;
              }
            }
          }
        }
        const a = openBearing(S, x, z, y, to, 0.8);
        if (a === null) return false;
        s.yaw = a + Math.PI; s.mark = ahead(x, z, a, 0.65); s.ride = null;
        return true;
      }
      case 'takedown': {
        if (s.pinned) { s.mark = [o.x, o.z]; return true; }
        for (const t of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI]) {
          const a = to + t, head = ahead(x, z, a, 1.7);
          if (!S.can(x, z, head[0], head[1], y)) continue;
          for (const side of [1, -1]) {
            const m = this.beside(x, z, a, side, -0.5, 0.8);
            if (S.can(x, z, m[0], m[1], y)) { s.yaw = a; s.side = side; s.mark = m; s.lying = this.has('tumble_forward', 'kneel') === 'tumble_forward'; return true; }
          }
        }
        const a = openBearing(S, x, z, y, to, 0.9);
        if (a === null) return false;
        s.yaw = a + Math.PI; s.mark = ahead(x, z, a, 0.7);
        return true;
      }
      default: { const never: never = s.kind; return never; }
    }
  }

  private beside(x: number, z: number, yaw: number, side: number, back: number, off: number): XZ {
    const [bx, bz] = ahead(x, z, yaw, -back);
    return ahead(bx, bz, yaw + side * Math.PI / 2, off);
  }

  private rearDoor(s: Scene): XZ {
    const v = s.ride!.v, [lx] = toLocal(v, s.at.x, s.at.z);
    return toWorld(v, (Math.sign(lx) || 1) * (v.size.x / 2 + 0.9), v.size.z * 0.15);
  }

  private firstStop(s: Scene): XZ {
    if (s.kind !== 'takedown' || s.pinned) return s.mark;
    const { x, y, z } = s.at, o = s.lead.c.position, a = s.rode ? s.yaw : yawFromDir(o.x - x, o.z - z);
    const q = ahead(x, z, a, 1.9);
    return this.S.can(x, z, q[0], q[1], y) ? q : s.mark;
  }

  private frame(s: Scene) {
    const S = this.S, P = S.player();
    if (!P.cameraShot) return;
    const { x, y, z } = s.at;
    if (s.rode) {
      const v = s.rode, side = Math.sign(toLocal(v, x, z)[0]) || -1;
      const [fx, fz] = toWorld(v, side * (v.size.x / 2 + 1), toLocal(v, x, z)[1] + 0.5);
      s.view = Framing.find(S, { at: { x: fx, y, z: fz }, yaw: v.yaw - side * (Math.PI / 2 + 0.5), range: 5.2, high: 1.7, mid: 0.9 }, S.eye(), [], true);
    } else s.view = this.actView(s);
    this.show(s, 0.6);
  }

  private actView(s: Scene) {
    const { x, y, z } = s.at, others = [...s.others.values()].map((p): XZ => p.way[p.way.length - 1] ?? [p.c.position.x, p.c.position.z]);
    const [mx, mz] = s.kind === 'ticket' ? ahead(x, z, s.yaw, 0.5) : s.lying ? ahead(x, z, s.yaw, 0.6) : ahead(x, z, s.yaw, -0.25);
    const at = { x: mx, y, z: mz };
    if (s.kind === 'escort') return Framing.find(this.S, { at, yaw: s.yaw + s.side * 1.05, range: 4.8, high: 1.5, mid: 0.95 }, this.S.eye(), others);
    if (s.kind === 'takedown') return Framing.find(this.S, { at, yaw: s.yaw - s.side * 1.3, range: 5.6, high: 2.3, mid: 0.6 }, this.S.eye(), others);
    return Framing.find(this.S, { at, yaw: s.yaw + 1.35, range: 4.7, high: 1.5, mid: 0.95 }, this.S.eye(), others);
  }

  private show(s: Scene, blend: number) {
    const v = s.view;
    if (v) this.S.player().cameraShot?.(() => (this.scene === s ? v.pose : null), { blend, seconds: 12 });
  }

  private place(s: Scene, cops: Cast[]) {
    const S = this.S, { x, y, z } = s.at, taken: XZ[] = [s.mark];
    const ring = s.kind === 'takedown', r = ring ? 2.3 : 2.8, most = ring ? 5 : 3;
    const poses: Anim[] = ring ? ['point', 'guard', 'point', 'calm_down', 'guard'] : s.kind === 'escort' ? ['hands_on_hips', 'phone_call', 'idle'] : ['hands_on_hips', 'idle', 'phone'];
    const barred = (a: number, b: number | undefined, w: number) => b !== undefined && Math.abs(wrapAngle(a - b)) < w;
    let n = 0;
    for (const c of cops) {
      const p = this.part(c), from: XZ = [c.position.x, c.position.z];
      s.others.set(c, p);
      p.pose = this.has(poses[n % poses.length], 'idle');
      const a0 = yawFromDir(from[0] - x, from[1] - z);
      if (n < most) for (const t of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5]) {
        const a = a0 + t;
        if (barred(a, s.view?.bearing, 1.15) || (s.walk && barred(a, s.yaw, 0.8))) continue;
        const q = ahead(x, z, a, r);
        if (taken.some((m) => dist(m[0], m[1], q[0], q[1]) < 1.4) || !S.can(x, z, q[0], q[1], y)) continue;
        const way = wayRound(S, from, q, y, [x, z], 1.3);
        if (!way) continue;
        taken.push(q); this.send(p, way, 2.2, 2.2); n++;
        break;
      }
      if (!p.way.length) {
        p.arrived = true; p.pose = this.has('hands_on_hips', 'idle');
        if (barred(a0, s.view?.bearing, 0.9)) for (const t of [1.6, -1.6]) {
          const q = ahead(from[0], from[1], a0 + t, 2.5);
          if (S.can(from[0], from[1], q[0], q[1], y)) { this.send(p, [q], 1.5, 2.2); break; }
        }
      }
    }
  }

  private go(s: Scene, phase: Phase) { s.phase = phase; s.t = 0; s.beats = []; }
  private beat(s: Scene, at: number, run: () => void) { s.beats.push({ at, run }); s.beats.sort((a, b) => a.at - b.at); }

  skip() { if (this.skippable) this.scene!.skipped = true; }

  update(dt: number): boolean {
    const s = this.scene;
    if (!s) return true;
    const S = this.S, P = S.player();
    s.t += dt; s.total += dt;
    if (s.phase !== 'over' && (s.skipped || s.total > LATEST || P.mode !== 'locked' || P.dead || !P.lead?.() || s.lead.c.state !== 'hold' || !S.cops().includes(s.lead.c))) this.finish(s);
    while (s.beats.length && s.beats[0].at <= s.t) s.beats.shift()!.run();
    switch (s.phase) {
      case 'reach':
        if (!s.rode && !s.pinned) this.turn(s, s.kind === 'escort' ? yawFromDir(s.lead.c.position.x - s.at.x, s.lead.c.position.z - s.at.z) : s.yaw, dt);
        if (s.lead.arrived || s.t > REACH + 0.2) {
          if (s.rode) {
            this.go(s, 'open');
            s.rode.doors?.set(s.door!, 1);
            S.sound('car_door_open', s.at, 0.8);
            s.lead.pose = 'interact';
          } else this.act(s);
        }
        break;
      case 'open':
        if (s.t >= OPEN) { this.go(s, 'climb'); P.lead?.(null, undefined, QUICK / CLIMB); s.lead.pose = s.kind === 'takedown' ? this.has('guard', 'idle') : 'idle'; }
        break;
      case 'climb':
        if (P.boarding !== 'exit' || s.t > CLIMB + 1) {
          s.rode?.doors?.set(s.door!, 0); s.door = null;
          S.sound('car_door', s.at, 0.7);
          s.at = { x: P.position.x, y: P.position.y, z: P.position.z }; s.shown = P.yaw;
          P.character.play(s.kind === 'takedown' ? 'cower' : 'idle');
          if (s.kind === 'takedown') S.say(this.pick(SAY.down));
          const way = wayRound(S, [s.lead.c.position.x, s.lead.c.position.z], this.firstStop(s), s.at.y, [s.at.x, s.at.z], 0.55);
          if (way) this.send(s.lead, way, 0.5, 2.4);
          this.act(s);
        }
        break;
      case 'act':
        if (s.hauled) { if (s.t >= s.length || !S.pair?.on()) this.finish(s); break; }
        if (!s.pinned) this.turn(s, s.yaw, dt);
        if (s.t >= s.length) { if (s.walk) this.setOff(s); else this.finish(s); }
        break;
      case 'walk':
        this.escort(s, dt);
        if (s.t >= s.length) this.finish(s);
        break;
      case 'over':
        if (s.walk && s.walked > 0 && !s.skipped) this.escort(s, dt);
        break;
      default: { const never: never = s.phase; void never; }
    }
    s.view?.update(dt, s.walked > 0 ? P.position : undefined);
    return s.phase === 'over';
  }

  private turn(s: Scene, yaw: number, dt: number) {
    const d = wrapAngle(yaw - s.shown);
    if (Math.abs(d) < 0.01) return;
    s.shown = wrapAngle(s.shown + clamp(d, -7 * dt, 7 * dt));
    this.S.player().lead?.(null, s.shown);
  }

  private gesture(ch: Character, a: Anim, seconds?: number) { if (this.S.chars()?.clipInfo?.(a)) ch.oneShot?.(a, { seconds, upper: false }); }

  private cuff(s: Scene) { this.S.sound('handcuffs', s.at, 1); this.S.player().shake?.(0.12); }

  private act(s: Scene) {
    const S = this.S, ch = S.player().character, L = s.lead, quick = s.rode ? 0.7 : 1;
    this.go(s, 'act');
    switch (s.kind) {
      case 'ticket': {
        const paid = s.fine > 0;
        S.say(this.pick(paid ? SAY.ticket : SAY.warning));
        L.pose = paid ? 'phone' : 'talk';
        ch.play('idle');
        this.beat(s, 0.2, () => this.gesture(ch, 'apologize', 1.2));
        if (paid) {
          this.beat(s, 1.5, () => { L.pose = 'idle'; this.gesture(L.c.ch, 'handoff', 1.1); this.gesture(ch, 'receive', 1.1); S.say(this.pick(SAY.hand)); });
          this.beat(s, 2.05, () => S.sound('paper', s.at, 1.2));
          this.beat(s, 2.6, () => { this.gesture(L.c.ch, 'nod', 0.8); this.gesture(ch, 'shake_head', 0.8); });
          s.length = 3.3;
        } else {
          this.beat(s, 1.4, () => { L.pose = 'idle'; this.gesture(L.c.ch, 'point', 1); this.gesture(ch, 'nod', 0.9); });
          s.length = 2.5;
        }
        break;
      }
      case 'escort': {
        S.say(this.pick(SAY.cuff));
        ch.play('idle');
        L.pose = 'interact';
        this.beat(s, 0.5 * quick, () => { S.sound('cloth', s.at, 1); ch.impact?.(L.c.position, 0.4); });
        this.beat(s, 0.8 * quick, () => { this.cuff(s); const a = this.cuffed('idle'); if (a !== 'idle') ch.play(a); });
        s.length = (s.walk ? 1.6 : 2.4) * quick;
        break;
      }
      case 'takedown': {
        if (s.pinned) {
          void S.player().perform?.('down', 10, { hold: true });
          L.pose = this.has('kneel', 'interact');
          this.beat(s, 0.8, () => this.cuff(s));
          s.length = 2.6;
          break;
        }
        ch.play('cower');
        this.gesture(L.c.ch, 'point', 0.9);
        const wait = 0.8 * quick;
        this.beat(s, wait, () => {
          ch.play(s.lying ? 'tumble_forward' : this.has('kneel', 'cower'));
          const way = wayRound(S, [L.c.position.x, L.c.position.z], s.mark, s.at.y, [s.at.x, s.at.z], 0.6) ?? wayTo(S, [L.c.position.x, L.c.position.z], s.mark, s.at.y);
          if (way) this.send(L, way, 0.7, 2.4);
          L.pose = s.lying ? this.has('kneel', 'interact') : 'interact';
          if (s.lying) L.face = ahead(s.at.x, s.at.z, s.yaw, 0.6);
        });
        if (s.lying) this.beat(s, wait + 0.4, () => S.sound('body_fall', s.at, 0.6));
        this.beat(s, wait + 1.1, () => { this.cuff(s); S.say(this.pick(SAY.held)); });
        this.beat(s, wait + 1.6, () => { const p = [...s.others.values()].find((q) => q.arrived); if (p) p.pose = this.has('phone_call', 'phone'); });
        s.length = wait + (s.rode ? 2.2 : 2.6);
        break;
      }
      default: { const never: never = s.kind; void never; }
    }
  }

  private setOff(s: Scene) {
    const S = this.S, ch = S.player().character, L = s.lead, len = dist(s.at.x, s.at.z, s.walk![0], s.walk![1]);
    this.go(s, 'walk');
    s.length = Math.min(s.rode ? 2 : 2.6, len / WALK);
    ch.play(this.cuffed('walk'), WALK);
    L.way = []; L.arrived = true; L.pose = 'interact';
    L.c.ch.oneShot?.('interact', { seconds: s.length + 1.5, upper: true });
    S.say(this.pick(s.ride ? SAY.walk : SAY.walkOff));
    if (s.ride) {
      const g = this.rearDoor(s);
      if (dist(g[0], g[1], s.walk![0], s.walk![1]) < 3) s.ride.v.doors?.set({ world: { x: g[0], z: g[1] } }, 1);
    }
  }

  private escort(s: Scene, dt: number) {
    const P = this.S.player(), p = P.position, [tx, tz] = s.walk!, l = dist(p.x, p.z, tx, tz);
    if (s.stopped) return;
    if (l < 0.05) { this.halt(s); return; }
    const k = Math.min(l, WALK * dt), x0 = p.x, z0 = p.z;
    s.shown = s.yaw;
    P.lead?.({ x: x0 + ((tx - x0) / l) * k, y: p.y, z: z0 + ((tz - z0) / l) * k }, s.yaw);
    const moved = dist(x0, z0, p.x, p.z);
    if (moved < 1e-4 && dt > 0) { this.halt(s); return; }
    s.walked += moved;
  }
  private halt(s: Scene) {
    if (s.phase === 'walk') s.length = Math.min(s.length, s.t + 0.4);
    s.stopped = true;
    this.S.player().character.play(this.cuffed('idle'));
    s.lead.c.ch.oneShot?.(null);
  }

  private finish(s: Scene) {
    this.go(s, 'over');
    if (s.door && s.rode) { s.rode.doors?.set(s.door, 0); s.door = null; }
    if (s.kind === 'ticket') this.S.player().lead?.(null, undefined, 4);
  }

  move(c: Cast, dt: number): boolean {
    const s = this.scene;
    if (!s || c.state !== 'hold') return false;
    const o = c.position, P = this.S.player().position;
    const p = c === s.lead.c ? s.lead : s.others.get(c);
    c.speed = 0;
    let face: number | null = null, moving = 0;
    if (s.hauled && p === s.lead) {
      this.S.anim(c, 'idle'); c.ch.update(dt);
      return true;
    }
    if (!p) {
      if (dist(o.x, o.z, P.x, P.z) > 120) return false;
      face = yawFromDir(P.x - o.x, P.z - o.z);
      this.S.anim(c, 'idle');
    } else if (p === s.lead && s.walked > 0 && !s.stopped && s.walk) {
      const k = Math.min(1, s.walked / 0.8), b0 = s.abreast ? 0.3 : 0.15, [tx, tz] = this.beside(P.x, P.z, s.yaw, s.side, 0.6 + ((s.abreast?.back ?? 0.5) - 0.6) * k, b0 + ((s.abreast?.off ?? 0.45) - b0) * k);
      o.x = tx; o.z = tz; o.y = this.S.height(tx, tz, o.y);
      face = s.yaw - s.side * 0.3; moving = WALK;
    } else if (p.way.length) {
      let left = p.pace * dt;
      while (left > 0 && p.way.length) {
        const [tx, tz] = p.way[0], l = dist(o.x, o.z, tx, tz);
        if (l > 0.02) face = yawFromDir(tx - o.x, tz - o.z);
        if (l <= left) { o.x = tx; o.z = tz; left -= l; p.way.shift(); } else { o.x += ((tx - o.x) / l) * left; o.z += ((tz - o.z) / l) * left; left = 0; }
      }
      o.y = this.S.height(o.x, o.z, o.y);
      moving = p.pace;
      if (!p.way.length) p.arrived = true;
    } else {
      const [fx, fz] = p.face ?? [s.walked > 0 ? P.x : s.at.x, s.walked > 0 ? P.z : s.at.z];
      face = yawFromDir(fx - o.x, fz - o.z);
    }
    if (face !== null) c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(face - c.yaw), -9 * dt, 9 * dt));
    if (moving) this.S.anim(c, moving > 5.8 ? 'sprint' : moving > 2.6 ? 'run' : 'walk', moving);
    else if (p) {
      if (p.pose !== 'point') this.S.anim(c, p.pose);
      else { this.S.anim(c, 'idle'); if (!p.pointed) { p.pointed = true; this.gesture(c.ch, 'point', 2.4); } }
    }
    c.ch.object.position.set(o.x, o.y, o.z);
    c.ch.object.rotation.y = c.yaw;
    c.ch.update(dt);
    return true;
  }

  farewell() { return this.pick(this.scene?.fine ? SAY.letGo : SAY.letGoFree); }

  end() {
    const s = this.scene;
    if (!s) return;
    this.scene = null;
    s.done();
    if (s.door) s.rode?.doors?.set(s.door, 0);
    s.ride?.v.doors?.close();
    for (const p of [s.lead, ...s.others.values()]) if (this.S.cops().includes(p.c)) { p.c.ch.oneShot?.(null); p.c.anim = ''; }
    const P = this.S.player();
    if (s.view) P.cameraShot?.(null, { blend: s.kind === 'ticket' ? 0.7 : 0 });
    if (P.mode === 'locked' && !P.dead) { P.character.oneShot?.(null); if (P.boarding !== 'exit') P.character.play('idle'); }
  }
}
