import * as THREE from 'three/webgpu';
import { keepTrying } from '../../core/texture-retry.ts';
import * as TSL from 'three/tsl';
import { roomVarying, shopRoom } from './exterior/shopproc.ts';
import { MIRROR, SHINE, TURN } from './glass-turn.ts';
import type { EnvUniforms } from '../render/api.ts';
import { spare } from '../../core/hillclimb/mem/spare.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, fract, floor, step, smoothstep, dot, normalize, length, texture, luminance, sin, exp } = T;

const GLOW_STRENGTH = 0.45;
const STREET_W = 128, STREET_H = 32;

function streetMap(w: number) {
  const h = w / 4, d = new Uint8Array(w * h * 4);
  const t = new THREE.DataTexture(d, w, h);
  t.name = 'signage.street'; t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true;
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return t;
  (async () => {
    const read = async () => {
      const res = await fetch(new URL('../materials/glazing-street.webp', import.meta.url).href);
      if (!res.ok) throw new Error(`signage street reflection: ${res.status}`);
      return createImageBitmap(await res.blob());
    };
    const bmp = await read().catch((e) => { console.warn(e); return new Promise<ImageBitmap>((ok) => keepTrying(read, ok)); });
    const g = new OffscreenCanvas(w, h * 2).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h * 2); bmp.close();
    const s = g.getImageData(0, 0, w, h * 2).data, half = w * h * 4;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4;
      d[o] = s[i]; d[o + 1] = s[i + 1]; d[o + 2] = s[i + 2]; d[o + 3] = s[i + half];
    }
    t.needsUpdate = true; spare(t);
  })().catch((e) => console.warn(e));
  return t;
}

const rnd = (n: N): N => T.hash(n);

function dayIn(p: N, slope: N): N {
  const deep = max(p.y, 0).div(max(slope.y.negate(), 0.02)).toVar();
  const floorLit = exp(deep.mul(-0.9)).mul(0.03).mul(smoothstep(5, 3, deep));
  return mix(0.024, 0.036, smoothstep(0, 2, p.y.add(slope.y.mul(1.5)))).add(floorLit);
}

