

import * as THREE from 'three/webgpu';
import type { Building } from '../../../core/data.ts';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import type { Ctx } from '../../../core/types.ts';
import type { AuthoredSurvey, FloorInfo, HeroGrade, InsideState } from '../../interiors/api.ts';
import { luminance } from '../atmosphere.ts';
import type { Env } from '../env.ts';
import type { Feature, Frame, Host, LightState } from '../features.ts';
import { U as PEOPLE } from '../features/charshade/light.ts';
import { placeOf, sunGain, type Place } from '../features/herolight/place.ts';
import { crispAt } from '../features/shadows/crisp.ts';
import { Adaptation, held } from '../threshold.ts';
import { smooth } from '../weather.ts';
import { CROSS, Progress, Sides, lerp } from './walkin-light-ease.ts';
import { LampMix, type LampSpec } from './walkin-light-lamps.ts';
import { ShadePace } from './walkin-light-shade.ts';
import { PeopleBlend } from './walkin-light-people.ts';
import { doorView, type DoorView } from './walkin-light-view.ts';
import { DoorVolume, type VolumePlan } from './walkin-light-volume.ts';
import { sillGap, type Sill } from './walkin-light-balance.ts';
import type { DoorCarry } from './walkin-light-carry.ts';
import { manyFixed } from './walkin-light-mask.ts';

type N = any;
type Inner = { [K in keyof Env]: Env[K] } & {
  inside: boolean; shell: boolean; open: boolean; eased: boolean; adapt: Adaptation; snapLamps: boolean; snap: boolean; building: Building | null;
  fx: { features: Feature[]; names: string[] }; solve(): void; host: Host; glare: number;
};

const TURN = 1.0;

export interface LitPlace {
  id: string;
  building: Building;
  level: number;
  grade: HeroGrade | null;
  survey: AuthoredSurvey | null;
  inside: InsideState;
  floor: FloorInfo;
  volume: VolumePlan;
  lamps: LampSpec[];
  gone?: () => (() => void)[];
  clear(ax: number, y: number, az: number, bx: number, bz: number): boolean;
  shown: boolean;
  ambient: THREE.Vector3 | null;
  leak: number;
  sun: { own(): number; shared: { value: number } } | null;
  within(run: () => void): void;
  early?: boolean;
  model?: THREE.Object3D;
  sill?: Sill;
  follow(): void;
}

const all = new WeakMap<object, DoorLight>();

export function doorLight(ctx: Ctx): DoorLight | null {
  const had = all.get(ctx);
  if (had) return had;
  const env = ctx.services.env as unknown as Inner | undefined;
  if (!env?.host?.room || !env.fx || !(env.adapt instanceof Adaptation) || ctx.config.capture) return null;
  const d = new DoorLight(ctx, env);
  all.set(ctx, d);
  return d;
}

export class DoorLight {
  readonly progress = new Progress();
  private ctx: Ctx; private env: Inner; private h: Host;
  private orig: Adaptation;
  private sides = new Sides();
  shade!: ShadePace;
  readonly lamps: LampMix;
  private volume: DoorVolume;
  readonly view: DoorView | null;
  private people: PeopleBlend | null = null;
  easing = false;
  private crossing = false;
  private walked = false;
  place: LitPlace | null = null;
  private grade: Place | null = null;
  private gain = 1;
  private sunRatio = 1;
  private leak = 0;
  private amb = new THREE.Vector3(); private day = new THREE.Vector3();
  private keepA = new THREE.Vector3(); private keepD = new THREE.Vector3();
  private held = false;
  private age = 0;
  private setIndoors: (on: boolean) => void;
  private solve: () => void;
  private lampUpdate: N; private lampInner: N;
  private fx = new Map<string, Feature>();
  private ahead = { id: '', quiet: false, clear: null as LitPlace['clear'] | null, same: (a: string, b: string) => this.same(a, b) };
  private share: N;
  private hooks = new Hooks();
  private eased: Adaptation;
  private first: Feature = { preRender: (f) => { this.early(f); this.carry(f); } };
  private last: Feature = { preRender: (f) => { (this.h.shared.walkinCarry as DoorCarry | undefined)?.steer(); this.late(f); } };
  private sills: Sill[] = [];
  private kept: { place: Place; survey: AuthoredSurvey; level: number; sill: Sill | null; inner?: Sill; fixed?: boolean } | null = null;
  private fixed = new WeakMap<object, boolean>();
  watch: ((on: boolean) => void) | null = null;

