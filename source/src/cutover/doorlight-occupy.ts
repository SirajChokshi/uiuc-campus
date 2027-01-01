import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { Hooks } from './doorlight-hooks.ts';
import { BounceAhead, walled } from './doorlight-ahead.ts';
import { DoorLamps } from './doorlight-lamps.ts';
import { LateModel } from './doorlight-late.ts';
import { suspendLive } from './doorlight-live.ts';
import type { Occupy } from './doorlight-place.ts';



type Place = Occupy & { settle?(): void };
const gradeIn = (o: Occupy) => (o.heroGrade !== undefined ? o.heroGrade : o.grade) ?? null;
const surveyIn = (o: Occupy) => (o.authoredSurvey !== undefined ? o.authoredSurvey : o.survey) ?? null;
const GIVEN = ['heroGrade', 'authoredSurvey', 'roomGrade'] as const;
const HOP = 4;
const HELD = { value: 1, step: () => false, blend: () => {} };

export class Jumps {
  readonly list = new Set<(p: Any) => void>();
  watch(ctx: Ctx, env: Any) {
    const ev: Any = ctx.events, furnish = env.furnish;
    if (typeof furnish !== 'function' || typeof ev?.on !== 'function' || env.indoor) return;
    const h = new Hooks();
    let building = false;
    h.wrap(ev, 'on', (on: Any) => (name: string, fn: Any) => {
      if (name !== 'player:teleport' || !(building || (env.offer && env.host.atmo !== env.atmo))) return on.call(ev, name, fn);
      this.list.add(fn);
      const off = on.call(ev, name, fn);
      return () => { this.list.delete(fn); off(); };
    });
    h.wrap(env, 'furnish', (was: Any) => (...a: Any[]) => {
      building = true;
      try { return was.apply(env, a); } finally { building = false; if (env.indoor) h.off(); }
    });
  }
  tell() { for (const f of this.list) f({ x: 0, y: 0, z: 0 }); }
}

class Same {
  private ctx: Ctx;
  private hooks = new Hooks();
  private key = '';
  private group: Any = null;
  private survey: Any = null;
  private floor: Any = null;
  private of: Any = null;
  live = false;
  private owed = false;
  readonly late: LateModel;

  constructor(ctx: Ctx) { this.ctx = ctx; this.late = new LateModel(ctx); }

  hold(fx: { names: string[]; features: Any[] }) {
    this.live = true; this.owed = false;
    if (this.hooks.on) return;
    for (const n of ['roomsbounce', 'windowview']) {
      const f = fx.features[fx.names.indexOf(n)];
      this.hooks.wrap(f, 'preRender', (was: Any) => (fr: Any) => this.show(n === 'windowview' ? () => this.late.run(() => was.call(f, fr)) : () => was.call(f, fr)));
    }
  }
  release() {
    this.live = false;
    if ((this.ctx.services.interiors as Any)?.inside) return;
    this.owed = !!this.key;
    if (!this.owed) this.drop();
  }
  drop() { this.hooks.off(); this.owed = false; this.late.forget(); this.key = ''; this.group = this.survey = this.floor = this.of = null; }

  private show(run: () => void) {
    const I: Any = this.ctx.services.interiors, s = I?.inside, f = I?.floor;
    if (!s || !f) { if (!this.live && !this.owed) this.drop(); run(); return; }
    this.owed = false;
    const key = `${s.building.id}|${f.level}`;
    if (key !== this.key) {
      if (!this.live) { this.drop(); run(); return; }
      this.key = key; this.group = f.group; this.survey = I.authoredSurvey ?? null; this.floor = this.of = null;
    }
    const now = I.authoredSurvey ?? null;
    if (!this.survey && now) this.survey = now;
    const swapF = f.group !== this.group && !!this.group, swapS = !!now && !!this.survey && now !== this.survey && now.id === this.survey.id;
    if (!swapF && !swapS) { run(); return; }
    if (swapF) {
      if (this.of !== f) { this.of = f; this.floor = Object.create(f); this.floor.group = this.group; }
      I.floor = this.floor;
    }
    const d = swapS ? Object.getOwnPropertyDescriptor(I, 'authoredSurvey') : undefined;
    if (swapS) Object.defineProperty(I, 'authoredSurvey', { configurable: true, get: () => this.survey });
    try { run(); } finally {
      I.floor = f;
      if (swapS) { if (d) Object.defineProperty(I, 'authoredSurvey', d); else delete I.authoredSurvey; }
    }
  }
}

