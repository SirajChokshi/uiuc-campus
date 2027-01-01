

import * as THREE from 'three/webgpu';
import type { AuthoredSurvey } from '../../interiors/api.ts';
import type { Host } from '../features.ts';
import { PREVIEW_EV } from '../features/grade/authored.ts';
import { LOCAL } from '../features/grade/cine.ts';
import { GRID, localShare, localStrength } from '../features/grade/local.ts';
import { dayMeterShare, dayShift } from '../features/grade/daymeter.ts';
import { GREY, type Conditions, type Grade } from '../features/grade/model.ts';
import { ADAPT } from '../features/grade/tuning.ts';
import type { Place } from '../features/herolight/place.ts';
import { T, If, float, vec2, mix, max, min, clamp, abs, smoothstep, select, type N } from '../tsl.ts';
import { RoomMask } from './walkin-light-mask.ts';
import { BALANCE, closing, deepAt, meteringOf, sillGap, toward, type Metering } from './walkin-light-balance.ts';

const v4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);

export interface GradeLoan {
  u: { prior: N; base: N; adapt: N; far: N; range: N; rate: N; steady: N; snap: N };
  day: { u: N; most: N; strength: number };
  now: Conditions;
  bias: number;
  look(inside: boolean, place: Place | null): Grade;
}

export interface HallLoan {
  has(s: AuthoredSurvey, level: number): boolean;
}

export interface CarryFrame {
  dt: number;
  k: number;
  easing: boolean;
  inside: boolean;
  place: Place;
  survey: AuthoredSurvey;
  level: number;
  off: number;
  away: number;
  cut: boolean;
}

function fixNode(short: N, A: N, R: N): N {
  const d = short.toVar(), beyond = max(abs(d).sub(ADAPT.calm), 0).toVar(), low = d.lessThan(0).toVar();
  const share = float(select(low, A.x, A.y)).toVar(), far = float(select(low, A.z, A.w));
  const extra = beyond.mul(beyond).div(beyond.add(ADAPT.calm)).mul(T.sign(d)).mul(max(far.sub(share), 0));
  return clamp(d.mul(share).add(extra), R.x.negate(), R.y);
}

const soft = (x: N, most: number): N => { const v = float(x).toVar(); return v.mul(T.inverseSqrt(v.mul(v).mul(1 / most ** 2).add(1))); };

export class DoorCarry {
  readonly u = v4();
  private B = v4();
  private Ao = v4(); private R = v4();
  private F = v4();
  private G = v4();
  private ev: N;
  private h: Host;
  on = false;
  survey: AuthoredSurvey | null = null;
  level = 0;
  deep = 1;
  private k = 0;
  private was = 0;
  private easing = false;
  private inside = false;
  private place: Place | null = null;
  private fresh = false;
  private steered = false;
  private sides: { inn: Grade; out: Grade; day: number } | null = null;
  private age = 0;
  tune = { ...BALANCE };
  readonly rooms = new RoomMask();
  past: N = null;

  constructor(h: Host) { this.h = h; this.ev = h.shared.exposure.ev; }

  get dims() { return this.on && this.k < 1; }
  drawn(outside: boolean) { this.G.value.w = outside ? 1 : 0; }

  can(s: AuthoredSurvey | null | undefined, level: number) {
    const L = this.h.shared.walkinHall as HallLoan | undefined;
    return !!s && !!L && !!this.h.shared.exposure?.loan?.() && L.has(s, level);
  }

  get street() { return Math.min(this.k, this.deep); }

  frame(f: CarryFrame | null) {
    if (!f) { this.stop(); return; }
    const want = deepAt(f.away, this.tune);
    if (!this.on || f.cut || f.survey !== this.survey || f.level !== this.level) {
      this.fresh = true; this.age = 0;
      this.deep = f.cut || !f.inside || f.easing ? want : 1;
      this.was = f.k;
    }
    this.on = true; this.survey = f.survey; this.level = f.level; this.place = f.place;
    this.deep = toward(this.deep, want, f.dt, this.tune.pace);
    if (f.easing && !this.easing) { this.was = f.inside ? Math.min(this.k, f.k) : Math.max(this.k, f.k); this.age = 0; }
    this.k = f.k; this.easing = f.easing; this.inside = f.inside;
    if ((this.age -= f.dt) <= 0 || !this.sides) { this.age = 0.5; this.solve(); }
    this.u.value.set(1, f.k, this.street, f.off);
    this.F.value.set(1 - Math.exp(-f.dt * this.tune.follow), this.fresh ? 1 : 0, f.inside ? 1 : 0, f.easing ? 1 : 0);
    this.fresh = false;
    const fill = this.h.shared.doorLight?.out?.fill;
    this.G.value.x = fill > 0 ? Math.log2(fill) * BALANCE.fill : 0;
    this.G.value.y = (this.sides?.out.cine ?? 0) * (1 - f.k);
  }

  stop() { this.on = this.easing = this.steered = false; this.u.value.x = 0; this.survey = this.place = this.sides = null; this.deep = 1; }

  private solve() {
    const L = this.h.shared.exposure.loan() as GradeLoan | null;
    if (!L) return;
    const inn = L.look(true, this.place), out = L.look(false, null), day = dayMeterShare({ ...L.now, indoors: 0 }, L.day.strength);
    this.sides = { inn, out, day };
    this.G.value.z = localStrength(this.h.ctx?.config?.params?.get('fx') ?? null) * localShare(L.now);
    const i = meteringOf(inn, L.bias), o = meteringOf(out, L.bias, day, dayShift(L.now.sunY));
    const put = (A: N, m: Metering) => A.value.set(m.adapt[0], m.adapt[1], m.far[0], m.far[1]);
    put(this.Ao, o);
    this.B.value.set(i.base, o.base, i.prior, o.prior);
    this.R.value.set(0, 0, o.range[0], o.range[1]);
  }

