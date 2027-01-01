
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import type { Host } from '../../render/features.ts';
import { shining } from '../rendering/lightpop/postlight.ts';
import { clamp, smooth } from '../util.ts';
import { Mirror, REACH, strength, type Eye, type Ground, type Source } from './water-bodya-night-lamps.ts';
import { SLOPE_RANGE } from './water-leap-waves.ts';
import { around, mapLayout } from './water-light-leap.ts';
import type { Waters } from './water-site.ts';
import type { WaterU } from './water-surface.ts';

type N = any;
const T: N = TSL;
const { If, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, exp, dot, normalize } = T;
const u4 = () => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);

const LAMPS = 8;

const state = u4();
const moon = u4();
const horizon = u4();
const lampAt = Array.from({ length: LAMPS }, u4), lampCol = Array.from({ length: LAMPS }, u4);

const glow = T.property('vec3', 'waterNightGlow');
const share = T.property('vec2', 'waterNightShare');
let live = false;


let shone = 0;
const mirror = new Mirror(LAMPS);
let next = 0, last = -1, size = -1, filled = -1;
const eye: Eye = { x: 1e9, y: 0, z: 0, fx: 1, fz: 0 }, fwd = new THREE.Vector3();
let chosen = { x: 1e9, z: 0, fx: 1, fz: 0 };
let backdrop = 0, backdropAim = 0;

function findBackdrop(ctx: Ctx) {
  let sum = 0, wsum = 0;
  for (const b of ctx.geo.buildingsNear(eye.x + eye.fx * 70, eye.z + eye.fz * 70, 120)) {
    const r = b.polygon?.[0];
    if (!r || !(b.height > 5)) continue;
    let best = Infinity;
    for (let i = 0; i < r.length; i += Math.max(1, r.length >> 3)) {
      const dx = r[i][0] - eye.x, dz = r[i][1] - eye.z, d = Math.hypot(dx, dz);
      if (d > 8 && d < 220 && (dx * eye.fx + dz * eye.fz) / d > 0.75 && d < best) best = d;
    }
    if (best < Infinity) { const w = b.height / (best * best); sum += w * best; wsum += w; }
  }
  return wsum > 0 ? sum / wsum : 0;
}

const usable = new WeakMap<Source, boolean>();

const lattice = new Map<number, number>();

function ground(W: Waters, U: WaterU): Ground {
  const F = W.M.F, t = W.M.t;
  if (lattice.size > 20000) lattice.clear();
  return {
    water(x, z) {
      const i = Math.round(x), j = Math.round(z), key = (i + 32768) * 65536 + j + 32768;
      let y = lattice.get(key);
      if (y === undefined) {
        const b = W.at(i, j);
        lattice.set(key, (y = b && b.kind !== 'pool' && W.wet(i, j) ? W.surface(b, i, j) : NaN));
      }
      return y;
    },
    clear(ax, ay, az, bx, by, bz) {
      const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 2.5), win = U.win.value as THREE.Vector4;
      let pass = 1;
      for (let i = 1; i < n; i++) {
        const f = i / n;
        if ((1 - f) * d < 1.5) break;
        const x = ax + (bx - ax) * f, y = ay + (by - ay) * f, z = az + (bz - az) * f;
        if (F.inBuilding(x, z, 0) || t.at(x, z) > y + 0.5) return 0;
        if (win.w > 0) {
          const u = Math.floor((x - win.x) * win.z * U.sn), v = Math.floor((z - win.y) * win.z * U.sn);
          if (u >= 0 && v >= 0 && u < U.sn && v < U.sn) {
            const o = (v * U.sn + u) * 4, h = THREE.DataUtils.fromHalfFloat;
            if (h(U.around[o + 1]) > 0.4 && y < h(U.around[o]) && y > h(U.around[o + 2])) pass *= 0.8;
          }
        }
      }
      return Math.max(pass, 0.35);
    },
  };
}

function* candidates(host: Host, W: Waters, x: number, z: number): Generator<Source> {
  for (const l of host.lamps.around(x, z, REACH)) {
    if (l.indoors || l.power <= 0) continue;
    let ok = usable.get(l);
    if (ok === undefined) usable.set(l, (ok = !W.M.F.inBuilding(l.x, l.z, 0) && W.near(l.x, l.z, 60).some((b) => b.kind !== 'pool')));
    if (ok) yield l;
  }
}