  constructor(ctx: Ctx, env: Inner) {
    this.ctx = ctx; this.env = env; this.h = env.host;
    this.orig = env.adapt;
    this.progress.jump(env.inside);
    this.lamps = new LampMix(this.h.lamps);
    this.volume = new DoorVolume(this.h.room);
    this.view = doorView(this.h);
    const self = this;
    this.share = {
      get t() { return self.progress.t; }, get k() { return self.progress.k; },
      cover: (c: { overcast: number; cloudy: number }) => { const o = 1 - self.progress.k; return { overcast: c.overcast * o, cloudy: c.cloudy * o }; },
      air: (u: N) => self.air(u),
    };
    this.eased = {
      get value() { return self.easing ? self.progress.k : self.orig.value; },
      step: (inside: boolean, dt: number, snap: boolean) => {
        if (!this.easing) return this.orig.step(inside, dt, snap);
        if (snap) { this.cut(inside); return true; }
        return this.progress.step(dt);
      },
      blend: (look: N) => {
        if (this.easing) { this.sides.keep(env.inside, look); this.sides.mix(look, this.progress.k, env.inside); }
        else { if (this.place || this.crossing) this.sides.keep(env.inside, look); this.orig.blend(look); }
      },
    } as unknown as Adaptation;

    this.setIndoors = env.setIndoors;
    env.setIndoors = (on) => this.switch(!!on);
    this.solve = env.solve.bind(env);
    const L = this.h.lamps as N;
    this.lampUpdate = L.update.bind(L); this.lampInner = L.updateInner.bind(L);
    env.fx.names.forEach((n, i) => this.fx.set(n, env.fx.features[i]));
    if (this.fx.get('charshade')?.preRender) this.people = new PeopleBlend(PEOPLE);
    this.shade = new ShadePace(this.h.sun.cascades, () => this.easing || this.held, () => !!(this.env as N).frame?.snap);
    ctx.events.on('player:teleport', () => { if (!this.crossing && this.easing) this.cut(env.inside); });
  }

  private wake() {
    const H = this.hooks, env = this.env;
    if (H.on) return;
    env.adapt = this.eased;
    this.progress.jump(env.inside);
    this.shade.hook(H);
    H.put(env, 'solve', () => this.resolved());
    const L = this.h.lamps as N;
    H.put(L, 'update', (dt: number, cam: THREE.Camera, level: number, inside: N, snap: boolean) => {
      if (this.lamps.mixing && !snap) this.lamps.update(dt, cam, level);
      else { if (snap) this.lamps.end(); this.lampUpdate(dt, cam, level, inside, snap); }
      if (this.easing && !env.inside && !snap) {
        const aim = L.busy * Math.min(1, Math.max(0, level)), left = Math.max(this.progress.t * CROSS, dt);
        if (dt > 0) env.glare += (aim - env.glare) * Math.min(1, dt / left);
      }
    });
    H.put(L, 'updateInner', (dt: number, cam: THREE.Camera, inside: N, snap: boolean) => {
      if (this.lamps.split && !inside) { this.lamps.rooms(dt, cam, true, !env.inside); return; }
      if (inside && this.lamps.split) this.lamps.rooms(0, cam, false, false);
      this.lampInner(dt, cam, inside, snap);
    });
    const F = env.fx.features;
    for (const n of ['daybounce', 'dayovercast']) {
      const f = this.fx.get(n), s = f?.solve;
      if (f && s) H.put(f, 'solve', (st: LightState) => {
        const a = luminance(st.direct); s.call(f, st);
        if (a > 1e-5) this.sunRatio *= luminance(st.direct) / a;
      });
    }
    const sky = this.fx.get('sky'), ss = sky?.solve;
    if (sky && ss) H.put(sky, 'solve', (st) => { ss.call(sky, st); if (this.easing && !this.env.inside) this.h.post.occ.contact.value *= 1 - this.progress.k; });
    const people = this.fx.get('charshade'), pp = people?.preRender;
    if (people && pp) {
      const B = this.people!;
      H.put(people, 'preRender', (f) => { pp.call(people, f); if (this.easing || this.place || B.busy) B.apply(this.ctx.camera, f.dt, TURN); });
    }
    const bounce = this.fx.get('roomsbounce'), bp = bounce?.preRender;
    if (bounce && bp) H.put(bounce, 'preRender', (f) => {
      const p = this.place;
      if (p && !this.env.inside && (p.early || (p.shown && this.age > 2))) {
        this.ahead.quiet = !p.shown;
        try { this.standIn(p, () => bp.call(bounce, f)); } finally { this.ahead.quiet = false; }
      } else bp.call(bounce, f);
    });
    F.unshift(this.first); F.push(this.last);
    env.fx.names.unshift('walkin-early'); env.fx.names.push('walkin-late');
  }