export class Occupancy {
  readonly stats = { on: false, crossings: 0, hops: 0, lamps: null as Any, late: null as Any };
  readonly lamps: DoorLamps;
  readonly ahead: BounceAhead;
  place: Place | null = null;
  real = false;
  lost: () => void = () => {};
  private ctx: Ctx;
  private env: Any;
  private jumps: Jumps;
  private same: Same;
  private hooks = new Hooks();
  private setIndoors: (on: boolean) => void = () => {};
  private solve: () => void = () => {};
  private realBuilding: Any = null;
  private lit = { building: null as Any, shell: false, open: false };
  private depth = 0;
  private standing = false;
  private saved = { inside: false, building: null as Any, s: null as Any, f: null as Any };
  private proxy: Any = null;
  private proxyOf: Any = null;
  private amb = new THREE.Vector3();
  private day = new THREE.Vector3();
  private leak = 0;
  private seen = false;
  private last = new THREE.Vector3();
  private at: { x: number; y: number; z: number } | null = null;
  private drawing = false;
  private resume: () => void = () => {};

  constructor(ctx: Ctx, env: Any, jumps: Jumps) {
    this.ctx = ctx; this.env = env; this.jumps = jumps;
    this.same = new Same(ctx);
    this.stats.late = this.same.late.stats;
    this.ahead = new BounceAhead(ctx, env, this.same);
    this.lamps = new DoorLamps(env.lamps);
    this.stats.lamps = this.lamps.stats;
  }

  set roots(f: () => readonly THREE.Object3D[]) { this.same.late.roots = f; }

  private get I(): Any { return this.ctx.services.interiors; }
  private get id() { return this.place?.inside?.building?.id; }
  private get home() {
    const s = this.depth && this.standing ? this.saved.s : this.I?.inside, f = this.depth && this.standing ? this.saved.f : this.I?.floor;
    return this.real && !!s && !!f && s.building?.id === this.id;
  }

  holds = (x: number, y: number, z: number) => {
    const f = this.place?.floor;
    return !!f && this.env.room.contains(x, y, z, f.floorY - 0.5, f.floorY + (f.height || 3.2) + 0.5);
  };

  owns = (l: Any) => {
    const f = this.place?.floor;
    if (!f) return false;
    if (this.lamps.owns(l)) return true;
    if (this.lit.open) return false;
    const R = this.env.room, span = R.span?.value;
    return R.contains(l.x, l.y, l.z, Math.min(f.floorY - 0.5, span?.x ?? Infinity), Math.max(f.floorY + (f.height || 3.2) + 0.5, span?.y ?? -Infinity));
  };

  begin(p: Place, cut: boolean, at: { x: number; y: number; z: number } | null) {
    if (this.place) this.end();
    const env = this.env;
    if (!env.within || !this.I || !p.inside?.building || !p.floor) return false;
    this.resume = suspendLive(this.ctx, env);
    this.place = p; this.at = at;
    this.real = !!env.inside; this.realBuilding = env.building;
    this.seen = false;
    const home = this.home, fx = env.fx;
    this.ahead.adopt(p);
    this.same.hold(fx);
    this.install(fx);
    if (home) {
      this.lit = { building: env.building, shell: env.shell, open: env.open };
      this.calm();
      this.remember();
    } else {
      p.follow?.();
      this.enter(cut, false);
      if (cut) { env.snapLamps = true; this.jumps.tell(); }
      else env.lamps.timer = 0;
    }
    this.expected = p.lamps;
    this.lamps.start(p.lamps, this.real ? [] : this.gone(), this.real, this.holds, p.at ?? at ?? this.ctx.camera.position);
    this.last.copy(this.ctx.services.player?.position ?? this.ctx.camera.position);
    this.stats.on = true;
    return true;
  }

  swap(p: Place) {
    const o = this.place;
    if (!o || p.inside?.building?.id !== o.inside.building.id || p.floor?.level !== o.floor.level) return false;
    this.place = p;
    this.expected = p.lamps;
    this.env.solve();
    return true;
  }

  private expected: unknown;
  private gone() { const g = this.place?.gone; return (typeof g === 'function' ? g() : g) ?? []; }

  private calm() { const env = this.env; env.eased = false; env.lamps.linger = false; env.lamps.crossing = 0; env.room.on.value = 1; }

