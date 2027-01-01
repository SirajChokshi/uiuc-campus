import type { Graph, Host } from '../../features.ts';
import { T, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, exp, abs, select, uf, u2, type N } from '../../tsl.ts';
import { cineStrength } from './cine.ts';
import { DEPTH, depthOn } from './depth.ts';
import { DepthPass } from './depthpass.ts';
import { DAY, dayMeterShare, dayMeterStrength, dayShift } from './daymeter.ts';
import type { Conditions } from './model.ts';
import { ADAPT, METER } from './tuning.ts';

export class DayMeter {
  strength: number;
  readonly u = u2(0, 0);
  readonly most = uf(100);
  private S: Graph['S'] | null = null;
  private depth?: DepthPass;

  constructor(h: Host) {
    this.strength = dayMeterStrength(h.quality, h.ctx.config.params.get('fx'));
    const q = h.ctx.config.params;
    if (cineStrength(h.quality, q.get('fx')) > 0 && depthOn(q.get('roomdepth'))) {
      this.depth = h.shared.roomdepth = new DepthPass();
    }
  }

  attach(g: Graph) { this.depth?.attach(g); this.S = this.strength > 0 ? g.S : null; return this.S ? this : undefined; }

  sky(st: N, w: number, h: number): N {
    const out = float(0).toVar();
    If(this.u.x.greaterThan(0), () => {
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) out.addAssign(T.step(DAY.skyFrom, this.S!.dist(st.add(vec2((i * w) / 4, (j * h) / 4)))).mul(0.25));
    });
    return out;
  }

  blend(goal: N, tiles: N, cols: number, rows: number, prior: N) {
    If(this.u.x.greaterThan(0), () => {
      const each = (fn: (v: N, w: N, sky: N) => void) => Loop(cols * rows, ({ i }: N) => {
        const n = float(i).toVar(), row = T.floor(n.add(0.5).div(cols)).toVar();
        const st = vec2(n.sub(row.mul(cols)).add(0.5).div(cols), row.add(0.5).div(rows)).toVar();
        const t = tiles.sample(st).toVar(), d = st.sub(vec2(0.5, DAY.centreY)).toVar();
        fn(t.x, mix(DAY.edge, 1, exp(T.dot(d, d).mul(-1 / DAY.spread))).mul(mix(1, DAY.sky, t.z)).toVar(), t.z);
      });
      const acc = vec3(0).toVar();
      each((v, w) => acc.addAssign(vec3(v, v.mul(v), 1).mul(w)));
      const mean = acc.x.div(acc.z).toVar();
      const dev = clamp(T.sqrt(max(acc.y.div(acc.z).sub(mean.mul(mean)), 0)), METER.deviation[0], METER.deviation[1]).toVar();
      const kept = vec4(0).toVar();
      each((v, w, sky) => {
        const d = v.sub(mean).toVar(), c = clamp(d, dev.mul(-DAY.trim[0]), dev.mul(DAY.trim[1])).toVar();
        const stray = abs(d.sub(c)).div(dev).toVar(), k = w.mul(T.exp2(clamp(c, -2.5, 2.5).mul(DAY.lean))).div(stray.mul(stray).mul(2).add(1)).toVar();
        const e = clamp(d, -DAY.highReach, DAY.highReach).toVar(), q = mix(1, DAY.skyHigh, sky).mul(T.exp2(e.mul(DAY.highLean))).toVar();
        kept.addAssign(vec4(c.mul(k), k, e.mul(q), q));
      });
      const short = prior.add(this.u.y).sub(mean.add(kept.x.div(max(kept.y, 1e-4)))).toVar();
      const room = prior.add(DAY.ceiling).sub(mean.add(kept.z.div(max(kept.w, 1e-4)))).toVar();
      const x = max(short.sub(DAY.deepFrom), 0).toVar();
      const c = short.mul(select(short.lessThan(0), float(DAY.adapt[0]), float(DAY.adapt[1]))).add(x.mul(x).div(x.add(DAY.knee)).mul(DAY.deep)).toVar();
      const h = max(abs(c.sub(room)).negate().add(DAY.knee), 0).div(DAY.knee).toVar();
      const held = min(c, room).sub(h.mul(h).mul(DAY.knee / 4));
      const g = mix(c, max(held, min(c, max(short, 0).mul(DAY.keep))), DAY.guard).toVar();
      const r = g.div(select(g.lessThan(0), float(DAY.range[0]), float(DAY.range[1]))).toVar(), r2 = r.mul(r).toVar();
      goal.assign(mix(goal, g.div(T.pow(r2.mul(r2).mul(r2).add(1), 1 / 6)), this.u.x));
    });
  }

  frame(s: Conditions, indoors: number, k: number, hurry: number, u: { rate: N; steady: N }) {
    if (this.depth) {
      this.depth.amount.value = s.authored && this.depth.deepen ? indoors * this.depth.strength : 0;
      this.depth.rate.value = 1 - Math.exp(-k * DEPTH.rate);
      this.depth.keep.value = 1 - (1 - DEPTH.night) * Math.min(1, Math.max(0, (0.1 - s.sunY) / 0.22));
      this.depth.widen?.(this.depth.amount.value);
    }
    const t = dayMeterShare({ ...s, indoors }, this.strength), ease = (a: number, b: number) => a + (b - a) * t;
    this.u.value.set(t, dayShift(s.sunY));
    this.most.value = t > 0 ? (k * DAY.fastest) / t : 100;
    if (t <= 0) return;
    u.rate.value.set(1 - Math.exp(-k * ease(ADAPT.toDark, DAY.toDark)), 1 - Math.exp(-k * ease(ADAPT.toLight, DAY.toLight)));
    u.steady.value = ease(ADAPT.steady, DAY.steady) * (1 - hurry);
  }
}
