
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;
const { Fn, If, float, vec2, vec3, vec4, mix, max, min, abs, dot, fract, floor, step, smoothstep, saturate, length, normalize, select } = T;

export const ROOM = {
  day: 0.1,
  lamp: 0.48,
  fitting: 3.2,
  f0: 0.13,
  mirror: 0.75,
  lobe: 0.06,
  meanLamp: 0.39, meanDay: 0.45,
};

const u = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);

export class GlassLight {
  readonly day: N = u(new THREE.Vector3(1, 1, 1));
  readonly sun: N = u(new THREE.Vector3(0.48, 0.78, 0.4));
  readonly handed: N = u(0);
  off = false;
  follow(env: { daylight?: { color: THREE.Color }; uniforms?: { sunDirection: unknown }; night?: number } | undefined) {
    if (!env) return;
    const c = env.daylight?.color;
    if (c) this.day.value.set(c.r, c.g, c.b); else this.day.value.setScalar(1 - (env.night ?? 0));
    const s = (env.uniforms?.sunDirection as N)?.value;
    if (s) this.sun.value.copy(s);
    this.handed.value = (env as N).localReflections?.active?.value ?? 0;
  }
}

const lights = new WeakMap<object, GlassLight>();
export function glassLight(owner: object): GlassLight {
  let l = lights.get(owner);
  if (!l) lights.set(owner, (l = new GlassLight()));
  return l;
}

const LO = 0.25, STEPS = 254 / Math.log2(170 / 0.25);
export const packLength = (m: number) => Math.round(Math.min(254, Math.max(0, Math.log2(Math.max(m, LO) / LO) * STEPS)));
export const unpackLength = (k: N): N => T.exp2(k.div(STEPS)).mul(LO);
export const packSize = (w: number, h: number) => packLength(w) * 256 + packLength(h);
export function unpackSize(v: N): N {
  const k = floor(v.add(0.5)), w = floor(k.div(256));
  return unpackLength(vec2(w, k.sub(w.mul(256))));
}

export function measure(pos: ArrayLike<number>, idx: ArrayLike<number>, data: Float32Array, cu: (i: number) => number, cv: (i: number) => number, each: (i: number, w: number, h: number) => void) {
  const n = data.length / 4, up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const find = (i: number): number => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = find(idx[t]); up[find(idx[t + 1])] = a; up[find(idx[t + 2])] = a; }
  const best = new Float32Array(n * 3), e = [0, 0, 0], f = [0, 0, 0];
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const u1 = data[a * 4 + cu(a)], v1 = data[a * 4 + cv(a)];
    const du1 = data[b * 4 + cu(a)] - u1, dv1 = data[b * 4 + cv(a)] - v1, du2 = data[c * 4 + cu(a)] - u1, dv2 = data[c * 4 + cv(a)] - v1;
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-9) continue;
    for (let k = 0; k < 3; k++) { e[k] = pos[b * 3 + k] - pos[a * 3 + k]; f[k] = pos[c * 3 + k] - pos[a * 3 + k]; }
    const area = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]), r = find(a) * 3;
    if (area <= best[r]) continue;
    let w = 0, h = 0;
    for (let k = 0; k < 3; k++) { w += ((e[k] * dv2 - f[k] * dv1) / det) ** 2; h += ((f[k] * du1 - e[k] * du2) / det) ** 2; }
    best[r] = area; best[r + 1] = Math.sqrt(w); best[r + 2] = Math.sqrt(h);
  }
  for (let i = 0; i < n; i++) { const r = find(i) * 3; each(i, best[r] > 0 ? best[r + 1] : 1.6, best[r] > 0 ? best[r + 2] : 2); }
}

export interface Opening {
  size: N;
  q: N;
  at: N;
  id: N;
  on: N;
  even?: N;
  mask?: N;
  bars?: N;
  tint?: readonly [number, number, number];
}

const K = (k: keyof typeof ROOM): N => float(ROOM[k]);

const spread = (x: N, a: number, b: number, c: number): N => fract(vec3(x).mul(vec3(a, b, c)).add(vec3(0.137, 0.571, 0.829))).toVar();

