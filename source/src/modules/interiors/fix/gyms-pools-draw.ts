import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { BuildOpts, Built } from '../build.ts';
import type { Item } from '../furnish.ts';
import { LIGHT_RANGE, type Fixture } from '../lightmap.ts';
import type { Finish } from '../looks/stage.ts';
import { Mesher } from '../mesher.ts';
import { isPool } from './drawn-apart.ts';
import type { Surfaces } from '../surfaces.ts';
import { MIRROR, RAIL_GAP, RIPPLE, RISE, STEPS, TREAD, basinOf, drawDeck, ripples, surround, type Basin, type PoolStyle, type Surround } from './gyms-pools.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, max, min, abs, step, smoothstep, fract, floor, exp, normalize, length, select } = T;

interface Look { tile: number[]; mark: number[]; absorb: number[]; body: number[]; chop: number; speed: number; size: number }
const LOOKS: Record<PoolStyle, Look> = {
  swim: { tile: [0.62, 0.82, 0.9], mark: [0.03, 0.1, 0.26], absorb: [0.75, 0.16, 0.1], body: [0.02, 0.3, 0.42], chop: 0.13, speed: 1, size: 0.2 },
  race: { tile: [0.7, 0.84, 0.9], mark: [0.02, 0.05, 0.12], absorb: [0.6, 0.14, 0.09], body: [0.02, 0.28, 0.42], chop: 0.12, speed: 1, size: 0.25 },
  pond: { tile: [0.2, 0.24, 0.18], mark: [0.12, 0.13, 0.1], absorb: [0.9, 0.45, 0.6], body: [0.03, 0.1, 0.08], chop: 0.08, speed: 0.5, size: 0.3 },
  tub: { tile: [0.55, 0.75, 0.85], mark: [0.05, 0.15, 0.3], absorb: [0.8, 0.2, 0.14], body: [0.05, 0.36, 0.46], chop: 0.35, speed: 2.6, size: 0.12 },
};