  steer() {
    const last = this.steered && !this.easing;
    this.steered = this.on && this.easing;
    if (!this.on || !(this.easing || last) || !this.sides) { this.was = this.k; return; }
    const L = this.h.shared.exposure.loan() as GradeLoan | null;
    if (!L || L.u.snap.value > 0.5) { this.was = this.k; return; }
    const g = this.inside ? this.sides.inn : this.sides.out, u = L.u, r = closing(this.was, this.k, this.inside);
    this.was = this.k;
    u.prior.value = g.prior; u.adapt.value.set(...g.adapt); u.far.value.set(...g.far); u.range.value.set(...g.range);
    u.rate.value.set(r, r); u.steady.value = 0;
    L.day.u.value.x = this.inside ? 0 : this.sides.day; L.day.most.value = 100;
  }

   
  gauge(graded: N): N { return select(this.u.x.greaterThan(0.5), graded.add(this.ahead()), graded); }

  settle(acc: N, old: N, plain: N, n: number, prior: number, room: number): N {
    const out = vec2(plain).toVar();
    If(this.u.x.greaterThan(0.5), () => {
      const ev = float(this.ev).toVar(), up = this.B.x.sub(PREVIEW_EV).toVar();
      const seenOut = acc.x.div(max(acc.y, 1e-4)).add(prior).sub(up).add(this.G.x), seenIn = acc.z.div(max(acc.w, 1e-4)).add(room).sub(up).toVar();
      const [t0, t1] = BALANCE.trust;
      const trust = vec2(smoothstep(t0, t1, acc.w.div(n)), smoothstep(t0, t1, acc.y.div(n))).toVar();
      const guess = vec2(seenIn, fixNode(this.B.w.sub(seenOut), this.Ao, this.R.zw)).toVar();
      const was = vec2(old).toVar();
      If(this.F.y.greaterThan(0.5), () => { was.assign(vec2(mix(this.B.z, seenIn, trust.x), guess.y.mul(trust.y))); });
      const next = was.add(guess.sub(was).mul(trust).mul(this.F.x)).toVar(), k = this.u.y;
      out.assign(next);
      If(this.F.w.lessThan(0.5), () => {
        If(this.F.z.lessThan(0.5), () => { out.y.assign(ev.sub(this.B.y)); });
      }).Else(() => {
        If(this.F.z.greaterThan(0.5), () => { out.y.assign(was.y); }).Else(() => {
          const seen = ev.sub(this.B.x.mul(k)).div(max(k.oneMinus(), 0.05)).sub(this.B.y);
          out.y.assign(mix(next.y, clamp(seen, -3, 3), smoothstep(0.3, 0.9, k.oneMinus())));
        });
      });
    });
    return out;
  }

  ahead(): N { return clamp(this.B.x.sub(this.ev), -4, 4); }

  private shift(eo: N): N { return clamp(this.B.x.sub(eo).add(this.u.w), -BALANCE.darken, 0).mul(this.u.y.oneMinus()); }

  dim(): N {
    const late = T.log2(max(this.h.shared.exposure.previous, 1e-4));
    const eo = this.past ? select(this.F.w.lessThan(0.5).and(this.F.z.lessThan(0.5)), late, this.B.y.add(this.past.y)) : late;
    return T.exp2(this.shift(eo)).oneMinus();
  }

  apply(lit: N, src: N, c: N, room: () => N, out: () => N) {
    const ev = float(this.ev).toVar(), eo = this.B.y.add(c.y).toVar(), k = this.u.y, s = this.u.z, shift = float(0).toVar();
    const r = this.shift(eo).mul(this.G.w.oneMinus()).toVar();
    If(r.lessThan(-0.005), () => {
      const m = float(room()).toVar();
      If(m.greaterThan(0), () => {
        const d = r.mul(m).toVar();
        If(this.G.y.greaterThan(0), () => {
          const own = T.log2(max(T.luminance(src), 1e-5)).add(ev).sub(GREY).toVar(), around = c.x.add(ev).sub(GREY).toVar();
          const tone = (o: N) => {
            const a = clamp(mix(around, own, LOCAL.own).add(o), LOCAL.limits[0], LOCAL.limits[1]).toVar();
            const h = mix(around, own, GRID.holdOwn).add(o);
            return soft(max(a.negate().sub(LOCAL.open), 0).mul(LOCAL.share), LOCAL.openMost).sub(soft(max(a.sub(LOCAL.hold), 0).mul(LOCAL.holdShare), LOCAL.holdMost)).sub(soft(max(h.sub(GRID.hold), 0).mul(GRID.holdShare), GRID.holdMost).mul(this.G.z));
          };
          d.assign(min(d.add(tone(d).sub(tone(float(0))).mul(this.G.y)), 0));
        });
        shift.assign(d);
      });
    });
    const o = clamp(eo.add(this.G.x).sub(ev), -BALANCE.street, BALANCE.street).mul(clamp(s.div(max(k, 1e-3)), 0, 1).oneMinus()).mul(T.step(1e-3, k)).toVar();
    If(abs(o).greaterThan(0.005), () => { shift.addAssign(o.mul(out())); });
    lit.mulAssign(T.exp2(shift));
  }
}

export function doorCarry(h: Host): DoorCarry | null {
  if (h.capture || !h.shared.exposure?.ev) return null;
  return (h.shared.walkinCarry ??= new DoorCarry(h));
}
