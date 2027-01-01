import * as THREE from 'three/webgpu';
import { luminance } from '../../atmosphere.ts';
import { defineFeature, type Frame, type Graph, type Host, type LightState } from '../../features.ts';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, abs, length, normalize, texture, uv, step, uf, u2, u3, type N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { chain, draw, material, target } from './passes.ts';

 
const LEVELS = 7;
const MAX_BASE = 720;
const FALLOFF = 0.9;
const FALLOFF_HAZE = 0.2;
const TENT = 1.0;
const SCATTER = 0.04;
const GLOW = { day: 0.5, night: 1.4, indoors: 0.7, haze: 0.4 };
const KNEE = { day: 1.4, night: 0.55, indoors: 1.0 };
const RAMP = [0.55, 2.2];
const CONTRAST = 2.6;
const FIELD_ROWS = 18, FIELD_BLUR = 3.5;
const FIELD_CAP = 3;
const PEAK_WEIGHT = 0.7;
const ROLL = 8, HEADROOM = 24;
const KARIS = 0.35;

 
const GLARE = [[3.5, 0.024], [0.5, 0.09], [0.04, 0.35]];
const VEIL = 0.008;
const CLEAR = [0.15, 0.55];
const PROBE = 0.006;

 
const SHUTTER = 1 / 90;
const SPEED_FROM = 11, SPEED_FULL = 32;
const MAX_STREAK = 0.024;
const TURN_SHARE = 0.35, TURN_MAX = 1.2;
const SMOOTHING = 0.06;
const CUT_SPEED = 120, CUT_ANGLE = 0.5;
const TAPS = 10, TAPS_ULTRA = 14;
const MARGIN = 0.12;
const FEATHER = 0.1;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mat = () => T.uniform(new THREE.Matrix4()).setGroup(T.renderGroup) as N;

const bright = (c: N): N => max(T.luminance(c), max(c.r, max(c.g, c.b)).mul(PEAK_WEIGHT));