export function nightView(ctx: Ctx, W: Waters, U: WaterU, cam: THREE.Camera, t: number) {
  if (!live) return;
  const host = (ctx.services.env as { host?: Host } | undefined)?.host;
  if (!host) return;
  const st = host.state, k = st.indoors && !st.shell ? 0 : smooth(0.3, 0.85, st.night);
  const S = state.value as THREE.Vector4;
  if (k <= 0) { if (S.x > 0) { S.set(0, 0, 0, 0); mirror.clear(); last = -1; backdrop = backdropAim = 0; } return; }
  const p = cam.position, gap = t - last;
  const jump = host.capture || last < 0 || gap < 0 || gap > 1 || Math.hypot(p.x - eye.x, p.z - eye.z) > 20;
  last = t;
  cam.getWorldDirection(fwd);
  const fl = Math.hypot(fwd.x, fwd.z);
  eye.x = p.x; eye.y = p.y; eye.z = p.z;
  if (fl > 0.05) { eye.fx = fwd.x / fl; eye.fz = fwd.z / fl; }
  const level = clamp(st.lampLevel, 0, 1);
  const win = U.win.value as THREE.Vector4, map = win.w > 0 ? win.x * 7 + win.y : -1;
  const shift = Math.hypot(eye.x - chosen.x, eye.z - chosen.z), turn = eye.fx * chosen.fx + eye.fz * chosen.fz;
  if (shone !== shining.rev) { shone = shining.rev; size = -1; }
  const stale = size !== host.lamps.size || map !== filled || S.x === 0;
  const due = jump ? stale || shift > 0.01 || turn < 0.99999 : t >= next && (stale || mirror.owed || shift > 0.5 || turn < 0.995);
  if (level > 0.01 && due) {
    next = t + 0.25; size = host.lamps.size; filled = map; chosen = { x: eye.x, z: eye.z, fx: eye.fx, fz: eye.fz };
    if (W.near(eye.x, eye.z, REACH).length) { mirror.choose(candidates(host, W, eye.x, eye.z), eye, ground(W, U), jump); backdropAim = findBackdrop(ctx); }
    else { mirror.clear(); backdropAim = 0; }
  }
  if (!jump) mirror.step(Math.min(gap, 0.1));
  backdrop = jump || !backdrop || !backdropAim ? backdropAim : backdrop + (backdropAim - backdrop) * Math.min(1, gap * 1.5);
  let n = 0;
  if (level > 0.01) for (const s of mirror.slots) {
    if (!s) continue;
    const l = s.l, g = strength(s, eye) * level;
    lampAt[n].value.set(l.x, l.y, l.z, 1);
    const { r, g: gr, b } = l.color, top = Math.max(r, gr, b, 1e-3), lum = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    const c = (g * Math.min(1, (lum / top) * 1.4)) / top;
    lampCol[n++].value.set(r * c, gr * c, b * c, 0);
  }
  const md = host.sky.u.moonDir.value as THREE.Vector3, sunY = host.env.sunDirection.y;
  moon.value.set(md.x, md.y, md.z, backdrop);
  const dark = smooth(-0.14, -0.28, sunY), top = Math.max(st.fog[0], st.fog[1], st.fog[2], 1e-4), cap = Math.min(1, 0.08 / top);
  horizon.value.set(st.fog[0] * cap, st.fog[1] * cap, st.fog[2] * cap, 0.02 + 0.5 * top + 0.6 * (1 - dark));
  S.set(k, n, smooth(-0.1, -0.25, sunY) * (1 - st.deck), level * dark);
}


export interface NightIn {
  U: WaterU;
  W: N; A: N;
  VT: N; sdist: (st: N) => N;
  P: N; V: N; dist: N; gx: N; gy: N; slope: N; sigma: N; pool: N; canopy: N; moving: N; flow: N;
  open: N;
  refl: N; k: N; m: N;
}

const fresnel = (c: N) => saturate(c).oneMinus().pow(5).mul(0.98).add(0.02);

function streak(V: N, L: N, ahead: N, side: N, ru: N, rv: N, su: N, sv: N) {
  const H = normalize(V.add(L)).toVar();
  const d = H.xz.div(max(H.y, 0.25)).toVar();
  const u = dot(d, ahead).sub(ru).div(su), v = dot(d, side).sub(rv).div(sv);
  return exp(u.mul(u).add(v.mul(v)).mul(-0.5));
}