let rippleTex: THREE.DataTexture | null = null;
function ripple() {
  if (rippleTex) return rippleTex;
  const t = (rippleTex = new THREE.DataTexture(ripples(), RIPPLE, RIPPLE, THREE.RGBAFormat));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const v2 = (x: number, y: number): N => T.uniform(new THREE.Vector2(x, y));
const v3 = (a: number[]): N => T.uniform(new THREE.Vector3(a[0], a[1], a[2]));
const v4 = (a: number, b: number, c: number, d: number): N => T.uniform(new THREE.Vector4(a, b, c, d));
const f1 = (a: number): N => T.uniform(a);
const safe = (d: N): N => select(d.greaterThanEqual(0), max(d, 1e-4), min(d, -1e-4));
const band = (x: N, w: N, e: N): N => { const W = typeof w === 'number' ? float(w) : w; return smoothstep(W.sub(e), W.add(e), abs(x)).oneMinus(); };

function water(B: Basin, S: Surround, map: THREE.Texture, surf: Surfaces, yaw: number, low: boolean) {
  const K = LOOKS[B.style], rip = T.texture(ripple()), room = T.texture(map);
  const half = v2(B.hl, B.ha), turn = v2(Math.cos(yaw), Math.sin(yaw));
  const dims = v4(B.drop, B.drop + B.depth, Math.max(1, B.lanes), B.lanes ? 1 : 0);
  const lo = v2(S.box.x0, S.box.z0), hi = v2(S.box.x1, S.box.z1), tall = f1(S.h);
  const tile = v3(K.tile), mark = v3(K.mark), absorb = v3(K.absorb), body = v3(K.body);
  const motion = v4(K.chop, K.speed, K.size, B.ladder ?? 1e3);
  const race = B.style === 'race', pond = B.style === 'pond', tub = B.style === 'tub';

  const sides = (o: N, d: N, a: N, b: N): N => {
    const dx = safe(d.x), dz = safe(d.z);
    return vec2(select(dx.greaterThan(0), b.x, a.x).sub(o.x).div(dx), select(dz.greaterThan(0), b.y, a.y).sub(o.z).div(dz));
  };

  const m = new THREE.MeshBasicNodeMaterial({ name: 'gyms-pool' });
  m.userData.weather = false;
  m.colorNode = T.Fn(() => {
    const P = T.positionWorld.toVar(), uv = T.uv().toVar();
    const px = max(length(T.fwidth(uv)), 1e-4).toVar();
    const lod = T.log2(max(px.mul(RIPPLE / 3), 1)).toVar();
    const toPlan = (q: N): N => vec2(q.x.mul(surf.xf.z).sub(q.y.mul(surf.xf.w)), q.x.mul(surf.xf.w).add(q.y.mul(surf.xf.z)));
    const here = toPlan(P.xz.sub(surf.xf.xy)).toVar();
    const L = surf.light.sample(here.sub(surf.ext.xy).mul(surf.ext.zw)).level(0).rgb.mul(LIGHT_RANGE * 0.62).toVar();

    const ray = P.sub(T.cameraPosition).toVar(), dist = length(ray).toVar(), rw = ray.div(dist).toVar(), rp = toPlan(rw.xz).toVar();
    const V = normalize(vec3(rp.x.mul(turn.x).sub(rp.y.mul(turn.y)), min(rw.y, -0.02), rp.x.mul(turn.y).add(rp.y.mul(turn.x)))).toVar();
    const O = vec3(uv.x, 0, uv.y).toVar(), neg = half.negate().toVar();
    const t = T.time.mul(motion.y).toVar();

    const s0 = sides(O, V, neg, half).toVar(), tSide = max(min(s0.x, s0.y), 0).toVar(), tWater = dims.x.div(V.y.negate()).toVar();
    const dry = step(tSide, tWater).toVar();
    const W = O.add(V.mul(min(tSide, tWater))).toVar();
    const grout = (q: N, e: N): N => {
      const g = q.div(motion.z), f = abs(fract(g).sub(0.5)), edge = max(f.x, f.y);
      const w = e.div(motion.z).toVar();
      return smoothstep(float(0.46).sub(w), float(0.48).add(w), edge).mul(smoothstep(0.1, 0.5, w).oneMinus());
    };
    const along0 = select(s0.x.lessThan(s0.y), W.z, W.x).toVar(), below0 = W.y.negate().toVar();
    const lip = smoothstep(0.05, 0.06, below0).oneMinus();
    const dryCol = mix(pond ? tile.mul(1.6) : mark.mul(1.5).add(0.04), vec3(0.62, 0.58, 0.5), lip).mul(grout(vec2(along0, below0), px).mul(0.3).oneMinus())
      .mul(select(s0.x.lessThan(s0.y), float(0.8), float(0.65))).mul(max(mix(0.6, 1, smoothstep(0.05, 0.12, below0)), lip));

    const q = W.xz.toVar(), sc = tub ? 1.6 : 3.4;
    const r1 = rip.sample(q.div(sc).add(vec2(t.mul(0.021), t.mul(0.013)))).level(lod).toVar();
    const q2 = vec2(q.x.mul(0.8).sub(q.y.mul(0.6)), q.x.mul(0.6).add(q.y.mul(0.8)));
    const r2 = rip.sample(q2.div(sc * 0.61).add(vec2(t.mul(-0.017), t.mul(0.026)))).level(lod.add(0.7)).toVar();
    const g1 = r1.xy.mul(2).sub(1), g2 = r2.xy.mul(2).sub(1);
    const calm = mix(1, 0.45, smoothstep(8, 40, dist));
    const slope = g1.add(vec2(g2.x.mul(0.8).add(g2.y.mul(0.6)), g2.y.mul(0.8).sub(g2.x.mul(0.6))).mul(0.7)).mul(motion.x).mul(calm).toVar();
    const N = normalize(vec3(slope.x, 1, slope.y)).toVar();

    const bent = T.refract(V, normalize(vec3(slope.x.mul(0.9), 1, slope.y.mul(0.9))), 1 / 1.33).toVar();
    const R = normalize(vec3(bent.x, min(bent.y, -0.15), bent.z)).toVar();
    const s1 = sides(W, R, neg, half).toVar();
    const tHit = min(min(s1.x, s1.y), dims.y.add(W.y).div(R.y.negate())).max(0).toVar();
    const face = select(tHit.lessThan(min(s1.x, s1.y)), float(0), select(s1.x.lessThan(s1.y), float(1), float(2))).toVar();
    const nose = float(0).toVar();
    if (B.steps) for (let k = 0; k < STEPS; k++) {
      const end = half.x.negate().add(TREAD * (k + 1)), y = dims.x.add(RISE * (k + 1)).negate();
      const tt = y.sub(W.y).div(R.y).toVar(), xt = W.x.add(R.x.mul(tt)).toVar();
      const tr = end.sub(W.x).div(min(R.x, -1e-4)).toVar();
      const onTop = xt.lessThanEqual(end), onRiser = R.x.lessThan(0).and(tr.greaterThanEqual(0));
      const ts = select(onTop, tt, select(onRiser, tr, float(1e4))).toVar();
      const hit = ts.lessThan(tHit);
      face.assign(select(hit, select(onTop, float(0), float(1)), face));
      nose.assign(select(hit, select(onTop, smoothstep(0.07, 0.05, end.sub(xt)), float(0)), nose));
      tHit.assign(min(tHit, ts));
    }
    const H = W.add(R.mul(tHit)).toVar(), deep = H.y.negate().sub(dims.x).toVar();
    const isFloor = step(face, 0.5).toVar(), isEnd = step(0.5, face).mul(step(face, 1.5)).toVar(), isSide = step(1.5, face).toVar();
    const fq = vec2(mix(H.x, H.z, isEnd), mix(deep, H.z, isFloor)).toVar();
    const e = px.mul(1.5).add(0.004).toVar();

    let ink: N = nose;
    if (!pond) {
      const width = half.y.mul(2).div(dims.z).toVar(), lz = fract(H.z.add(half.y).div(width)).sub(0.5).mul(width).toVar();
      const run = half.x.sub(min(float(2), half.x.mul(0.3))).toVar(), on = dims.w;
      const line = max(band(lz, 0.13, e).mul(band(H.x, run, e)), band(abs(H.x).sub(run), 0.13, e).mul(band(lz, 0.45, e)));
      const target = race ? max(band(lz, 0.13, e), band(deep.sub(0.45), 0.13, e).mul(band(lz, 0.3, e))).mul(isEnd) : float(0);
      const edge = band(deep.sub(0.06), 0.08, e).mul(isFloor.oneMinus());
      ink = max(max(ink, line.mul(isFloor).add(target).mul(on)), edge);
    }
    const wallGap = min(half.x.sub(abs(H.x)), half.y.sub(abs(H.z))).toVar();
    const corner = mix(mix(half.y.sub(abs(H.z)), half.x.sub(abs(H.x)), isSide), wallGap, isFloor);
    const occ = mix(0.62, 1, smoothstep(0, 0.5, corner)).mul(mix(mix(0.6, 1, smoothstep(0, 0.4, dims.y.sub(dims.x).sub(deep))), 1, isFloor));
    let shell: N = mix(tile, mark, ink).mul(grout(fq, e).mul(0.22).oneMinus()).mul(occ).mul(isFloor.mul(0.32).add(isEnd.mul(0.12)).add(0.68));
    if (pond) shell = shell.mul(rip.sample(fq.div(1.3)).level(lod).w.mul(0.9).add(0.5));

    const c1 = rip.sample(fq.div(2.6).add(vec2(t.mul(0.03), t.mul(0.018)))).level(lod.add(0.5)).z;
    const c2 = low ? c1 : rip.sample(vec2(fq.y, fq.x.negate()).div(3.3).add(vec2(t.mul(-0.022), t.mul(0.02)))).level(lod.add(0.3)).z;
    const caustic = (low ? c1.mul(0.5) : min(c1, c2).mul(1.3).add(c1.mul(c2).mul(0.8))).mul(pond ? 0.3 : 1).mul(mix(0.5, 1, isFloor));
    shell = shell.mul(caustic.mul(0.6).add(0.9));

    const rx = abs(H.x.sub(motion.w)).toVar();
    const rails = max(band(rx.sub(RAIL_GAP), 0.025, e), band(rx, RAIL_GAP, e).mul(band(fract(deep.div(0.3)).sub(0.5).mul(0.3), 0.02, e))).mul(isSide).mul(step(deep, 1.1));
    shell = mix(shell, vec3(0.5, 0.52, 0.55), rails.mul(0.8));

    const gapX = fract(H.x.div(4.5)).sub(0.5).mul(4.5), lampD = length(vec2(gapX, deep.sub(0.7)));
    const lamp = pond || tub ? float(0) : exp(lampD.mul(-1.6)).mul(isSide).mul(0.5).add(band(lampD, 0.12, e).mul(isSide).mul(1.5))
      .add(exp(length(vec2(gapX, half.y.sub(abs(H.z)))).mul(-0.9)).mul(isFloor).mul(0.25));

    const through = exp(absorb.mul(tHit.add(deep.mul(0.6))).negate()).toVar();
    let under: N = shell.mul(through).add(body.mul(through.oneMinus())).add(vec3(0.5, 0.85, 1).mul(lamp));

    const M0 = T.reflect(V, N).toVar(), M = normalize(vec3(M0.x, max(M0.y, 0.03), M0.z)).toVar();
    const s2 = sides(W, M, lo, hi).toVar(), up = tall.sub(W.y).div(M.y).toVar(), tm = max(min(min(s2.x, s2.y), up), 0).toVar();
    const Q = W.add(M.mul(tm)).toVar(), rel = Q.xz.sub(lo).div(hi.sub(lo)).clamp(0.004, 0.996).toVar();
    const onX = s2.x.lessThan(s2.y);
    const strip = select(onX, select(M.x.greaterThan(0), float(1), float(0)), select(M.z.greaterThan(0), float(3), float(2)));
    const wallUv = vec2(select(onX, rel.y, rel.x), strip.add(Q.y.div(tall).clamp(0.03, 0.97)).mul(0.125).add(0.5));
    const seen = room.sample(select(up.lessThanEqual(min(s2.x, s2.y)), vec2(rel.x, rel.y.mul(0.5)), wallUv)).level(0).toVar();
    const lit = seen.rgb.mul(2), glare = smoothstep(0.8, 1, seen.g).mul(2.5).add(1);
    const mirror = mix(lit.mul(glare).mul(L), T.vec3(surf.sky.x, surf.sky.y, surf.sky.z).mul(vec3(0.8, 0.9, 1)), seen.a);

    const cosi = T.saturate(T.dot(V, N).negate()).toVar();
    const fres = mix(pond ? 0.12 : 0.08, 0.95, cosi.oneMinus().pow(3.2)).toVar();
    if (tub) {
      const foam = smoothstep(0.55, 0.95, r1.z.add(r2.w).mul(0.75)).mul(smoothstep(0.2, 0.9, length(q)).mul(0.6).add(0.3));
      under = mix(under, vec3(0.85, 0.95, 1), foam.mul(0.6));
    }
    const meniscus = smoothstep(0.0, 0.035, min(half.x.sub(abs(W.x)), half.y.sub(abs(W.z)))).oneMinus();
    let wet: N = mix(under.mul(L), mirror, fres).add(L.mul(meniscus.mul(0.18)));
    if (race) {
      const width = half.y.mul(2).div(dims.z).toVar(), k = floor(W.z.add(half.y).div(width).add(0.5)).toVar();
      const off = W.z.add(half.y).sub(k.mul(width)).toVar();
      const rope = band(off, 0.06, px).mul(step(0.5, k)).mul(step(k, dims.z.sub(0.5)));
      const seg = step(0.5, fract(W.x.div(10)));
      const hue = mix(mix(vec3(0.03, 0.1, 0.4), vec3(0.9, 0.4, 0.04), seg), vec3(0.7, 0.05, 0.03), step(half.x.sub(5), abs(W.x)));
      const bead = mix(fract(W.x.mul(6)).sub(0.5).abs().mul(0.8).oneMinus(), 0.8, smoothstep(0.02, 0.08, px));
      wet = mix(wet, hue.mul(bead).mul(off.div(0.06).mul(0.3).add(1)).mul(L), rope);
    }
    return mix(wet, dryCol.mul(L), dry);
  })();
  return m;
}

export class Pools {
  private o: BuildOpts; private fin: Finish[]; private fixtures: Fixture[]; private low: boolean;
  private owned: { dispose(): void }[] = [];
  constructor(o: BuildOpts, fin: Finish[], fixtures: Fixture[], low: boolean) { this.o = o; this.fin = fin; this.fixtures = fixtures; this.low = low; }

  takes(it: Item) { return isPool(it) && !(it.model && !this.o.lib.broken.has(it.model)) && !!this.o.plan.rooms[it.room]; }

  draw(into: THREE.Object3D, tiles: Built['tiles']) {
    this.dispose();
    const { plan, surf } = this.o;
    for (const it of plan.items) {
      if (!this.takes(it)) continue;
      const B = basinOf(it), S = surround(it, plan.rooms[it.room], this.fin[it.room], this.fixtures);
      const map = new THREE.DataTexture(S.data, MIRROR, MIRROR, THREE.RGBAFormat);
      map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
      const mat = water(B, S, map, surf, it.yaw, this.low);
      this.owned.push(map, mat);

      const g = new THREE.Group(), M = new Mesher().place(it.x, it.y, it.z, it.yaw);
      drawDeck(M, it, !this.low);
      surf.meshes(M, g);
      const geo = new THREE.PlaneGeometry(B.hl * 2, B.ha * 2).rotateX(-Math.PI / 2);
      const pos = geo.attributes.position, uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i));
      geo.rotateY(it.yaw).translate(it.x, it.y + B.top, it.z);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'gyms-pool'; mesh.matrixAutoUpdate = false;
      g.add(mesh); into.add(g); g.updateMatrixWorld(true);
      const [x, z] = plan.frame.toWorld(it.x, it.z);
      tiles.push({ g, x, z, r: Math.hypot(it.w, it.d) / 2 });
    }
  }

  dispose() { for (const d of this.owned) d.dispose(); this.owned = []; }
}