  rest() {
    this.hold(null); this.sills = []; this.drop();
    if (!this.hooks.on) return;
    const E = this.env, { features: F, names } = E.fx;
    if (this.easing) { this.cut(E.inside); this.solve(); }
    this.people?.stop(); this.lamps.end(); this.shade.cut();
    this.crossing = this.walked = false;
    this.hooks.off(); E.adapt = this.orig;
    for (const [f, n] of [[this.first, 'walkin-early'], [this.last, 'walkin-late']] as const) {
      const i = F.indexOf(f); if (i >= 0) F.splice(i, 1);
      const j = names.indexOf(n); if (j >= 0) names.splice(j, 1);
    }
  }

  private same(a: string, b: string) {
    if (!a || !b) return false;
    const x = a.split('|'), y = b.split('|');
    x[2] = y[2] = '';
    return x.join('|') === y.join('|');
  }

  private standIn(p: LitPlace, run: () => void) {
    const I = this.ctx.services.interiors as N, st = this.h.state, was = { inside: I.inside, floor: I.floor }, s0 = [st.indoors, st.shell, st.building] as const;
    const leak = this.h.room.sunLeak.value;
    I.inside = p.inside; I.floor = p.floor;
    Object.defineProperty(I, 'authoredSurvey', { configurable: true, get: () => p.survey });
    Object.defineProperty(I, 'heroGrade', { configurable: true, get: () => p.grade });
    st.indoors = true; st.shell = this.h.sun.light.castShadow; st.building = p.building;
    this.h.room.sunLeak.value = p.leak;
    this.ahead.clear = p.clear;
    try { p.within(run); } finally {
      this.ahead.clear = null;
      delete I.authoredSurvey; delete I.heroGrade;
      I.inside = was.inside; I.floor = was.floor;
      [st.indoors, st.shell, st.building] = s0;
      this.h.room.sunLeak.value = leak;
    }
  }

   
  hold(p: LitPlace | null) {
    if (p === this.place) return;
    if (p) this.wake();
    const old = this.place;
    if (old && !this.env.inside) this.unlight();
    if (old && this.env.inside && this.volume.plan) { this.volume.restore(); this.volume.drop(); }
    this.place = p; this.held = false; this.age = 0;
    this.grade = p?.grade ? { ...placeOf(p.grade), daylight: 1 } : null;
    this.gain = this.grade ? sunGain(this.grade) : 1;
    this.expected = p?.lamps;
    this.lamps.expect(p?.lamps ?? [], p?.gone?.());
    this.ahead.id = p?.id ?? '';
    this.h.shared.walkinAhead = p ? this.ahead : undefined;
    if (!p && !this.easing) this.sides.forget();
    if (!p) this.view?.set(null, 0, 0, 0, 0);
  }

  before() {
    this.wake();
    const E = this.env;
    const R = this.h.room;
    this.crossing = true;
    if (E.inside) {
      this.age = 10;
      this.leak = R.sunLeak.value > 0 ? 1 : 0;
      this.amb.copy(R.ambient.value); this.day.copy(R.day.value);
      if (this.place && this.lamps.canSplit) this.lamps.liftInside();
    }
    if (!this.easing) {
      this.progress.jump(E.inside);
      this.sides.forget();
      this.solve();
      if (E.inside) { R.ambient.value.copy(this.amb); R.day.value.copy(this.day); }
    }
  }

  after() {
    this.crossing = false;
    const E = this.env;
    if (E.inside !== this.progress.inside) { this.progress.jump(E.inside); }
    if (E.inside && this.lamps.split) this.lamps.adopt(this.ctx.camera);
    if (!E.inside && this.lamps.split && !this.place?.shown) this.lamps.rooms(0, this.ctx.camera, false, true);
    this.shade.ask();
  }