  private enter(fresh: boolean, keep = !fresh) {
    const env = this.env, R = env.room, snap = env.snapLamps;
    const a = R.ambient.value.clone(), d = R.day.value.clone(), leak = R.sunLeak.value;
    this.scope(() => {
      env.inside = !fresh; env.eased = false; env.open = false;
      this.setIndoors.call(env, true);
      this.lit = { building: env.building, shell: env.shell, open: env.open };
      this.calm();
    });
    env.snapLamps = snap;
    if (keep) { R.ambient.value.copy(a); R.day.value.copy(d); R.sunLeak.value = leak; }
    this.dress();
  }

  private install(fx: { names: string[]; features: Any[] }) {
    const env = this.env, H = this.hooks, I = this.I, adapt = env.adapt;
    adapt.step(true, 0, true);
    env.adapt = HELD;
    H.add(() => { env.adapt = adapt; });
    H.wrap(env, 'setIndoors', (was: Any) => { this.setIndoors = was; return (on: boolean) => this.told(!!on); });
    H.wrap(env, 'solve', (was: Any) => {
      this.solve = () => was.call(env);
      return () => {
        if (!env.within) { this.solve(); return; }
        this.scope(() => { this.solve(); this.dress(); });
      };
    });

    for (const k of GIVEN) {
      const own = Object.getOwnPropertyDescriptor(I, k);
      let proto: Any = Object.getPrototypeOf(I), d = own;
      while (!d && proto) { d = Object.getOwnPropertyDescriptor(proto, k); proto = Object.getPrototypeOf(proto); }
      if (own && !own.configurable) continue;
      let stored = own?.value;
      Object.defineProperty(I, k, {
        configurable: true, enumerable: d?.enumerable ?? false,
        get: () => (this.depth && this.standing ? this.given(k) : d?.get ? d.get.call(I) : stored),
        set: (v) => { if (d?.set) d.set.call(I, v); else stored = v; },
      });
      H.add(() => { if (own) Object.defineProperty(I, k, 'value' in own ? { ...own, value: stored } : own); else delete I[k]; });
    }

    const ev: Any = this.ctx.events;
    H.wrap(ev, 'emit', (was: Any) => (name: string, p: Any) => {
      if (name !== 'player:teleport' || !p || !(Math.hypot(p.x - this.last.x, p.y - this.last.y, p.z - this.last.z) <= HOP)) return was.call(ev, name, p);
      const set: Set<Any> | undefined = ev.handlers?.get(name), snap = env.snapLamps, mine = this.jumps.list;
      this.stats.hops++;
      const all = set ? [...set] : [];
      if (set) for (const f of mine) set.delete(f);
      try { was.call(ev, name, p); } finally {
        if (set) { const now = [...set]; set.clear(); for (const f of all) if (mine.has(f) || now.includes(f)) set.add(f); for (const f of now) set.add(f); }
        env.snapLamps = snap;
      }
    });

    fx.features.forEach((x, i) => {
      const n = fx.names[i];
      H.wrap(x, 'update', (was: Any) => (dt: number) => { if (env.within) this.scope(() => was.call(x, dt)); else was.call(x, dt); });
      for (const k of ['preRender', 'postRender']) {
        if (typeof x[k] !== 'function') continue;
        const people = k === 'preRender' && (n === 'roomspeople' || n === 'charshade'), bounce = k === 'preRender' && n === 'roomsbounce';
        H.wrap(x, k, (was: Any) => (f: Any) => {
          if (!this.standing || !(people || bounce || this.place!.within)) return was.call(x, f);
          const run = () => was.call(x, f);
          this.within(people ? () => this.sampled(run) : bounce ? () => this.walled(run) : run);
        });
      }
    });
  }

  private within(run: () => void) {
    const w = this.place?.within;
    if (!w) { run(); return; }
    let ran = false;
    this.place!.within!(() => { ran = true; run(); });
    if (!ran) run();
  }

  private walled(run: () => void) { walled(this.ctx, this.place?.clear, run); }

  private sampled(run: () => void) {
    const pos: THREE.Vector3 | undefined = this.ctx.services.player?.position, at = this.place?.at ?? this.at;
    if (!pos || !at) { run(); return; }
    const x = pos.x, y = pos.y, z = pos.z;
    pos.set(at.x, at.y, at.z);
    try { run(); } finally { pos.set(x, y, z); }
  }