export function nightWater(i: NightIn) {
  const { U, P, V, dist, refl } = i;
  glow.assign(vec3(0));
  share.assign(vec2(0));
  If(U.sun.y.lessThan(0.1).and(i.pool.lessThan(0.5)), () => { i.m.x.assign(mix(float(1), i.m.x, smoothstep(0, 0.1, U.sun.y))); });
  If(state.x.greaterThan(0).and(i.pool.lessThan(0.5)), () => {
    const k = state.x.mul(i.k.y.oneMinus()).toVar();
    const ahead = normalize(V.xz.negate().add(1e-5)).toVar(), side = vec2(ahead.y.negate(), ahead.x).toVar();

    const tile = (q: N, sc: number, o: number) => i.W.sample(q.div(sc).add(o)).grad(i.gx.div(sc), i.gy.div(sc)).xy.mul(255).sub(128).mul(SLOPE_RANGE / 127);
    const wave = vec2(0).toVar();
    If(i.moving.greaterThan(0.5), () => {
      const ph = T.fract(U.time.div(4)).toVar(), w0 = T.abs(ph.mul(2).sub(1)).oneMinus().toVar();
      const run = i.flow.mul(min(float(1), float(0.6).div(max(T.length(i.flow), 1e-3)))).mul(6).toVar();
      const a = tile(P.xz.sub(run.mul(ph.sub(0.5))), 7, 0.37), b = tile(P.xz.sub(run.mul(T.fract(ph.add(0.5)).sub(0.5))), 7, 0.71);
      wave.assign(mix(b, a, w0).div(T.sqrt(w0.mul(w0).add(w0.oneMinus().pow(2)))));
    }).Else(() => {
      const p = P.xz.sub(U.drift.zw.mul(0.3)).toVar();
      wave.assign(mix(tile(p, 5.3, 0.37), tile(p, 17, 0.71), smoothstep(12, 45, dist)));
    });
    const fine = i.slope.div(max(i.sigma, 0.008)).toVar();
    const wu = dot(wave, ahead).toVar(), wv = dot(wave, side).toVar();
    const fu = dot(fine, ahead).clamp(-3, 3).toVar(), fv = dot(fine, side).clamp(-3, 3).toVar();

    const rough = saturate(i.sigma.div(0.04)).mul(0.5).add(0.75).toVar();
    const steep = smoothstep(0.35, 0.65, V.y).toVar(), calm = mix(1, 0.55, steep).toVar();
    const su = rough.mul(0.065).mul(mix(1, 0.8, steep)).toVar(), sv = rough.mul(mix(0.03, 0.035, smoothstep(10, 100, dist))).toVar();
    const ru = wu.mul(0.06).add(fu.mul(0.03)).mul(rough).mul(calm).toVar(), rv = wv.mul(0.012).add(fv.mul(0.01)).mul(rough).mul(calm).toVar();
    const glint = mix(smoothstep(-0.6, 1.6, fu.mul(0.8).add(wu.mul(0.6))).mul(1.7).add(0.08), smoothstep(-1.4, 2.2, fu.mul(0.5).add(wu.mul(0.8))).mul(1.1).add(0.3), steep).toVar();
    const F = fresnel(V.y).toVar();
    const sum = vec3(0).toVar();

    for (let n = 0; n < LAMPS; n++) {
      If(state.y.greaterThan(n), () => {
        const to = lampAt[n].xyz.sub(P).toVar(), r = T.length(to).toVar(), L = to.div(max(r, 0.1)).toVar();
        const facing = dot(L.xz, ahead).div(max(T.length(L.xz), 1e-3)).toVar();
        If(facing.greaterThan(0.96).and(to.y.greaterThan(0)), () => {
          const x = streak(V, L, ahead, side, ru, rv, su, sv).mul(smoothstep(0.96, 0.985, facing));
          const fall = float(1).div(r.div(30).pow(1.8).add(1)).mul(F.mul(1.5).add(0.3));
          sum.addAssign(lampCol[n].xyz.mul(x.mul(fall).mul(glint).mul(1.4)));
        });
      });
    }

    const low = smoothstep(0.45, 0.75, moon.y).oneMinus().toVar();
    const m = streak(V, moon.xyz, ahead, side, ru.mul(mix(0.6, 1.5, low)), rv.mul(mix(1, 2.2, low)), su.mul(mix(0.8, 1.7, low)), sv.mul(mix(1.3, 2.6, low)));
    const spark = smoothstep(-0.1, 1.8, fu.mul(0.9).add(wu.mul(0.7))).mul(2).add(0.08);
    share.assign(vec2(m.mul(mix(spark, glint, steep)).mul(mix(0.6, 1.0, low)).mul(state.z).mul(k), k));

    const lean = wu.mul(0.6).add(fu.mul(0.5)).toVar();
    const near = smoothstep(50, 160, dist).oneMinus().toVar();
    const shade = mix(1, exp(lean.mul(0.4)).clamp(0.5, 1.9), k.mul(near)).toVar();
    i.m.y.mulAssign(shade);
    refl.rgb.mulAssign(shade);
    const open = i.open.mul(0.6).add(0.4).mul(i.canopy.mul(0.6).oneMinus());
    sum.addAssign(horizon.xyz.mul(smoothstep(0.5, 2.3, lean)).mul(F.mul(1.3).add(0.16)).mul(open).mul(near));

    const { VT, sdist } = i;
    const vp = T.positionView.toVar(), d0 = vp.z.negate().toVar();
    If(d0.lessThan(160).and(state.w.greaterThan(0.01)).and(moon.w.greaterThan(0)), () => {
      const toUV = (q: N) => q.xy.mul(U.proj.xy).div(max(q.z.negate(), 1e-3)).mul(vec2(0.5, -0.5)).add(0.5);
      const inside = (st: N) => { const e = min(st, st.oneMinus()); return min(e.x, e.y); };
      const view = (x: N, y: N, z: N) => T.cameraViewMatrix.mul(vec4(x, y, z, 0)).xyz;
      const Av = view(ahead.x, float(0), ahead.y).toVar(), upV = view(float(0), float(1), float(0)).toVar();
      const rtV = view(side.x, float(0), side.y).toVar();
      const guess = max(moon.w.sub(dist.mul(T.length(V.xz))), 10).toVar();
      const run = sdist(toUV(vp.add(Av.mul(guess)).add(upV.mul(8))).clamp(0.001, 0.999)).sub(d0).div(max(Av.z.negate(), 0.1)).clamp(8, 220).toVar();
      const rise = V.y.div(max(T.length(V.xz), 0.2)).add(ru.mul(0.6)).toVar();
      const base = vp.add(Av.mul(run)).add(rtV.mul(rv.mul(run).mul(0.8))).toVar();
      const signed = mapLayout(U);
      const wallAt = (o: number) => {
        const w = P.xz.add(ahead.mul(run.add(o)));
        const { s: c } = around(i.A.sample(w.sub(U.win.xy).mul(U.win.z)).level(0).toVar(), signed);
        return saturate(c.y).oneMinus().mul(smoothstep(3, 9, c.x.sub(c.z)));
      };
      const wall = wallAt(3).add(wallAt(9)).mul(0.5).mul(U.win.w).toVar();
      If(wall.greaterThan(0.01), () => {
        const acc = vec3(0).toVar();
        let wsum = 0;
        for (const o of [-0.06, -0.01, 0.04, 0.1, 0.17, 0.25]) {
          const w = Math.exp(-0.5 * (o / (o > 0 ? 0.2 : 0.1)) ** 2); wsum += w;
          const up = rise.add(o).mul(run).toVar();
          const st = toUV(base.add(upV.mul(max(up, 2)))).toVar();
          const c = VT.sample(st.clamp(0.001, 0.999)).level(2.5).rgb.clamp(0, 0.8).toVar();
          const lum = max(T.luminance(c), 1e-4).toVar();
          const leafy = smoothstep(1.0, 1.2, c.y.div(max(max(c.x, c.z), 1e-4))).oneMinus();
          const warm = smoothstep(1.0, 1.4, c.x.div(max(c.z, 1e-4)));
          const lit = c.mul(saturate(lum.sub(horizon.w).div(lum))).mul(leafy).mul(warm);
          acc.addAssign(lit.mul(smoothstep(0, 0.06, inside(st)).mul(smoothstep(1.5, 4, up)).mul(w)));
        }
        const got = acc.mul(14 / wsum).mul(F.mul(1.2).add(0.4)).toVar();
        sum.addAssign(got.div(T.luminance(got).mul(4).add(1)).mul(wall).mul(glint.mul(0.8).add(0.2)).mul(state.w).mul(smoothstep(100, 160, d0).oneMinus()).mul(smoothstep(90, 160, run).oneMinus()));
      });
    });
    glow.assign(min(sum, 6).mul(k));
  });
}