  private switch(on: boolean) {
    const E = this.env, I = this.ctx.services.interiors as N;
    const g = on ? I?.floor?.group : null;
    const again = on && E.inside && this.walked && !this.crossing && !!g && (this.easing || !!this.place);
    if (!this.crossing && !again) {
      if (this.easing) this.cut(on);
      this.drop();
      if (this.lamps.split || this.volume.plan) { this.unlight(); this.volume.drop(); }
      this.walked = false; this.shade.cut();
      this.setIndoors(on);
      this.progress.jump(E.inside);
      return;
    }
    if (again) {
      g.userData.walked = true;
      try { this.setIndoors(on); } finally { g.userData.walked = false; }
      if (this.volume.plan && I.floor.level !== this.place?.level) { this.volume.drop(); this.held = false; } else this.volume.adopt();
      (this.h.lamps as N).linger = false; (this.h.lamps as N).crossing = 0;
      if (!this.easing) E.eased = false;
      return;
    }
    if (on === E.inside) {
      if (on && g && this.walked) { g.userData.walked = true; try { this.setIndoors(on); } finally { g.userData.walked = false; } this.volume.adopt(); }
      else if (on) this.setIndoors(on);
      return;
    }
    if (E.snapLamps || E.snap || E.open || (on && !g)) {
      this.cut(on); this.unlight(); this.volume.drop(); this.walked = false;
      this.setIndoors(on); this.progress.jump(E.inside);
      return;
    }
    this.easing = true; this.walked = on;
    this.progress.inside = on;
    this.h.shared.walkinLight = this.share;
    this.people?.start();
    E.eased = true;
    if (g) g.userData.walked = true;
    try { this.setIndoors(on); } finally { if (g) g.userData.walked = false; }
    if (on) this.volume.adopt();
    (this.h.lamps as N).linger = false; (this.h.lamps as N).crossing = 0;
    this.lamps.begin(on);
  }

  private cut(inside: boolean) {
    this.drop();
    this.easing = false; this.h.shared.walkinLight = undefined;
    this.progress.jump(inside); this.orig.step(inside, 0, true);
    this.people?.stop(); this.lamps.end(); this.sides.forget();
    this.shade.cut();
    this.env.eased = false;
    if (!inside) { this.env.host.room.clear(); this.h.room.sunLeak.value = 0; }
    else { this.volume.restore(); this.volume.drop(); this.h.room.on.value = 1; this.lamps.settleInside(this.ctx.camera); }
    this.held = false;
  }

  get carried() { return !!(this.h.shared.walkinCarry as DoorCarry | undefined)?.on; }

  near(sills: Sill[]) {
    this.sills = sills;
    if (sills.length && this.view) this.wake();
  }

  private trimmed = false;
  private rim(k: number) { const C = this.h.shared.walkinCarry as DoorCarry | undefined; return C?.on ? Math.min(k, C.deep) : k; }

  through(outside: boolean) { (this.h.shared.walkinCarry as DoorCarry | undefined)?.drawn(outside); }

  private drop() { this.watch?.(false); this.untrim(); this.kept = null; (this.h.shared.walkinCarry as DoorCarry | undefined)?.stop(); this.view?.carry(false); }

  private untrim() { if (this.trimmed) { this.trimmed = false; if (!this.held) { this.volume.restore(); this.volume.drop(); } } }

  private trim(s: number) {
    const p = this.place, E = this.env;
    if (this.easing || this.held || !E.inside) { this.trimmed = false; return; }
    if (s >= 1 || !p || !E.shell || (this.ctx.services.interiors as N)?.inside?.level !== p.level) { this.untrim(); return; }
    if (!this.trimmed || this.volume.plan !== p.volume) { this.volume.load(p.volume); this.volume.adopt(); this.trimmed = true; }
    this.volume.show(s);
  }