function makeBloom(h: Host) {
  const u = {
    knee: uf(KNEE.day), gain: uf(GLOW.day), falloff: Array.from({ length: LEVELS - 1 }, () => uf(0.7)), cell: u2(), karisInv: uf(1), sunUV: u2(), sunDir: u3(0, 0, -1), sunColor: u3(), sunFade: uf(0), sunRef: uf(20), texel0: u2(),
  };
  const down = Array.from({ length: LEVELS }, (_, i) => target(`lens.down${i}`));
  const up = Array.from({ length: LEVELS - 1 }, (_, i) => target(`lens.up${i}`));
  const vis = target('lens.sunvis'), field = target('lens.field'), around = target('lens.around');
  const texels = Array.from({ length: LEVELS }, () => u2());
  let sunOn = false;

  const scattered = (c: N, knee: N): N => {
    const b = max(bright(c), 1e-4).toVar();
    const over = max(b.sub(ROLL), 0).toVar();
    const soft = min(b, ROLL).add(over.div(over.div(HEADROOM).add(1))).div(b);
    const share = smoothstep(knee.mul(RAMP[0]), knee.mul(RAMP[1]), b).mul(u.gain);
    return c.mul(share.mul(soft).add(SCATTER));
  };

  const node = (src: N, g: Graph): N => {
    let pre: N, measure: N, soften: N, downs: N[] = [], ups: N[] = [], probe: N;
    const S = g.S, ex = g.u.exposure;
    const fetch = (st: N) => T.safeHalfFloat(src.sample(st).level(0)).rgb.mul(ex);

    const taps13 = (f: (st: N) => N, o: N, karis: boolean) => {
      const c = uv();
      const t = (x: number, y: number) => f(c.add(o.mul(vec2(x, y)))).toVar();
      const a = t(-2, -2), b = t(0, -2), cc = t(2, -2), d = t(-2, 0), e = t(0, 0), ff = t(2, 0), gg = t(-2, 2), hh = t(0, 2), i = t(2, 2);
      const j = t(-1, -1), k = t(1, -1), l = t(-1, 1), m = t(1, 1);
      const groups: [N, number][] = [[j.add(k).add(l).add(m)], [a.add(b).add(d).add(e)], [b.add(cc).add(e).add(ff)], [d.add(e).add(gg).add(hh)], [e.add(ff).add(hh).add(i)]].map(([s], n) => [s.mul(0.25).toVar(), n ? 0.125 : 0.5]);
      if (!karis) return groups.reduce((s: N, [v, w]) => s.add(v.mul(w)), vec3(0) as N);
      const sum = vec3(0).toVar(), wsum = float(0).toVar();
      for (const [v, w] of groups) {
        const kw = float(w).div(bright(v).mul(u.karisInv).add(1)).toVar();
        sum.addAssign(v.mul(kw)); wsum.addAssign(kw);
      }
      return sum.div(wsum);
    };
    const tent = (t: N, o: N) => {
      const c = uv(), s = o.mul(TENT);
      const f = (x: number, y: number) => t.sample(c.add(s.mul(vec2(x, y)))).rgb;
      return f(0, 0).mul(4).add(f(1, 0).add(f(-1, 0)).add(f(0, 1)).add(f(0, -1)).mul(2)).add(f(1, 1).add(f(-1, 1)).add(f(1, -1)).add(f(-1, -1))).mul(1 / 16);
    };
    const glare = (st: N) => {
      const d = normalize(S.pos(st, float(1))).toVar();
      const off = d.sub(u.sunDir).toVar(), r2 = dot(off, off).toVar();
      let sum: N = float(0);
      for (const [k, ang] of GLARE) { const x = r2.div(ang * ang).add(1).toVar(); sum = sum.add(T.inverseSqrt(x).div(x).mul(k)); }
      return u.sunColor.mul(sum.add(VEIL).mul(texture(vis.texture, vec2(0.5)).r));
    };

    const far = h.ctx.camera.far * 0.97;
    const build = (ctx: N) => {
      measure = material('lens.field', Fn(() => {
        const sum = float(0).toVar();
        for (let i = 0; i < 16; i++) sum.addAssign(T.sqrt(min(bright(fetch(uv().add(u.cell.mul(vec2((i % 4) / 4 - 0.375, (i >> 2) / 4 - 0.375))))), u.knee.mul(FIELD_CAP))));
        return vec4(sum.div(16));
      })(), ctx);
      const f0 = texture(field.texture), f1 = texture(around.texture);
      soften = material('lens.around', Fn(() => {
        const sum = float(0).toVar();
        let total = 0;
        for (let i = 0; i < 24; i++) {
          const a = i * 2.39996, r = Math.sqrt((i + 0.5) / 24), w = Math.exp(-2.5 * r * r);
          total += w;
          sum.addAssign(f0.sample(uv().add(u.cell.mul(vec2(Math.cos(a) * r * FIELD_BLUR, Math.sin(a) * r * FIELD_BLUR)))).r.mul(w));
        }
        const m = sum.div(total).toVar();
        return vec4(m.mul(m));
      })(), ctx);
      pre = material('lens.prefilter', Fn(() => {
        const knee = max(u.knee, f1.sample(uv()).r.mul(CONTRAST)).toVar();
        return vec4(taps13((st) => scattered(fetch(st), knee), u.texel0, true), 1);
      })(), ctx);
      downs = down.map((_, i) => {
        if (!i) return null;
        const t = texture(down[i - 1].texture);
        return material('lens.down', Fn(() => vec4(taps13((st) => t.sample(st).rgb, texels[i - 1], false), 1))(), ctx);
      });
      probe = material('lens.sunvis', Fn(() => {
        const sum = float(0).toVar(), n = 16;
        for (let i = 0; i < n; i++) {
          const a = i * 2.39996, r = Math.sqrt((i + 0.5) / n) * PROBE;
          const st = clamp(u.sunUV.add(S.toUV(vec3(r * Math.cos(a), r * Math.sin(a), -1)).sub(0.5)), 0.002, 0.998).toVar();
          const open = step(far, S.dist(S.snap(st)));
          sum.addAssign(open.mul(smoothstep(CLEAR[0], CLEAR[1], T.luminance(fetch(st)).div(u.sunRef))));
        }
        return vec4(sum.div(n).mul(u.sunFade));
      })(), ctx);
      ups = up.map((_, i) => {
        const here = texture(down[i].texture), below = texture((i === LEVELS - 2 ? down[i + 1] : up[i + 1]).texture);
        return material('lens.up', Fn(() => {
          const c = mix(here.sample(uv()).rgb, tent(below, texels[i + 1]), u.falloff[i]).toVar();
          if (!i) If(u.sunFade.greaterThan(0), () => { c.addAssign(glare(uv())); });
          return vec4(c, 1);
        })(), ctx);
      });
    };
    const out = chain(src, up[0].texture, build, (r, w, hgt) => {
      const scale = Math.min(0.5, MAX_BASE / hgt);
      let bw = Math.max(1, Math.round(w * scale)), bh = Math.max(1, Math.round(hgt * scale));
      u.texel0.value.set(0.5 / bw, 0.5 / bh);
      for (let i = 0; i < LEVELS; i++) {
        down[i].setSize(bw, bh); up[i]?.setSize(bw, bh);
        texels[i].value.set(1 / bw, 1 / bh);
        bw = Math.max(1, Math.ceil(bw / 2)); bh = Math.max(1, Math.ceil(bh / 2));
      }
      const cw = Math.max(4, Math.round((FIELD_ROWS * w) / hgt));
      field.setSize(cw, FIELD_ROWS); around.setSize(cw, FIELD_ROWS); u.cell.value.set(1 / cw, 1 / FIELD_ROWS);
      draw(r, measure, field);
      draw(r, soften, around);
      draw(r, pre, down[0]);
      for (let i = 1; i < LEVELS; i++) draw(r, downs[i], down[i]);
      if (sunOn) draw(r, probe, vis);
      for (let i = LEVELS - 2; i >= 0; i--) draw(r, ups[i], up[i]);
      return up[0].texture;
    });

    return max(out.rgb.sub(T.safeHalfFloat(src).rgb.mul(ex).mul(SCATTER)), vec3(0));
  };

  const shape = (knee: number, gain: number, rho: number) => {
    u.knee.value = knee; u.gain.value = gain; u.karisInv.value = KARIS / (knee * gain);
    let tail = rho ** (LEVELS - 1);
    for (let i = LEVELS - 2; i >= 0; i--) { const w = rho ** i; u.falloff[i].value = tail / (w + tail); tail += w; }
  };
  const solve = (s: LightState) => {
    const p = s.weather;
    if (s.indoors) return shape(KNEE.indoors, GLOW.indoors, FALLOFF);
    const haze = Math.max(smooth(0.002, 0.02, p.fog), p.rain * 0.6, p.snow * 0.4);
    shape(lerp(KNEE.day, KNEE.night, s.night), lerp(GLOW.day, GLOW.night, s.night) + GLOW.haze * haze * lerp(0.2, 1, s.night), FALLOFF + FALLOFF_HAZE * haze);
  };

  const d = new THREE.Vector3(), c = new THREE.Vector4();
  const frame = () => {
    const s = h.state, cam = h.ctx.camera, sd = h.env.sunDirection, ex = h.post.u.exposure.value;
    const power = luminance(s.direct);
    d.copy(sd).transformDirection(cam.matrixWorldInverse);
    let fade = 0;
    if (sd.y > 0 && d.z < -0.05 && !(s.indoors && !s.shell)) {
      c.set(d.x, d.y, d.z, 0).applyMatrix4(cam.projectionMatrix);
      const x = c.x / c.w, y = c.y / c.w, edge = Math.max(Math.abs(x), Math.abs(y));
      fade = smooth(1.02, 0.86, edge) * smooth(0.2, 1.2, power) * smooth(0, 0.03, sd.y);
      u.sunUV.value.set(x * 0.5 + 0.5, 0.5 - y * 0.5);
      u.sunDir.value.copy(d);
      const k = ((Math.min(power, 8) / 4.5) ** 0.6) / Math.max(power, 1e-4);
      u.sunColor.value.set(s.direct[0] * k, s.direct[1] * k, s.direct[2] * k);
      const disc = h.sky?.u?.sunDisc?.value as THREE.Vector3 | undefined;
      u.sunRef.value = Math.max(14, (disc ? luminance([disc.x, disc.y, disc.z]) : 30) * ex);
    }
    sunOn = fade > 0.001; u.sunFade.value = sunOn ? fade : 0;
  };
  return { node, solve, frame };
}