export function nightOut(m: THREE.MeshStandardNodeMaterial) {
  live = true;
  const mat = m as N, setup = mat.setupLightingModel;
  mat.setupLightingModel = function (this: N, ...a: N[]) {
    const model = setup.apply(this, a);

    const base = Object.getPrototypeOf(model);
    if (!wrapped.has(base)) wrapped.set(base, wrap(base));
    return Object.setPrototypeOf(model, wrapped.get(base));
  };
}

const wrapped = new WeakMap<object, N>();

function wrap(base: N) {
  const proto = Object.create(base);
  proto.direct = function (this: N, input: N, builder: N) {
    const { reflectedLight, lightNode, lightColor } = input, key = !!(lightNode?.light?.isSunLight || lightNode?.light?.isDirectionalLight);
    const before = reflectedLight.directSpecular.toVar();
    base.direct.call(this, input, builder);
    If(state.x.greaterThan(0), () => {
      const keep = share.y.mul(key ? state.z.mul(0.5) : 0.9).oneMinus();
      const lit = before.add(reflectedLight.directSpecular.sub(before).mul(keep));
      reflectedLight.directSpecular.assign(key ? lit.add(lightColor.mul(share.x)) : lit);
    });
  };
  proto.indirect = function (this: N, builder: N) {
    base.indirect.call(this, builder);
    If(state.x.greaterThan(0), () => { builder.context.reflectedLight.directSpecular.addAssign(glow); });
  };
  return proto;
}