  private carry(f: Frame) {
    const C = this.h.shared.walkinCarry as DoorCarry | undefined, V = this.view;
    if (!C || !V) return;
    const E = this.env, p = this.place, k = this.progress.k, I = this.ctx.services.interiors as N;
    if (f.snap) this.drop();
    const eye = this.ctx.camera.position, at = this.ctx.services.player.position;
    let place: Place | null = null, survey: AuthoredSurvey | null = null, level = 0, sill: Sill | null = null;
    if (p && this.grade && p.survey && (p.shown || this.held || E.inside || this.easing)) {
      const d = p.volume.door;
      place = this.grade; survey = p.survey; level = E.inside ? I?.inside?.level ?? p.level : p.level;
      sill = d ? (this.kept?.survey === survey && this.kept.sill?.x === d.x && this.kept.sill.z === d.z ? this.kept.sill : { ...d, y: p.volume.floorY }) : null;
    } else if (this.easing && this.kept) ({ place, survey, level, sill } = this.kept);
    else if (E.inside && (this.sills.length || C.on)) { survey = I?.authoredSurvey ?? null; level = I?.inside?.level ?? 0; place = this.h.shared.herolight?.place?.() ?? null; }
    if (E.inside && place) place = this.h.shared.herolight?.place?.() ?? place;
    if (!place || !survey || (E.inside && !survey.inside) || !C.can(survey, level)) { if (C.on || V.carried) this.drop(); return; }
    let away = Infinity;
    const gapTo = (d: Sill) => Math.min(sillGap(d, eye.x, eye.y, eye.z), sillGap(d, at.x, at.y + 1.6, at.z));
    if (sill) away = gapTo(sill);
    if (E.inside) for (const d of this.sills) away = Math.min(away, gapTo(d));
    const settled = E.inside && !this.easing;
    if (settled && away > C.tune.to + (C.on ? 1 : 0) && (!C.on || C.deep >= 1)) { if (C.on || V.carried) this.drop(); return; }
    if (!this.kept || this.kept.survey !== survey || this.kept.level !== level || this.kept.sill !== sill || this.kept.place !== place) {
      const same = this.kept?.survey === survey ? this.kept : null, model = p?.survey === survey ? p.model : undefined;
      let fixed = model ? this.fixed.get(model) : same?.fixed;
      if (model && fixed === undefined) this.fixed.set(model, (fixed = manyFixed(model)));
      this.kept = { place, survey, level, sill, fixed, inner: (p?.survey === survey ? p.sill : undefined) ?? same?.inner };
    }
    C.rooms.set(this.kept.inner ?? sill, !!this.kept.fixed, (this.ctx.services.player as N).character?.object);
    C.drawn(false);
    place.daylight = E.daylight?.level ?? 1;
    const depth = sill ? (at.x - sill.x) * sill.nx + (at.z - sill.z) * sill.nz : 0;
    C.frame({ dt: Math.max(0, f.dt), k, easing: this.easing, inside: E.inside, place, survey, level, off: V.off(depth, E.sunDirection.y, this.h.state.deck), away, cut: f.snap });
    V.carry(true);
    if (k < 1 || !E.inside) this.watch?.(true); else this.watch?.(false);
    this.trim(C.deep);
  }

  private resolved() {
    this.sunRatio = 1;
    if (this.easing) this.env.eased = true;
    this.solve();
    const R = this.h.room;
    if (this.easing) {
      const k = this.progress.k;
      (this.env.uniforms as N).indoors.value = k;
      if (!this.fx.has('sky')) this.h.post.occ.contact.value *= 1 - k;
      const F = (this.h.sun.cascades as N)?.soft?.rows?.params;
      if (F) F.z = crispAt(this.env.sunDirection.y, false) * (1 - k);
      if (!this.env.inside) { R.ambient.value.copy(this.amb); R.day.value.copy(this.day); R.sunLeak.value = this.leak; }
    }
  }

  private air(u: N) {
    const k = this.progress.k, c = this.ctx.camera.position;
    const R = this.h.room, on = R.on.value;
    R.on.value = 1;
    const within = R.contains(c.x, c.y, c.z);
    R.on.value = on;
    u.indoor.value = k >= 1 || (within && k > 0) ? 1 : k > 0 ? 2 : 0;
    return 1 - k;
  }

  private gainNow() {
    if (!this.grade || !this.h.shared.herolight) return 1;
    return this.h.sun.strength.value >= 1 ? 1 + (this.gain - 1) * smooth(0.6, 0.7, this.h.state.weather.sun) : 1;
  }