export function shopGlass(night: N, look: (slot: N) => N, env?: EnvUniforms, small = false) {
  const W = small ? 768 : 1024, street = streetMap(W);
  const amb: N = env?.ambientColor ?? vec3(0.34, 0.36, 0.4), key: N = env?.lightColor ?? vec3(3.6, 3.4, 3.1), sun: N = env?.sunDirection ?? vec3(0.48, 0.78, 0.4);
  const rm: N = T.attribute('room', 'vec4'), cell: N = T.attribute('cell', 'vec4'), g: N = T.attribute('glow', 'vec3'), tint: N = T.attribute('color', 'vec3');
  const st = look(g.z);
  const slot: N = floor(g.z.add(0.5)).add(floor(rm.z.mul(37).add(0.5)).mul(7));
  const roomCode = roomVarying(g.y, g.x, slot);
  const shop: N = T.varying(vec3(rnd(slot.add(11)), rnd(slot.add(523)), rnd(slot.add(977))));
  const first: N = T.varying(slot.mul(5).add(floor(cell.x.add(8).mul(3))).add(floor(cell.y.add(8).mul(3)).mul(131)));

  const outR = float(0.08).toVar('shopR'), outM = float(1).toVar('shopM'), outA = float(1).toVar('shopA'), outE = vec3(0).toVar('shopE'), outN = vec3(0, 0, 1).toVar('shopN');
  const body = T.Fn(() => {
    const P = T.positionWorld.toVar(), Ng = normalize(T.normalWorldGeometry).toVar(), Tg = vec3(Ng.z, 0, Ng.x.negate()).toVar();
    const toP = P.sub(T.cameraPosition).toVar(), dist = max(length(toP), 0.5).toVar(), V = toP.div(dist).toVar();
    const p = T.uv().toVar(), px = max(T.fwidth(p.x), T.fwidth(p.y)).mul(1.6).max(1e-4).toVar();
    const door = step(rm.y, 0.5).toVar(), on = mix(0.25, 1, st.x).mul(st.y).toVar();
    const size = max(cell.zw.sub(cell.xy), vec2(0.05)).toVar(), q = p.sub(cell.xy).div(size).clamp(0, 1).toVar();
    const cosi = max(dot(V, Ng).negate(), 0.25).toVar(), slope = vec2(dot(V, Tg), V.y).div(cosi).toVar();

    const bars = max(floor(rm.y.add(0.5)), 1).toVar();
    const n = T.select(bars.greaterThan(1.5), bars, max(floor(size.x.div(1.4).add(0.5)), 1)).toVar();
    const across = q.x.mul(n).toVar(), id = min(floor(across), n.sub(1)).toVar(), bx = across.sub(id).toVar(), bw = size.x.div(n).toVar();
    const seed = floor(first.add(0.5)).add(id.mul(17)).toVar();
    const own = vec3(rnd(seed.add(71)), rnd(seed.add(389)), rnd(seed.add(811))).toVar();

    const keep = smoothstep(0.25, 0.06, px).toVar();
    const tilt = own.xy.sub(0.5).mul(0.03).add(vec2(bx, q.y).sub(0.5).mul(own.z.sub(0.5)).mul(0.03)).mul(keep).toVar();
    const pn = normalize(Ng.add(Tg.mul(tilt.x)).add(vec3(0, tilt.y, 0))).toVar();
    const ndv = max(dot(V, pn).negate(), 0).toVar(), R = T.reflect(V, pn).toVar();
    const f0 = own.y.mul(0.025).add(0.07).mul(rm.w).toVar();
    const turned = smoothstep(TURN[0], TURN[1], ndv.oneMinus()).toVar();
    const fres = mix(f0.mul(mix(mix(SHINE[0], SHINE[1], turned), 1, night)), 1, ndv.oneMinus().pow(4).mul(1.3).min(1)).toVar(), fr5 = ndv.oneMinus().pow(5).toVar();

    const along = float(30).div(max(dot(R, Ng), 0.35)).toVar();
    const sy = p.y.mul(1.6).max(0.3).add(2.5).add(R.y.mul(along).mul(0.8)).toVar();
    const sx = dot(P, Tg).add(dot(R, Tg).mul(along)).add(dot(Ng, vec3(37, 0, 91))).toVar();
    const lod = T.log2(max(px.mul(along.div(dist).add(1)).mul(W / 4 / STREET_H), 1)).add(1.8 + Math.log2(W / 768)).add(turned.oneMinus().mul(night.oneMinus()).mul(1.2));
    const refl = texture(street, vec2(sx.div(STREET_W), sy.add(1.5).div(STREET_H * 1.3).clamp(0.01, 0.99))).level(lod).toVar();
    const ground = smoothstep(1.5, -2.5, sy).toVar(), block = max(refl.a, ground).toVar();
    const sky = mix(vec3(luminance(amb)), amb, 0.55).toVar();
    const opp = sky.mul(1.6).add(vec3(key).mul(max(dot(sun, Ng).negate(), 0).mul(0.3).add(0.1))).mul(night.oneMinus());
    const rl = luminance(refl.rgb).toVar(), seen = refl.rgb.div(rl.add(0.62)).toVar();
    const calm = mix(vec3(0.2), mix(vec3(luminance(seen)), seen, 0.25), mix(0.3, 0.55, turned)).mul(refl.a);
    const far = sky.mul(1.6).add(max(opp.sub(sky.mul(1.6)), vec3(0)).min(sky.mul(mix(1, 2.2, turned)))).mul(night.oneMinus());
    const day = mix(calm, vec3(0.13, 0.13, 0.13).mul(smoothstep(-8, 0, sy).mul(0.4).add(0.7)), ground).mul(far).mul(mix(MIRROR[0], MIRROR[1], turned));
    const glint = smoothstep(0.6, 1, sin(sx.mul(0.7)).mul(sin(sx.mul(0.29).add(1.3)))).mul(exp(sy.sub(3.5).abs().mul(0.6).negate()));
    const dusk = vec3(0.09, 0.115, 0.16).mul(block.oneMinus().add(rl.mul(refl.a).mul(1.3))).add(vec3(1, 0.75, 0.5).mul(glint.mul(0.18).add(ground.mul(0.02)))).mul(night);
    const mirror = day.add(dusk).mul(fres);

    const from = vec2(bx.sub(mix(0.35, 0.65, own.x)).mul(bw).add(slope.x.mul(0.12)), q.y.oneMinus().mul(size.y).add(0.08).sub(slope.y.mul(0.1))).toVar();
    const spread = vec2(from.x.div(max(bw, 0.8).mul(0.65)), max(from.y, 0).div(mix(0.42, 0.6, shop.x))).toVar();
    const fall = exp(dot(spread, spread).negate()).toVar();
    const bay = mix(0.08, mix(0.6, 1.15, fract(own.z.mul(7.1))), step(0.22, own.z));
    const light = fall.mul(bay).add(0.025).toVar();
    const hue = tint.div(max(luminance(tint), 0.1));
    const lamp = mix(vec3(1, 0.45, 0.16), vec3(1, 0.66, 0.38), shop.z.mul(0.8).add(own.x.mul(0.2))).mul(mix(vec3(1), hue, 0.5)).toVar();
    const level = g.x.sqrt().mul(GLOW_STRENGTH).mul(on).mul(mix(0.7, 1.2, shop.y));
    const facing = max(dot(V, Ng).negate(), 0.12).toVar();
    const plain = mix(lamp.mul(vec3(1, 0.85, 0.7)), lamp, fall).mul(light.mul(level)).mul(night)
      .add(sky.mul(vec3(0.85, 0.95, 1.05)).mul(dayIn(p, slope)).mul(night.oneMinus()));
    const room = shopRoom({
      p, width: rm.x, slope: vec2(dot(V, Tg), V.y).div(facing), ahead: dist.mul(facing),
      foot: min(length(T.dFdx(P)), length(T.dFdy(P))).clamp(1e-4, 1).toVar(), code: roomCode, night, plain,
      sky: sky.mul(3.4).min(1.2), on: mix(0.2, 1, smoothstep(0.4, 1, st.x)).mul(st.y), tint: hue,
    }, small);
    const inside = room.mul(fres.oneMinus());

    const lx = q.x.mul(bars).toVar(), fx = lx.sub(min(floor(lx), bars.sub(1))).toVar();
    const gap = min(min(fx, fx.oneMinus()).mul(size.x.div(bars)), min(q.y, q.y.oneMinus()).mul(size.y)).mul(1.6);
    const clear = smoothstep(0.025, px.add(0.03), gap).toVar();

    const panel = vec3(0.5, 0.49, 0.46).mul(smoothstep(0.82, 0.95, fract(p.y.mul(8))).mul(0.3).oneMinus()).toVar();
    outR.assign(mix(mix(0.6, own.x.mul(0.03).add(0.07).add(keep.oneMinus().mul(0.06)), clear), 0.6, door));
    outM.assign(clear.mul(door.oneMinus()));
    outA.assign(mix(mix(mix(1, 0.22, block), 0.55, night), 1, door));
    outE.assign(mix(inside.add(mirror).mul(clear), panel.mul(g.x.mul(on).mul(night)), door));
    outN.assign(mix(pn, Ng, door));
    const base = vec3(0.92, 1, 1.06).mul(fres.sub(fr5).div(fr5.oneMinus().max(0.05)).clamp(0, 1)).mul(night.mul(0.6).oneMinus());
    return lend(vec4(mix(mix(vec3(0.012), base, clear), panel, door), 1), mirror, fres);
  });
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.08 });
  m.colorNode = body(); m.roughnessNode = outR; m.metalnessNode = outM; m.aoNode = outA; m.emissiveNode = outE;
  m.normalNode = T.transformNormalToView(outN);
  m.userData.weather = false;
  return m;
}

export const glassReflection: { mirror: N; share: N } = { mirror: T.property('vec3', 'shopMirror'), share: T.property('float', 'shopShare') };
const lend = (color: N, mirror: N, share: N): N => T.Fn((b: N) => {
  if (b.material?.userData.borrowsGlass) { glassReflection.mirror.assign(mirror); glassReflection.share.assign(share); }
  return color;
})();
