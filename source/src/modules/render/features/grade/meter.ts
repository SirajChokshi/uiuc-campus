import * as THREE from 'three/webgpu';
import { T, Fn, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, exp, abs, texture, uv, select, uf, u2, type N } from '../../tsl.ts';
import type { DayMeter } from './daymeterpass.ts';
import { depthNext, type DepthPass } from './depthpass.ts';
import { ADAPT, METER } from './tuning.ts';

const HALF = { type: THREE.HalfFloatType, depthBuffer: false };
const COLS = 16, ROWS = 8;

export const logLevel = (c: N): N => clamp(T.log2(max(T.luminance(c), 2 ** METER.limits[0])), METER.limits[0], METER.limits[1]);

class Driver extends (THREE.Node as N) {
  run: (frame: N) => boolean = () => false;
  passes: N[] = [];
  constructor() { super('vec4'); this.updateBeforeType = THREE.NodeUpdateType.FRAME; }
  isCacheable() { return false; }
  setup(b: N) { for (const p of this.passes) p.setup(b); return null; }
  updateBefore(frame: N) { return this.run(frame); }
}

export class ExposureOut {
  readonly target = new THREE.RenderTarget(1, 1, HALF);
  readonly nominal = uf(0);
  readonly driver = new Driver();
  readonly ev: N;
  readonly late: N;
  readonly toe: N;
  readonly mid: N;

  constructor() {
    this.target.texture.name = 'grade.exposure';
    this.target.texture.generateMipmaps = false;
    const now = T.passTexture(this.driver, this.target.texture);
    now.mergeable = false;
    const read = (t: N): N => { const s = t.sample(vec2(0.5)).level(0); return mix(this.nominal, s.x, min(s.w, 1)); };
    this.ev = read(now);
    this.late = read(texture(this.target.texture));
    this.toe = max(now.sample(vec2(0.5)).level(0).w.sub(1), 0);
    this.mid = this.ev.add(now.sample(vec2(0.5)).level(0).y);
  }
}

export class Meter {
  readonly u = {
    prior: uf(-3), base: uf(0),
    adapt: u2(0.4, 0.4), far: u2(0.8, 0.8), range: u2(1.5, 1.5),
    rate: u2(1, 1), snap: uf(1), moving: uf(1), steady: uf(ADAPT.steady),
  };
  private out: ExposureOut;

  constructor(color: N, rich: boolean, out: ExposureOut, day?: DayMeter, depth: DepthPass | undefined = depthNext()) {
    this.out = out;
    const u = this.u, W = rich ? 64 : 32, H = rich ? 32 : 16, taps = rich ? 4 : 3;
    if (depth) depth.out = out;
    const cell = (i: number, n: number) => (i + 0.5) / n - 0.5;

    const fine = T.rtt(Fn(() => {
      const st = uv(), sum = float(0).toVar(), low = float(0).toVar();
      for (let j = 0; j < taps; j++) for (let i = 0; i < taps; i++) {
        const l = logLevel(T.safeHalfFloat(color.sample(st.add(vec2(cell(i, taps) / W, cell(j, taps) / H)))).rgb);
        if (!depth) { sum.addAssign(l); continue; }
        const v = l.toVar();
        sum.addAssign(v); low.addAssign(depth.lean(v.sub(u.prior)));
      }
      return vec4(sum.div(taps * taps).sub(u.prior), day ? day.sky(st, 1 / W, 1 / H) : 0, depth ? low.div(taps * taps).mul(depth.room(st)) : 0, 1);
    })(), W, H, HALF);

    const tiles = T.rtt(Fn(() => {
      const st = uv(), sum = (day ? vec2(0) : float(0)).toVar(), n = W / COLS / 2, low = float(0).toVar();
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const f = fine.sample(st.add(vec2(cell(i, n) / COLS, cell(j, n) / ROWS))); sum.addAssign(day ? f.rg : f.r); if (depth) low.addAssign(f.b); }
      const d = st.sub(vec2(0.5, METER.centreY)).toVar();
      const avg = sum.div(n * n), weight = mix(METER.edge, 1, exp(T.dot(d, d).mul(-1 / METER.spread)));
      const floor = depth ? depth.low(low, n * n).add(u.prior) : 1;
      return day ? vec4(avg.x.add(u.prior), weight, avg.y, floor) : vec4(avg.add(u.prior), weight, 0, floor);
    })(), COLS, ROWS, { ...HALF, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });

    const work = T.rtt(Fn(() => {
      const each = (fn: (v: N, w: N, t: N) => void) => Loop(COLS * ROWS, ({ i }: N) => {
        const k = float(i).toVar(), row = T.floor(k.add(0.5).div(COLS)).toVar();
        const t = tiles.sample(vec2(k.sub(row.mul(COLS)).add(0.5).div(COLS), row.add(0.5).div(ROWS))).toVar();
        fn(t.x, t.y, t);
      });
      const acc = vec3(0).toVar(), lows = vec2(0).toVar();
      each((v, w) => acc.addAssign(vec3(v, v.mul(v), 1).mul(w)));
      const mean = acc.x.div(acc.z).toVar();
      const dev = clamp(T.sqrt(max(acc.y.div(acc.z).sub(mean.mul(mean)), 0)), METER.deviation[0], METER.deviation[1]).toVar();
      const kept = vec2(0).toVar();
      each((v, w, t) => {
        const d = v.sub(mean).toVar(), c = clamp(d, dev.mul(-METER.trim[0]), dev.mul(METER.trim[1])).toVar();
        const stray = abs(d.sub(c)).div(dev).toVar(), k = w.mul(T.exp2(clamp(c, -2.5, 2.5).mul(METER.lean))).div(stray.mul(stray).mul(2).add(1)).toVar();
        kept.addAssign(vec2(c.mul(k), k));
        if (depth) lows.addAssign(vec2(t.w, 1).mul(depth.lean(t.w.sub(mean))));
      });
      const now = mean.add(kept.x.div(max(kept.y, 1e-4))).toVar();

      const short = u.prior.sub(now).toVar(), beyond = max(abs(short).sub(ADAPT.calm), 0).toVar();
      const side = (v: N) => select(short.lessThan(0), v.x, v.y);
      const share = float(side(u.adapt)).toVar();
      const extra = beyond.mul(beyond).div(beyond.add(ADAPT.calm)).mul(T.sign(short)).mul(max(float(side(u.far)).sub(share), 0));
      const goal = clamp(short.mul(share).add(extra), u.range.x.negate(), u.range.y).toVar();
      day?.blend(goal, tiles, COLS, ROWS, u.prior);

      const old = texture(out.target.texture, vec2(0.5)).toVar(), gap = goal.sub(old.z).toVar(), g2 = gap.mul(gap).toVar();
      const ease = select(gap.lessThan(0), u.rate.y, u.rate.x), hold = g2.div(g2.add(u.steady.mul(u.steady)).add(1e-6));
      const pace = abs(gap).mul(ease).mul(hold), stride = max(day ? min(pace, day.most) : pace, float(1 / 512).mul(u.moving));
      const fix = select(u.snap.greaterThan(0.5).or(old.w.lessThan(0.5)), goal, old.z.add(T.sign(gap).mul(min(stride, abs(gap))))).toVar();
      const ev = clamp(u.base.add(fix), ADAPT.limits[0], ADAPT.limits[1]).toVar();
      return vec4(ev, now, fix, depth ? depth.toe(lows.x, lows.y, now, ev, old.w, u.snap).add(1) : 1);
    })(), 1, 1, HALF);

    const mat = new THREE.NodeMaterial();
    const done = texture(work.renderTarget.texture, vec2(0.5));
    mat.fragmentNode = vec4(done.xyz, depth ? max(done.w, 1) : 1);
    mat.depthTest = mat.depthWrite = false;
    mat.blending = THREE.NoBlending;
    const copy = new THREE.QuadMesh(mat), saved = {};
    out.driver.passes = [fine, tiles, work];
    out.driver.run = (frame: N) => {
      frame.updateBeforeNode(work);
      const r = frame.renderer, R = THREE.RendererUtils as N;
      R.resetRendererState(r, saved);
      r.setRenderTarget(out.target);
      copy.render(r);
      R.restoreRendererState(r, saved);
      return true;
    };
  }

  async read(r: THREE.WebGPURenderer) {
    const px = (await r.readRenderTargetPixelsAsync(this.out.target, 0, 0, 1, 1)) as Uint16Array | Float32Array;
    return Array.from(px.subarray(0, 2), (v) => (px instanceof Uint16Array ? THREE.DataUtils.fromHalfFloat(v) : v));
  }
}