  private given(k: (typeof GIVEN)[number]) {
    const p = this.place!;
    if (k === 'heroGrade') return gradeIn(p);
    if (k === 'roomGrade') return p.roomGrade ?? null;
    const s = surveyIn(p);
    if (!s || s.inside || p.within) return s;
    if (this.proxyOf !== s) { this.proxyOf = s; this.proxy = Object.create(s); Object.defineProperty(this.proxy, 'inside', { get: () => true }); }
    return this.proxy;
  }

  scope(run: () => void) {
    this.open();
    try { if (this.standing) this.within(run); else run(); } finally { this.close(); }
  }

  private open() {
    if (this.depth++) return;
    const env = this.env, I = this.I, p = this.place!, S = this.saved;
    S.inside = env.inside; S.building = env.building; S.s = I.inside; S.f = I.floor;
    this.standing = !this.home;
    env.inside = true; env.building = this.lit.building; env.shell = this.lit.shell; env.open = this.lit.open;
    if (this.standing) { I.inside = p.inside; I.floor = p.floor; }
  }
  private close() {
    if (!this.depth || --this.depth) return;
    const env = this.env, I = this.I, S = this.saved;
    env.inside = S.inside; env.building = S.building;
    if (this.standing) { I.inside = S.s; I.floor = S.f; }
    this.standing = false;
    S.building = S.s = S.f = null;
  }

  outside<T>(run: () => T): T {
    if (!this.depth) return run();
    const n = this.depth;
    this.depth = 1; this.close();
    try { return run(); } finally { if (this.place) { this.open(); this.depth = n; } }
  }

  private dress() {
    const p = this.place, R = this.env.room;
    if (!p || this.home) return;
    if (p.ambient) { R.ambient.value.copy(p.ambient); R.day.value.set(0, 0, 0); }
    else if (this.seen && p.ambient === undefined) { R.ambient.value.copy(this.amb); R.day.value.copy(this.day); }
    if (typeof p.leak === 'number') { if (p.leak <= 0) R.sunLeak.value = 0; else if (!(R.sunLeak.value > 0)) R.sunLeak.value = p.leak; }
    else if (this.seen) R.sunLeak.value = this.leak;
  }
  private remember() {
    const R = this.env.room;
    this.amb.copy(R.ambient.value); this.day.copy(R.day.value); this.leak = R.sunLeak.value; this.seen = true;
  }

  private told(on: boolean) {
    if (this.depth) { this.outside(() => this.told(on)); return; }
    const env = this.env, s = this.I?.inside;
    if (on && s && s.building?.id !== this.id) { const was = this.setIndoors; this.end(); this.lost(); was.call(env, on); return; }
    const was = this.real;
    if (!on && was) this.remember();
    this.real = on;
    this.realBuilding = on ? s?.building ?? env.building ?? this.lit.building : null;
    env.inside = on; env.building = this.realBuilding;
    if (on) env.leaving = 0;
    if (was !== on) {
      this.stats.crossings++;
      this.lamps.cross(on, () => this.gone());
      this.place?.settle?.();
    }
    if (on && this.home) this.enter(false);
    else if (was && !on) this.dress();
  }

  before() {
    const p = this.place;
    if (!p) return;
    const pl = this.ctx.services.player?.position;
    if (pl) this.last.copy(pl);
    if (!this.home) { p.follow?.(); this.dress(); }
    if (p.lamps !== this.expected) { this.expected = p.lamps; if (p.lamps) this.lamps.again(p.lamps); }
    this.lamps.frame(Math.max(0, this.env.frameDt));
  }
  enterFrame() {
    if (!this.place || this.drawing) return;
    this.drawing = true;
    this.open();
  }
  leaveFrame() {
    if (!this.drawing) return;
    this.drawing = false;
    if (this.place && !this.standing && this.real) this.remember();
    this.depth = Math.min(this.depth, 1);
    this.close();
  }

  end() {
    if (!this.place) return;
    this.leaveFrame();
    const env = this.env, real = this.real;
    this.hooks.off();
    this.place = null; this.stats.on = false;
    this.lamps.stop();
    this.same.release();
    this.proxy = this.proxyOf = null;
    env.inside = real; env.building = this.realBuilding;
    env.adapt.step(real, 0, true);
    if (real) { env.shell = this.lit.shell; env.open = this.lit.open; }
    else {
      env.shell = false; env.open = false; env.eased = false;
      env.room.clear(); env.room.sunLeak.value = 0;
      env.snapLamps = true;
      env.solve();
    }
    const resume = this.resume; this.resume = () => {};
    resume();
  }
}