  private light(p: LitPlace) {
    if (!this.held) {
      if (this.volume.plan !== p.volume) this.volume.load(p.volume);
      this.held = true;
      if (this.lamps.canSplit) this.lamps.rooms(0, this.ctx.camera, true, true);
    }
  }
  private unlight() {
    this.lamps.rooms(0, this.ctx.camera, false, false);
    if (this.held && !this.env.inside) {
      const R = this.h.room;
      if (this.easing) { this.volume.restore(); R.on.value = held(this.progress.k); }
      else { R.clear(); R.sunLeak.value = 0; }
    }
    this.held = false;
    if (!this.env.inside) this.volume.drop();
  }

  private expected: LitPlace['lamps'] | undefined;
  private early(f: Frame) {
    const E = this.env, p = this.place, R = this.h.room;
    if (p && p.lamps !== this.expected) { this.expected = p.lamps; this.lamps.again(p.lamps); }
    if (!this.easing && !p) return;
    if (this.easing) {
      if (f.snap) { this.cut(E.inside); this.solve(); }
    }
    if (p && !E.inside) {
      p.follow();
      if (p.shown) this.age++;
      if (p.shown) this.light(p); else if (this.held) this.unlight();
    }
    const k = this.progress.k;
    if (this.view && p) {
      const d = p.volume.door, at = this.ctx.services.player.position;
      if (this.grade) this.grade.daylight = this.env.daylight?.level ?? 1;
      this.view.set(this.held || p.shown ? this.grade : null, k, d ? (at.x - d.x) * d.nx + (at.z - d.z) * d.nz : 0, this.env.sunDirection.y, this.h.state.deck);
    }
    if (this.easing) {
      this.h.state.adapted = k;
      if (E.inside) { this.leak = R.sunLeak.value > 0 ? 1 : 0; this.amb.copy(R.ambient.value); this.day.copy(R.day.value); }
      else R.sunLeak.value = this.leak;
    }
    if (this.held && p) {
      if (!E.inside) {
        if (p.ambient) { R.ambient.value.copy(p.ambient); R.day.value.set(0, 0, 0); }
        R.sunLeak.value = p.leak;
      }
      this.volume.show(this.rim(k));
    } else if (this.easing) R.on.value = held(k);
  }

  private late(_f: Frame) {
    const E = this.env, p = this.place, R = this.h.room;
    if (!this.easing && !p) return;
    const gain = this.gainNow();
    if (!E.inside && R.sunLeak.value > 0 && (this.easing || this.held)) R.sunLeak.value = gain;
    if (p?.sun && (E.inside ? !!p.survey?.inside : p.shown)) {
      const want = p.leak > 0 || (E.inside && R.sunLeak.value > 0) ? gain : 1;
      const m = R.on.value > 0 ? R.on.value : 0, got = lerp(1, R.sunLeak.value, m);
      const fix = (this.easing || !E.inside) && (p.leak > 0 || this.leak > 0) && got > 1e-3 && this.sunRatio > 1e-3 ? want / got / this.sunRatio : 1;
      p.sun.shared.value = p.sun.own() * fix;
    }
    if (this.easing && this.progress.settled) this.settle();
  }

  private settle() {
    const E = this.env, R = this.h.room, inside = E.inside;
    this.easing = false; this.h.shared.walkinLight = undefined;
    this.orig.step(inside, 0, true);
    this.sides.forget();
    if (inside) {
      E.eased = false;
      if (this.held) { this.volume.restore(); this.held = false; }
      this.volume.drop();
      R.on.value = 1;
      if (this.lamps.split) this.lamps.settleInside(this.ctx.camera);
      if (this.place?.sun) this.place.sun.shared.value = this.place.sun.own();
    } else {
      E.eased = false;
      if (!this.held) { R.clear(); R.sunLeak.value = 0; }
    }
    this.sunRatio = 1;
    const a = this.keepA.copy(R.ambient.value), d = this.keepD.copy(R.day.value);
    this.solve();
    if (inside) { R.ambient.value.copy(a); R.day.value.copy(d); }
    if (this.held && this.place) {
      const p = this.place;
      if (p.ambient) { R.ambient.value.copy(p.ambient); R.day.value.set(0, 0, 0); }
      R.sunLeak.value = p.leak > 0 ? this.gainNow() : 0;
      this.volume.show(0);
    }
    if (this.place?.sun && !inside) this.late(null as N);
  }
}