function hash3(x: N): N {
  const p = fract(vec3(x).mul(vec3(0.1031, 0.103, 0.0973)).add(vec3(0.31, 0.57, 0.83))).toVar();
  p.addAssign(dot(p, p.yzx.add(33.33)));
  return fract(p.xxy.add(p.yzz).mul(p.zyx)).toVar();
}

export function roomGlass(o: Opening, night: N, L: GlassLight) {
  const outE = vec3(0).toVar('roomE'), outR = float(0.08).toVar('roomR');
  const body = Fn(() => {
    const q = vec2(o.q).toVar(), vp = vec3(T.positionView).toVar();
    const qx = T.dFdx(q).toVar(), qy = T.dFdy(q).toVar(), px3 = T.dFdx(vp).toVar(), py3 = T.dFdy(vp).toVar();
    const at = saturate(vec2(o.at)).toVar(), on = float(o.on).toVar(), id = float(o.id).toVar();
    const drawn = float(o.bars ?? 0).toVar(), even = float(o.even ?? 0).toVar(), mask = float(o.mask ?? 1).toVar();
    const outC = vec3(0.05).toVar();
    outE.assign(vec3(0)); outR.assign(0.08);

    If(mask.greaterThan(0.001), () => {
      const size = vec2(o.size).max(0.3).toVar();
      const dist = max(length(vp), 0.1).toVar(), Vv = vp.div(dist).toVar();
      const toWorld = (v: N): N => T.cameraWorldMatrix.mul(vec4(v, 0)).xyz;
      const Vw = toWorld(Vv).toVar(), n0 = toWorld(normalize(vec3(T.normalViewGeometry))).toVar();
      const Nw = select(dot(n0, Vw).greaterThan(0), n0.negate(), n0).toVar();
      const upright = smoothstep(0.5, 0.8, Nw.y.abs()).oneMinus().toVar();
      const side = vec3(Nw.z, 0, Nw.x.negate()).div(max(length(Nw.xz), 0.05)).toVar();
      const det = qx.x.mul(qy.y).sub(qx.y.mul(qy.x)).toVar();
      const run0 = dot(toWorld(px3.mul(qy.y).sub(py3.mul(qx.y))), side).mul(T.sign(det));
      const Tw = side.mul(select(run0.lessThan(0), float(-1), float(1))).toVar();
      const px = max(length(qx.mul(size)), length(qy.mul(size))).clamp(0.0005, 50).toVar();
      const detail = smoothstep(0.12, 0.4, px.div(min(size.x, size.y).min(3))).oneMinus().toVar();
      const seen = length(px3.mul(qy.y).sub(py3.mul(qx.y))).div(max(abs(det), 1e-14)).div(size.x);
      detail.mulAssign(step(0.4, seen).mul(step(seen, 2.5)));


      const r1 = spread(id, 91.7, 37.3, 13.1), r2 = spread(id, 57.31, 23.17, 71.93), r3 = spread(id, 29.71, 83.17, 47.3);
      const calm = (v: N, m = 0.5): N => mix(v, float(m), even);

      const split = vec2(select(size.x.greaterThan(9), floor(size.x.div(6).add(0.5)), float(1)), select(size.y.greaterThan(8), floor(size.y.div(4.5).add(0.5)), float(1))).toVar();
      const cell = min(floor(at.mul(split)), split.sub(1)).toVar();
      const c = at.mul(split).sub(cell).toVar(), S = size.div(split).toVar();
      const r4 = spread(id.add(cell.x.mul(0.1371)).add(cell.y.mul(0.2917)), 67.13, 19.37, 43.91);

      const day = vec3(L.day).toVar(), dusk = smoothstep(0.1, 0.7, night).toVar();
      const bulb = mix(mix(vec3(1, 0.52, 0.22), vec3(1, 0.7, 0.42), saturate(r1.x.mul(1.3))), vec3(1, 0.93, 0.84), step(0.9, r1.x).mul(even.oneMinus())).toVar();
      const power = on.mul(calm(mix(0.7, 1.25, r1.y), 0.95)).mul(K('lamp')).toVar();
      const sunIn = saturate(dot(Nw, L.sun)).toVar();
      const sky = day.mul(K('day')).mul(calm(mix(0.75, 1.3, r1.z), 1)).mul(sunIn.mul(0.6).add(0.85)).toVar();
      const inside = sky.mul(K('meanDay')).add(bulb.mul(power).mul(K('meanLamp'))).toVar();

      If(detail.mul(upright).greaterThan(0.01), () => {
        const aa = (d: N): N => saturate(d.div(px).add(0.5));
        const box = (p: N, lo: N, hi: N): N => { const d = min(p.sub(lo), hi.sub(p)); return aa(min(d.x, d.y)); };

        const dz = max(dot(Vw, Nw).negate(), 0.3).toVar();
        const d = vec3(dot(Vw, Tw), Vw.y, dz).div(dz).toVar();
        const o2 = vec2(c.x.sub(0.5).mul(S.x), c.y.mul(S.y)).toVar();
        const half = max(S.x.mul(0.5).add(0.45), 1.7).toVar();
        const sill = float(2.75).sub(S.y).clamp(0.05, 0.9).toVar();
        const top = S.y.add(0.3).toVar(), deep = mix(3.6, 5.6, r2.x).add(S.x.mul(0.25)).min(8).toVar();
        const shift = r2.y.sub(0.5).mul(0.5).toVar();
        const dx = select(abs(d.x).lessThan(1e-3), float(1e-3), d.x), dy = select(abs(d.y).lessThan(1e-3), float(1e-3), d.y);
        const tx = select(d.x.greaterThan(0), half.add(shift), shift.sub(half)).sub(o2.x).div(dx);
        const ty = select(d.y.greaterThan(0), top, sill.negate()).sub(o2.y).div(dy);
        const t = max(min(min(tx, ty), deep), 0).toVar();
        const hit = vec3(o2.add(d.xy.mul(t)), t).toVar();
        const hx = hit.x.sub(shift).toVar(), hy = hit.y.add(sill).toVar(), H = top.add(sill).toVar();
        const isBack = step(deep.sub(0.001), t).toVar(), isSide = step(tx, min(ty, deep)).toVar(), isFlat = isBack.oneMinus().mul(isSide.oneMinus()).toVar();
        const isCeil = isFlat.mul(step(0, d.y)).toVar(), isFloor = isFlat.sub(isCeil).toVar();

        const wall = mix(mix(vec3(0.78, 0.72, 0.62), vec3(0.62, 0.68, 0.7), step(0.55, r2.z)), vec3(0.72, 0.6, 0.5), step(0.82, r2.z)).toVar();
        const w = vec2(mix(hx, hit.z.sub(deep.mul(0.5)), isSide), hy).toVar();
        const span = mix(half, deep.mul(0.5), isSide).toVar();
        const bay = max(floor(span.mul(2).div(3.4).add(0.5)), 1).toVar(), bw = span.mul(2).div(bay).toVar();
        const bx = fract(w.x.add(span).div(bw)).sub(0.5).mul(bw).toVar(), wp = vec2(bx, hy).toVar();
        const kind = fract(r3.x.add(isSide.mul(0.37)).add(floor(w.x.add(span).div(bw)).mul(0.29))).toVar();
        const wood = mix(vec3(0.36, 0.22, 0.13), vec3(0.2, 0.2, 0.22), step(0.6, r3.y)).toVar();

        const flip = select(r3.z.greaterThan(0.5), float(-1), float(1));
        const fp = vec2(bx.mul(flip), hy).toVar();
        const door = box(fp, vec2(bw.mul(0.12), -1), vec2(bw.mul(0.12).add(0.95), 2.1)).mul(step(kind, 0.4)).toVar();
        const board = box(fp, vec2(bw.mul(-0.36), 1.0), vec2(bw.mul(0.04), 2.0)).mul(step(kind, 0.4));
        const board2 = box(wp, vec2(bw.mul(-0.34), 0.95), vec2(bw.mul(0.34), 2.15)).mul(step(0.4, kind)).mul(step(kind, 0.7)).toVar();
        const shelf = box(wp, vec2(bw.mul(-0.4), -1), vec2(bw.mul(0.4), 2.0)).mul(step(0.7, kind)).toVar();
        const row = fract(hy.div(0.42)).toVar(), col = floor(bx.div(0.16));
        const books = mix(vec3(0.5, 0.2, 0.14), vec3(0.2, 0.3, 0.45), fract(col.mul(0.618).add(floor(hy.div(0.42)).mul(0.37))));
        const stock = mix(wood.mul(0.5), mix(wood, books, 0.6), mix(0.6, step(row, 0.72).mul(step(0.15, fract(col.mul(0.754)))), smoothstep(0.03, 0.08, px).oneMinus()));
        const cab = aa(float(0.85).sub(hy)).mul(step(kind, 0.7));
        let surf: N = wall.mul(mix(0.6, 1, aa(hy.sub(0.12))));
        surf = mix(surf, wood, cab.mul(0.85));
        surf = mix(surf, wood.mul(1.1), door);
        surf = mix(surf, mix(vec3(0.25, 0.3, 0.28), vec3(0.95), step(0.5, r4.x)), max(board, board2));
        surf = mix(surf, stock, shelf);

        const grid = vec2(max(floor(half.mul(2).div(2.2).add(0.5)), 1), max(floor(deep.div(2.2).add(0.5)), 1)).toVar();
        const gs = vec2(half.mul(2), deep).div(grid).toVar();
        const g = fract(vec2(hx.add(half), hit.z).div(gs)).sub(0.5).mul(gs).toVar();
        const fit = box(g, vec2(-0.55, -0.22), vec2(0.55, 0.22)).mul(isCeil).toVar();
        const near = saturate(length(g.div(gs)).mul(1.6).oneMinus());
        const floorC = mix(vec3(0.3, 0.24, 0.19), vec3(0.22, 0.24, 0.27), step(0.5, r4.y));
        const alb = mix(mix(surf, floorC, isFloor), vec3(0.82, 0.8, 0.76), isCeil).toVar();

        const ex = half.sub(abs(hx)), ey = min(hy, H.sub(hy)), ez = deep.sub(hit.z);
        const corner = mix(mix(min(ex, ey), min(ey, ez), isSide), min(ex, ez), isFlat);
        const ao = mix(0.55, 1, smoothstep(0, 0.9, corner)).toVar();
        const face = mix(mix(1, 0.66, isSide), mix(0.8, 0.95, isCeil), isFlat);
        const lampL = face.mul(mix(0.45, 1.3, saturate(hy.div(H)))).mul(mix(1, near.mul(0.7).add(0.8), isCeil)).mul(mix(1.1, 0.8, t.div(deep))).toVar();
        const dayL = face.mul(mix(1.7, 0.28, saturate(t.div(deep)))).mul(mix(1, 0.6, isCeil)).toVar();
        let lit: N = alb.mul(ao).mul(sky.mul(dayL).add(bulb.mul(power.mul(lampL))));
        lit = mix(lit, sky.mul(0.6).add(mix(bulb, vec3(1), 0.4).mul(power).mul(K('fitting'))), fit);
        const room = vec3(lit).toVar();

        const tz = deep.mul(mix(0.3, 0.55, r4.z)).toVar();
        const m = o2.add(d.xy.mul(tz)).toVar(), mx = m.x.sub(shift).toVar(), my = m.y.add(sill).toVar();
        const pitch = float(2.4), mi = floor(mx.add(half).div(pitch)).toVar(), mf = fract(mx.add(half).div(pitch)).mul(pitch).sub(1.2).toVar();
        const mr = fract(mi.mul(0.618).add(r3.x.mul(3.7))).toVar(), mp = vec2(mf, my).toVar();
        const desk = box(mp, vec2(-0.85, -1), vec2(0.85, mix(0.75, 1.05, mr)));
        const thing = box(mp, vec2(mr.mul(0.6).sub(0.6), 0.7), vec2(mr.mul(0.6).sub(0.05), mix(1.15, 1.45, fract(mr.mul(7.1))))).mul(step(0.3, mr));
        const furn = max(desk, thing).mul(step(tz, t)).mul(step(0.12, r4.y)).toVar();
        const fc = mix(wood.mul(0.8), vec3(0.08, 0.08, 0.09), thing.mul(desk.oneMinus()));
        room.assign(mix(room, fc.mul(sky.mul(1.3).add(bulb.mul(power).mul(mix(0.5, 0.9, saturate(my))))), furn));

        const bl = o2.add(d.xy.mul(0.08)).toVar();
        const has = step(r3.z.mul(0.5).add(r4.x.mul(0.5)), 0.55).mul(even.oneMinus()).mul(step(S.y, 4.5));
        const drop = mix(0.15, 0.6, r2.x.mul(0.4).add(r4.y.mul(0.6))).mul(mix(1, 1.9, step(0.9, r1.z))).min(1.05);
        const foot = S.y.mul(drop.oneMinus()).toVar();
        const cover = aa(bl.y.sub(foot)).mul(has).toVar();
        const slat = mix(0.8, mix(0.62, 1, smoothstep(0.1, 0.5, fract(bl.y.div(0.07)))), smoothstep(0.012, 0.035, px).oneMinus());
        const rail = aa(foot.add(0.05).sub(bl.y));
        const cloth = mix(vec3(0.85, 0.8, 0.7), vec3(0.7, 0.72, 0.74), step(0.6, r2.z)).mul(slat).mul(mix(1, 0.6, rail));
        const through = mix(0.75, 0.4, saturate(bl.y.sub(foot).div(S.y)));
        room.assign(mix(room, cloth.mul(sky.add(bulb.mul(power).mul(through))), cover));

        const head = mix(0.6, 1, smoothstep(0, 0.25, S.y.sub(o2.y)));
        inside.assign(mix(inside, room.mul(head), detail.mul(upright)));
      });

      let bar: N = float(0);
      if (o.bars) {
        const n = vec2(max(floor(S.x.div(1.3).add(0.5)), 1), select(S.y.greaterThan(2.6), floor(S.y.div(1.8).add(0.5)), float(1))).toVar();
        const ls = S.div(n).toVar(), l = c.mul(n).toVar();
        const f = fract(l), inner = min(f, f.oneMinus()).mul(ls).toVar();
        const outer = min(c, c.oneMinus()).mul(S).toVar();
        const line = (e: N, w: number): N => {
          const ww = max(float(w), px.mul(0.5));
          return saturate(ww.sub(e).div(px).add(0.5)).mul(min(float(w).div(ww), 1));
        };
        const rail2 = select(n.y.lessThan(1.5).and(S.y.greaterThan(1.3)), line(abs(c.y.sub(0.55)).mul(S.y), 0.03), float(0));
        const b = max(max(line(min(outer.x, outer.y), 0.07), line(min(inner.x, inner.y), 0.03)), rail2);
        bar = mix(0.1, b, detail).mul(smoothstep(0.35, 0.6, min(S.x, S.y))).mul(drawn).toVar();
      }

      const ndv = saturate(dot(Vw, Nw).negate()).toVar();
      const fres = mix(K('f0').mul(calm(mix(0.8, 1.25, r2.y), 1)), float(0.75), ndv.oneMinus().pow(4).mul(1.4).min(1)).toVar();
      const refl = vec3(0).toVar();
      const own = L.handed.mul(smoothstep(110, 150, dist).oneMinus()).oneMinus().mul(dusk.oneMinus()).toVar();
      If(own.greaterThan(0.01), () => {
        const lean = vec2(r1.z, r3.y).sub(0.5).mul(vec2(0.16, 0.14)).add(c.sub(0.5).mul(vec2(0.06, 0.1))).mul(detail).mul(even.oneMinus()).toVar();
        const pn = normalize(Nw.add(side.mul(lean.x)).add(vec3(0, lean.y, 0)));
        const R = T.reflect(Vw, pn).toVar();
        const P = vec3(T.positionWorld).toVar();
        const run = float(45).div(max(dot(R, Nw), 0.3)).toVar();
        const sx = dot(P, side).add(dot(R, side).mul(run)).add(dot(Nw, vec3(53, 0, 117))).toVar();
        const sy = R.y.clamp(-1, 1).mul(16).add(T.positionGeometry.y.clamp(0, 60).mul(0.3)).add(6).toVar();
        const bi = floor(sx.div(16)).toVar(), bh = hash3(bi.add(5000)), bf = fract(sx.div(16));
        const roof = mix(5, 22, bh.x).mul(step(0.3, bh.y)).mul(step(0.08, bf));
        const block = saturate(roof.sub(sy).mul(2)).toVar();
        const win = step(0.4, fract(sx.div(2.7))).mul(step(0.45, fract(sy.div(3.6))));
        const wallC = mix(vec3(0.34, 0.2, 0.15), vec3(0.4, 0.38, 0.35), step(0.5, bh.z)).mul(mix(0.75, mix(1, 0.3, win), detail));
        const crowns = (w: number, o: number): N => {
          const u = sx.div(w).add(o).toVar(), i = floor(u), f = fract(u).sub(0.5).mul(2);
          const hgt = fract(i.mul(0.618).add(o)).mul(7).add(5);
          return hgt.sub(f.mul(f).mul(w * 0.45)).add(T.sin(sx.mul(2.3).add(i)).mul(0.35));
        };
        const crown = max(crowns(9, 0.3), crowns(6.5, 3.7).sub(2.5));
        const tree = saturate(crown.sub(sy).mul(1.2)).toVar();
        const leaf = T.sin(sx.mul(1.9).add(T.sin(sy.mul(1.6)).mul(2))).mul(T.sin(sy.mul(2.3).sub(sx.mul(0.7)))).mul(0.45).mul(detail).add(0.9);
        const facing = mix(0.7, 1.5, saturate(dot(Nw, L.sun).negate().mul(1.5).add(0.4)));
        const land = mix(wallC, vec3(0.1, 0.15, 0.07).mul(leaf), tree).mul(facing);
        const rise = saturate(sy.sub(6).div(22)).toVar();
        const cl = T.sin(sx.mul(0.07).add(sy.mul(0.16))).add(T.sin(sx.mul(0.17).sub(sy.mul(0.29)).add(2)).mul(0.6)).add(T.sin(sx.mul(0.41).add(sy.mul(0.5))).mul(0.25));
        const air = mix(mix(vec3(0.85, 1.0, 1.25), vec3(0.32, 0.55, 1.05), rise).mul(mix(0.62, 0.72, rise)), vec3(1.425, 1.425, 1.4725), smoothstep(0.95, 1.25, cl).mul(0.7));
        const seen = mix(air, land, max(block, tree));
        const caught = calm(step(0.8, fract(r2.z.mul(7.31).add(r4.z.mul(0.618)))), 0.2);
        const glint = mix(0.86, mix(0.78, 1.18, caught), detail);
        const x = seen.mul(day).mul(fres).mul(K('mirror')).mul(glint).toVar();
        refl.assign(x.div(T.luminance(x).mul(1.8).add(1)).mul(own));
      });

      let passed: N = inside.mul(mix(fres.oneMinus(), 1, dusk.mul(0.6)));
      const hue = o.tint ? vec3(...o.tint) : null;
      if (hue) {
        const [r, g, b] = o.tint!, l = 0.2126 * r + 0.7152 * g + 0.0722 * b, half = vec3(...o.tint!.map((v) => 0.5 + (0.5 * v) / l));
        const lamps = mix(passed, vec3(T.luminance(passed)), 0.7).mul(half);
        passed = mix(passed.mul(hue), lamps, dusk); refl.mulAssign(hue);
      }
      const frameC = vec3(0.045, 0.044, 0.043);
      const trim = frameC.mul(day).mul(sunIn.mul(1.5).add(0.8)).add(bulb.mul(power).mul(0.03));
      outE.assign(mix(passed.add(refl), trim, bar));
      const lobe = (hue ?? vec3(0.92, 1, 1.08)).mul(K('lobe')).mul(calm(mix(0.85, 1.15, r1.x), 1)).mul(mix(1, 0.6, dusk));
      outC.assign(mix(lobe, vec3(0.02), bar));
      outR.assign(mix(0.06, 0.1, r3.x));
    });
    return outC;
  });
  return { color: body(), rough: outR, glow: outE };
}
