import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../core/types.ts';
import { onlyOnGpu } from '../hillclimb/mem-veh-detail.ts';
import { HEIGHT, HOLES, LAMP, MATTE, METAL, PERF, WOOD } from './kit.ts';

type N = any;
const T: N = TSL;
const { Fn, If, float, vec2, vec3, mix, max, min, abs, fract, floor, step, smoothstep, saturate, normalize, length, dot, cross } = T;

const PACK = 'transitlook_detail';
const LAYERS = ['grain', 'detail', 'wear'] as const;

function noise(n: number, cells: number, seed: number, sx = 1) {
  const cx = cells * sx, g = Float32Array.from({ length: cx * cells }, (_, i) => { const s = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s); });
  const out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * cx, fy = (y / n) * cells, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const at = (p: number, q: number) => g[((q % cells) * cx) + (p % cx)];
    out[y * n + x] = (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  }
  return out;
}
function standIn(data: Uint8Array, n: number) {
  const m = Math.min(n, 256), fbm = (s: number, sx = 1) => { const a = noise(m, 4, s, sx), b = noise(m, 16, s + 1, sx), c = noise(m, 64, s + 2, Math.min(sx, 2)); return a.map((v, i) => v * 0.5 + b[i] * 0.3 + c[i] * 0.2); };
  const A = fbm(1), B = noise(m, 64, 9), C = fbm(4), D = fbm(6), E = noise(m, 4, 12, 12).map((v, i) => v * 0.6 + A[i] * 0.4), F = noise(m, 48, 20);
  const G = noise(m, 8, 30), layer = n * n * 4, k = m / n;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = Math.floor(x * k), j = Math.floor(y * k), p = j * m + i, o = (y * n + x) * 4, q = (v: number) => Math.max(0, Math.min(255, v * 255));
    const h = (a: number, b: number) => C[((b + m) % m) * m + ((a + m) % m)] * 0.5 + B[((b + m) % m) * m + ((a + m) % m)] * 0.5;
    data[o] = q(0.5 + (h(i - 1, j) - h(i + 1, j)) * 0.6); data[o + 1] = q(0.5 + (h(i, j - 1) - h(i, j + 1)) * 0.6); data[o + 2] = q(0.5 + (h(i, j) - 0.5) * 0.9); data[o + 3] = 255;
    data[layer + o] = q(0.5 + (G[i * m + j] - 0.5) * 0.5 + (B[j * m + (i >> 3)] - 0.5) * 0.4); data[layer + o + 1] = q(0.5 + (D[p] - 0.5) * 0.9); data[layer + o + 2] = q(0.5 + (B[p] - 0.5) * 0.6); data[layer + o + 3] = 255;
    data[2 * layer + o] = q((A[p] - 0.25) * 2); data[2 * layer + o + 1] = q((E[p] - 0.3) * 2.2); data[2 * layer + o + 2] = q((F[p] - 0.72) * 4); data[2 * layer + o + 3] = 255;
  }
}

function detailMaps(ctx: Ctx) {
  const maps = ctx.assets?.get?.(PACK)?.maps, have = !!maps && LAYERS.every((l) => maps[l]);
  const q = ctx.config.quality, n = !have || q === 'low' ? 256 : q === 'medium' ? 512 : 1024, data = new Uint8Array(n * n * 4 * 3);
  const t = new THREE.DataArrayTexture(data, n, n, 3);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = q === 'low' ? 2 : 8;
  if (!have) standIn(data, n);
  else [128, 128, 128].forEach((v, c) => { for (let i = c; i < n * n * 8; i += 4) data[i] = v; });
  t.needsUpdate = true;
  const done = onlyOnGpu(ctx.renderer, t);
  const ready = !have ? Promise.resolve().then(done) : Promise.all(LAYERS.map(async (l, i) => {
    const r = await ctx.assets.fetch(maps![l]);
    if (!r.ok) throw new Error(l);
    const bmp = await createImageBitmap(await r.blob(), { resizeWidth: n, resizeHeight: n, resizeQuality: 'high', colorSpaceConversion: 'none' });
    const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0, n, n); bmp.close();
    data.set(g.getImageData(0, 0, n, n).data, i * n * n * 4);
  })).then(() => {}, () => standIn(data, n)).then(() => { t.needsUpdate = true; done(); });
  return { tex: t, ready };
}