function makeBlur(h: Host) {
  const { camera: cam, services, state } = h.ctx;
  const taps = h.quality === 'ultra' ? TAPS_ULTRA : TAPS;
  const u = { move: mat(), aspect: u2(16 / 9, 1), px: uf(1 / 720), boxes: [0, 1].map(() => ({ inv: mat(), half: u3(0, 0, 0) })) };
  const rt = target('lens.blur');
  let on = false, amount = 0;

  const node = (src: N, g: Graph): N => {
    const S = g.S;
    const free = (p: N): N => {
      let f: N = float(1);
      for (const b of u.boxes) {
        const q = b.inv.mul(vec4(p, 1)).xyz.abs().sub(b.half).toVar();
        f = min(f, b.half.x.greaterThan(0).select(saturate(max(q.x, max(q.y, q.z)).div(FEATHER)), float(1)));
      }
      return f;
    };
    const motion = (st: N) => {
      const d = S.dist(S.snap(st)).toVar(), p = S.pos(st, d).toVar();
      const c = u.move.mul(vec4(p, 1)).toVar();
      const was = c.xy.div(max(c.w, 0.05)).mul(vec2(0.5, -0.5)).add(0.5);
      const v = st.sub(was).mul(u.aspect).mul(0.5).toVar();
      const f = free(p).toVar();
      const e = length(v).div(MAX_STREAK * 0.5).toVar();
      return { d, f, v: v.mul(T.inverseSqrt(e.mul(e).add(1))).mul(f).toVar() };
    };
    const build = (ctx: N) => {
      m = material('lens.blur', Fn(() => {
        const st = uv().toVar();
        const c0 = src.sample(st).level(0).toVar();
        const out = T.safeHalfFloat(c0).rgb.toVar();
        const C = motion(st);
        const len = length(C.v).toVar();
        If(len.greaterThan(u.px.mul(0.25)), () => {
          const dirUV = C.v.div(u.aspect).toVar();
          const j = T.interleavedGradientNoise(T.screenCoordinate.xy).sub(0.5).toVar();
          const ext = C.d.mul(0.08).add(0.15).toVar();
          const w0 = float(1 / taps);
          const sum = out.mul(w0).toVar(), wsum = w0.toVar();
          Loop(taps, ({ i }: N) => {
            const t = float(i).add(0.5).add(j.mul(0.8)).div(taps).mul(2).sub(1).toVar();
            const q = clamp(st.add(dirUV.mul(t)), 0.001, 0.999).toVar();
            const M = motion(q);
            const dist = abs(t).mul(len).add(u.px.mul(0.5)).toVar(), lq = length(M.v).toVar();
            const dz = M.d.sub(C.d).div(ext).toVar();
            const front = saturate(dz.negate().add(1)), back = saturate(dz.add(1));
            const reach = saturate(float(1.25).sub(dist.div(max(lq, 1e-5))));
            const ours = saturate(float(1.25).sub(dist.div(len)));
            const w = max(front.mul(reach), back.mul(ours)).mul(M.f).toVar();
            sum.addAssign(T.safeHalfFloat(src.sample(q).level(0)).rgb.mul(w));
            wsum.addAssign(w);
          });
          out.assign(mix(out, sum.div(wsum), smoothstep(0.25, 1, len.div(u.px))));
        });
        return vec4(out, c0.a);
      })(), ctx);
    };
    let m: N;
    return chain(src, rt.texture, build, (r, w, hgt, canSkip) => {
      if (!on && canSkip) return src.value;
      u.aspect.value.set(w / hgt, 1); u.px.value = 1 / hgt;
      rt.setSize(w, hgt);
      draw(r, m, rt);
      return rt.texture;
    });
  };

  const pos = new THREE.Vector3(), lastPos = new THREE.Vector3(), vel = new THREE.Vector3(), spin = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), axis = new THREE.Vector3(), ctr = new THREE.Vector3();
  const rot = new THREE.Quaternion(), lastRot = new THREE.Quaternion(), dq = new THREE.Quaternion(), pq = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1), proj = new THREE.Matrix4(), shift = new THREE.Matrix4(), world = new THREE.Matrix4();
  let seen = false;

  const stop = () => { on = false; amount = 0; vel.set(0, 0, 0); spin.set(0, 0, 0); };
  const keep = (i: number, obj: THREE.Matrix4, y: number, z: number, hx: number, hy: number, hz: number) => {
    const b = u.boxes[i];
    b.inv.value.multiplyMatrices(obj, shift.makeTranslation(0, y, z)).invert().multiply(cam.matrixWorld);
    b.half.value.set(hx, hy, hz);
  };

  const frame = (f: Frame) => {
    pos.setFromMatrixPosition(cam.matrixWorld);
    rot.setFromRotationMatrix(cam.matrixWorld).normalize();
    dq.copy(lastRot).invert().premultiply(rot);
    if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
    const s = Math.hypot(dq.x, dq.y, dq.z), turned = 2 * Math.atan2(s, dq.w);
    if (f.dt <= 0 && seen && !f.snap) {
      if (state.paused || pos.distanceTo(lastPos) > 1e-3 || turned > 1e-3) stop();
      return;
    }
    const fresh = !seen || f.snap || f.dt <= 0;
    v.subVectors(pos, lastPos);
    lastPos.copy(pos); lastRot.copy(rot); seen = true;
    const dt = Math.max(f.dt, 1 / 500);
    v.divideScalar(dt);
    if (fresh || v.length() > CUT_SPEED || turned > CUT_ANGLE) { stop(); return; }

    if (s > 1e-7) w.set(dq.x, dq.y, dq.z).multiplyScalar(turned / s / dt); else w.set(0, 0, 0);
    w.clampLength(0, TURN_MAX);
    const k = h.capture ? 1 : 1 - Math.exp(-dt / SMOOTHING);
    vel.lerp(v, k); spin.lerp(w, k);

    const pl = services.player, car = pl?.vehicle ?? null;
    let speed = vel.length();
    if (pl) speed = !car && pl.mode === 'foot' ? 0 : Math.min(speed, Math.hypot(pl.velocity.x, pl.velocity.z));
    amount = smooth(SPEED_FROM, SPEED_FULL, speed);
    on = amount > 0.01;
    if (!on) return;

    const open = SHUTTER * amount;
    const e = proj.copy(cam.projectionMatrix).elements;
    e[8] = 0; e[9] = 0;
    const rate = spin.length();
    pq.copy(rot);
    if (rate > 1e-6) pq.premultiply(dq.setFromAxisAngle(axis.copy(spin).divideScalar(rate), -rate * open * TURN_SHARE));
    u.move.value.compose(ctr.copy(pos).addScaledVector(vel, -open), pq, one).invert().premultiply(proj).multiply(cam.matrixWorld);

    for (const b of u.boxes) b.half.value.set(0, 0, 0);
    if (car?.object) {
      car.object.updateWorldMatrix(true, false);
      const sz = car.size, low = 0.1, hx = sz.x / 2 + MARGIN, hz = sz.z / 2 + MARGIN;
      const top = Math.max(sz.y, car.seat ? car.seat.y + 1.15 : 0, sz.x < 1 ? 2.1 : 0) + MARGIN;
      const hy = (top - low) / 2, cy = low + hy;
      const rear = car.articulated ? car.object.getObjectByName('body_rear') : undefined;
      if (rear) {
        rear.updateWorldMatrix(true, false);
        keep(0, car.object.matrixWorld, cy, -hz / 2 + 1, hx, hy, hz / 2 + 1);
        keep(1, rear.matrixWorld, cy, hz / 2, hx, hy, hz / 2);
      } else {
        keep(0, car.object.matrixWorld, cy, 0, hx, hy, hz);
        const body = pl!.character?.object;
        if (body?.visible && body.parent) { body.updateWorldMatrix(true, false); keep(1, body.matrixWorld, 0.95, 0, 0.45, 0.95, 0.45); }
      }
    } else if (pl) {
      keep(0, world.makeTranslation(pl.position.x, pl.position.y, pl.position.z), 0.98, 0, 0.5, 0.95, 0.5);
    }
  };
  return { node, frame, get amount() { return on ? amount : 0; } };
}

export default defineFeature({
  name: 'lens',
  order: 90,
  on: [],
  create(h) {
    const bloom = makeBloom(h), blur = makeBlur(h);
    let src: N = null;
    h.shared.lens = { blur: () => blur.amount };
    return {
      replaces: ['bloom'],
      resolve(color, g) { src = blur.node(T.convertToTexture(color), g); return src; },
      bloom(hdr, g) { return bloom.node(src ?? T.convertToTexture(hdr), g); },
      solve: bloom.solve,
      preRender(f) { bloom.frame(); blur.frame(f); },
    };
  },
});