const hash = (p: N): N => fract(T.sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

function frame(P: N, Ng: N, dx: N, dy: N) {
  const ex = T.dFdx(P), ey = T.dFdy(P), a = cross(ey, Ng), b = cross(Ng, ex);
  const t = a.mul(dx.x).add(b.mul(dy.x)), s = a.mul(dx.y).add(b.mul(dy.y));
  const k = T.inverseSqrt(max(max(dot(t, t), dot(s, s)), 1e-20));
  return { t: t.mul(k).toVar(), b: s.mul(k).toVar() };
}

function outputs() {
  return { col: vec3(0).toVar('tCol'), rough: float(0.5).toVar('tRough'), metal: float(0).toVar('tMetal'), nrm: vec3(0, 0, 1).toVar('tNrm'), ao: float(1).toVar('tAo'), emis: vec3(0).toVar('tEmis') };
}
function wire(m: THREE.MeshStandardNodeMaterial, shade: N, o: ReturnType<typeof outputs>, bump = true) {
  m.colorNode = shade(); m.roughnessNode = o.rough; m.metalnessNode = o.metal; m.aoNode = o.ao; m.emissiveNode = o.emis;
  if (bump) m.normalNode = T.transformNormalToView(o.nrm);
  return m;
}

export interface Look { solid: THREE.Material; pad: THREE.Material; glass: THREE.Material; night: { value: number }; ready: Promise<void>; sign(map: THREE.Texture): THREE.Material }

export function makeLook(ctx: Ctx): Look {
  const low = ctx.config.quality === 'low', { tex, ready } = detailMaps(ctx);
  const night: N = T.uniform(0), dusk = smoothstep(0.1, 0.6, night);
  const S = (i: number, uv: N): N => T.texture(tex, uv).depth(T.int(i));

  const solid = new THREE.MeshStandardNodeMaterial({ name: 'steel' });
  {
    const o = outputs(), tint = T.attribute('tint', 'vec4'), pbr = T.attribute('pbr', 'vec4'), pl = T.attribute('site4', 'vec4');
    const kind = T.varying(floor(pbr.z.mul(255 / 16).add(0.5))).setInterpolation('flat');
    const shade = Fn(() => {
      const uv = T.uv().toVar(), P = T.positionWorld.toVar(), Ng = normalize(T.normalWorldGeometry).toVar(), K = floor(kind.add(0.5)).toVar();
      const dx = T.dFdx(uv).toVar(), dy = T.dFdy(uv).toVar(), px = max(length(dx), length(dy)).max(1e-5).toVar();
      const h = pl.x.mul(HEIGHT).sub(0.5).toVar(), age = pl.y.mul(2).mul(pl.w.mul(0.8).add(0.6)).toVar();
      const side = vec2(P.x.mul(0.8).add(P.z.mul(0.6)).add(Ng.y.abs().mul(P.z.mul(0.9))), P.y.add(Ng.y.abs().mul(P.x)));
      const W = S(2, side.mul(0.55)).rgb.toVar(), M = S(2, side.mul(0.17).add(pl.w.mul(3.1))).rgb.toVar(), D = S(1, uv.mul(1.3)).rgb.sub(0.5).toVar();
      o.col.assign(tint.rgb.mul(tint.rgb)); o.rough.assign(pbr.x.add(D.y.mul(0.22)).add(M.x.sub(0.5).mul(0.1))); o.metal.assign(pbr.y); o.ao.assign(tint.a); o.emis.assign(vec3(0)); o.nrm.assign(Ng);
      const tilt = vec2(0).toVar(), fr = low ? null : frame(P, Ng, dx, dy);
      o.col.assign(o.col.mul(D.y.mul(0.25).add(D.z.mul(0.06)).add(1)));
      tilt.assign(D.zy.mul(0.04));
      If(K.equal(METAL).or(K.equal(HOLES)), () => {
        o.col.assign(o.col.mul(D.y.mul(0.35).add(1)));
        o.rough.addAssign(D.x.mul(0.15));
      });
      If(K.equal(WOOD), () => {
        const g = S(1, uv.mul(vec2(0.7, 2.2))).grad(dx.mul(vec2(0.7, 2.2)), dy.mul(vec2(0.7, 2.2))).r.sub(0.5).toVar();
        o.col.assign(tint.rgb.mul(tint.rgb).mul(g.mul(1.6).add(1)));
        o.col.assign(mix(o.col, vec3(0.2, 0.19, 0.18), Ng.y.max(0).mul(M.x).mul(0.35)));
        o.rough.assign(pbr.x.add(g.mul(0.5))); tilt.assign(vec2(0, g.mul(0.5)));
      });
      If(K.lessThan(LAMP - 0.5), () => {
        const splash = smoothstep(0.3, 0.0, h.add(W.x.mul(0.2)).sub(M.x.mul(0.15))).mul(age);
        const dust = smoothstep(0.5, 0.95, Ng.y).mul(M.x.mul(0.7).add(W.x.mul(0.3))).mul(0.14).mul(age);
        const run = W.y.mul(Ng.y.abs().oneMinus()).mul(M.x).mul(0.22).mul(age);
        const g = saturate(splash.mul(0.2).add(dust).add(run)).toVar();
        const chip = smoothstep(0.8, 1.0, W.z.add(M.x.mul(0.3))).mul(smoothstep(1.3, 0.6, h)).mul(smoothstep(0.004, 0.0015, px)).mul(pbr.w).mul(step(K, METAL - 0.5)).mul(0.7).toVar();
        o.col.assign(mix(o.col, vec3(0.3, 0.31, 0.32), chip));
        o.metal.assign(mix(o.metal, 0.9, chip)); o.rough.assign(mix(o.rough, 0.35, chip));
        const earth = mix(vec3(0.07, 0.066, 0.06), vec3(0.12, 0.112, 0.1), W.x);
        o.col.assign(mix(o.col, earth, g)); o.rough.assign(mix(o.rough, 0.85, g)); o.metal.assign(o.metal.mul(g.oneMinus()));
      });
      const holes = (pitch: number, r: number, round: boolean) => {
        const c = uv.div(pitch), row = floor(c.y), cc = round ? vec2(c.x.add(row.mod(2).mul(0.5)), c.y) : c;
        const f = fract(cc).sub(0.5).mul(pitch).toVar(), aa = px.toVar(), fade = smoothstep(pitch * 0.12, pitch * 0.4, px).toVar();
        const hole = mix(smoothstep(aa.add(r), max(aa.negate().add(r), 0), length(f)), (3.14 * r * r) / (pitch * pitch), fade).toVar();
        o.col.assign(o.col.mul(mix(1, 0.12, hole))); o.ao.assign(o.ao.mul(mix(1, 0.3, hole))); o.rough.assign(mix(o.rough, 0.9, hole)); o.metal.assign(o.metal.mul(hole.oneMinus()));
        tilt.assign(tilt.add(f.div(r).mul(smoothstep(r * 1.6, r, length(f))).mul(fade.oneMinus()).mul(-0.7)));
      };
      If(K.equal(PERF), () => holes(0.014, 0.0042, true));
      If(K.equal(HOLES), () => {
        const f = vec2(fract(uv.x.div(0.03).add(0.5)).sub(0.5).mul(0.03), uv.y).toVar(), vis = smoothstep(0.004, 0.012, px).oneMinus();
        const hole = smoothstep(px.add(0.0055), max(px.negate().add(0.0055), 0), length(f)).mul(vis).toVar();
        o.col.assign(o.col.mul(mix(1, 0.08, hole))); o.ao.assign(o.ao.mul(mix(1, 0.2, hole))); o.metal.assign(o.metal.mul(hole.oneMinus())); o.rough.assign(mix(o.rough, 1, hole));
        tilt.assign(f.div(0.0055).mul(smoothstep(0.009, 0.0055, length(f))).mul(vis).mul(-0.8));
      });
      If(K.equal(MATTE), () => { o.rough.assign(pbr.x); });
      If(K.greaterThan(LAMP - 0.5), () => { o.col.assign(vec3(0.75)); o.rough.assign(0.3); o.metal.assign(0); o.ao.assign(1); o.emis.assign(vec3(1.0, 0.9, 0.76).mul(dusk.mul(5).add(0.15))); });
      if (fr) o.nrm.assign(normalize(Ng.add(fr.t.mul(tilt.x)).add(fr.b.mul(tilt.y))));
      o.rough.assign(o.rough.clamp(0.08, 1));
      return o.col.clamp(0, 1);
    });
    wire(solid, shade, o, !low);
  }

  const pad = new THREE.MeshStandardNodeMaterial({ name: 'transit-pad' });
  {
    const o = outputs(), sl = T.attribute('slab', 'vec4');
    const shade = Fn(() => {
      const uv = T.uv().toVar(), P = T.positionWorld.toVar(), Ng = normalize(T.normalWorldGeometry).toVar();
      const dx = T.dFdx(uv).toVar(), dy = T.dFdy(uv).toVar(), px = max(length(dx), length(dy)).max(1e-5).toVar();
      const A = S(0, uv.div(1.6)).rgb.toVar(), B = S(1, vec2(uv.y, uv.x).div(4.3)).rgb.toVar();
      const W = S(2, uv.mul(0.6)).rgb.toVar(), M = S(2, uv.mul(0.13).add(0.37)).rgb.toVar();
      const fr = low ? null : frame(P, Ng, dx, dy);
      const nm = low ? vec2(0).toVar() : A.xy.mul(2).sub(1).mul(0.35).toVar();
      o.col.assign(vec3(0.4)); o.rough.assign(0.8); o.nrm.assign(Ng); o.ao.assign(sl.z.mul(A.z.mul(0.3).add(0.85))); o.metal.assign(0);
      If(sl.w.greaterThan(0.75), () => {
        const c = sl.xy, pitch = 0.06;
        const f = fract(c.div(pitch)).sub(0.5).mul(pitch).toVar(), d = length(f).toVar(), fade = smoothstep(0.006, 0.02, px).toVar(), top = step(sl.w, 1.5);
        const dome = mix(smoothstep(0.016, 0.011, d), 0.25, fade).mul(top).toVar();
        const seam = abs(fract(c.x.div(0.6).add(0.5)).sub(0.5)).mul(0.6), gap = smoothstep(px.add(0.003), 0.002, seam).mul(saturate(float(0.006).div(px))).mul(top).mul(0.5);
        const base = vec3(0.24, 0.058, 0.042).mul(A.z.mul(0.6).add(0.7)).mul(M.x.mul(0.3).add(0.85));
        o.col.assign(mix(base.mul(mix(0.9, 1.15, dome)), vec3(0.12, 0.09, 0.07), W.x.mul(0.25).mul(dome.oneMinus())).mul(gap.oneMinus()));
        o.rough.assign(mix(0.7, 0.5, dome).add(B.y.sub(0.5).mul(0.3)));
        o.ao.assign(sl.z.mul(mix(0.8, 1, dome)));
        const rim = smoothstep(0.018, 0.0145, d).mul(smoothstep(0.009, 0.0125, d));
        nm.assign(nm.mul(0.4).add(f.div(max(d, 1e-4)).mul(rim).mul(0.9).mul(fade.oneMinus()).mul(top)));
      }).Else(() => {
        const id = floor(sl.xy), e = vec2(0.5).sub(abs(fract(sl.xy).sub(0.5))).mul(1.5), dist = min(e.x, e.y).toVar();
        const w = max(px, 0.002), line = smoothstep(w.add(0.006), 0.004, dist).mul(saturate(float(0.012).div(w))).toVar();
        const tone = hash(fract(id.div(61.0)).mul(61.0)).mul(0.12).add(0.94);
        const g = A.z.sub(0.5).mul(0.55).add(B.y.sub(0.5).mul(0.4)).add(W.y.sub(W.x).mul(0.06));
        const base = vec3(0.47, 0.45, 0.415).mul(g.add(1)).mul(tone).toVar();
        const stain = smoothstep(0.55, 0.95, M.x.add(W.x.mul(0.3))).mul(0.35).add(sl.z.oneMinus().mul(0.8)).add(smoothstep(0.06, 0, dist).mul(0.15)).toVar();
        o.col.assign(mix(base, base.mul(vec3(0.55, 0.52, 0.48)), saturate(stain)).mul(mix(1, 0.5, line)));
        o.col.assign(o.col.mul(mix(float(1), float(0.8), step(0.25, sl.w))));
        o.rough.assign(A.z.sub(0.5).mul(0.4).add(0.82));
      });
      if (fr) o.nrm.assign(normalize(Ng.add(fr.t.mul(nm.x)).add(fr.b.mul(nm.y))));
      o.rough.assign(o.rough.clamp(0.1, 1));
      return o.col.clamp(0, 1);
    });
    wire(pad, shade, o, !low);
    pad.emissiveNode = null;
  }

  const glass = new THREE.MeshStandardNodeMaterial({ name: 'glass', transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  {
    const info = T.attribute('pane', 'vec4'), m = T.uv().mul(info.xy), at = m.mul(0.9).add(vec2(info.z.mul(7.3), info.z.mul(3.9)));
    const graze = abs(dot(T.normalView, T.positionViewDirection)).clamp(0, 1).oneMinus().pow(4);
    const edge = min(min(m.x, info.x.sub(m.x)), min(m.y, info.y.sub(m.y)));
    const W = S(2, at).rgb, L = S(2, at.mul(0.37)).r;
    const dirt = saturate(smoothstep(0.45, 0.0, m.y).mul(W.x).add(W.y.mul(L).mul(0.3)).add(smoothstep(0.03, 0.0, edge).mul(0.3))).mul(info.z.mul(0.6).add(0.4));
    glass.colorNode = mix(vec3(0.62, 0.68, 0.7), vec3(0.36, 0.33, 0.29), dirt);
    glass.metalnessNode = mix(float(0.7), float(0.1), dirt);
    glass.roughnessNode = float(0.05).add(W.x.mul(L).mul(0.12)).add(dirt.mul(0.4));
    glass.opacityNode = mix(float(0.2), float(0.8), graze).add(dirt.mul(0.3)).min(0.9);
  }

  const sign = (map: THREE.Texture) => {
    const m = new THREE.MeshStandardNodeMaterial({ name: 'steel' }), f = T.attribute('face', 'vec4'), c = T.texture(map, T.uv()).rgb;
    const P = T.positionWorld, W = S(2, vec2(P.x.add(P.z), P.y).mul(0.9)).rgb;
    const dust = saturate(W.x.mul(0.08).add(f.y.oneMinus().pow(3).mul(W.y).mul(0.3))).mul(f.z);
    m.colorNode = mix(mix(vec3(T.luminance(c)), c, 0.92).mul(0.82), vec3(0.3, 0.27, 0.23), dust);
    m.roughnessNode = mix(float(0.34), float(0.12), f.x).add(W.y.mul(0.2)).add(W.z.mul(0.2));
    m.emissiveNode = c.mul(night.mul(mix(0.02, 0.5, f.x)));
    return m;
  };
  return { solid, pad, glass, night, ready, sign };
}

export function displayMaterial(map: THREE.CanvasTexture, night: N = float(0), ledFrom = 0, pitch = 4) {
  const img = map.image as HTMLCanvasElement, m = new THREE.MeshStandardNodeMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const uv = T.uv(), c = T.texture(map, uv).rgb, cell = uv.mul(vec2(img.width / pitch, img.height / pitch));
  const aa = length(T.fwidth(cell)), isLed = step(ledFrom, uv.y);
  const dotm = mix(smoothstep(0.52, 0.28, length(fract(cell).sub(0.5))).mul(1.7).add(0.04), float(1), smoothstep(0.25, 0.6, aa));
  const gain = mix(float(1.15), float(0.55), night);
  m.colorNode = vec3(0.01); m.roughnessNode = mix(float(0.1), float(0.22), isLed); m.metalnessNode = float(0);
  m.emissiveNode = c.mul(mix(float(1), dotm.mul(1.4), isLed)).mul(gain);
  return m;
}
