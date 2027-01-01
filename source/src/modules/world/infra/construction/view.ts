import * as THREE from 'three/webgpu';
import { keepTrying } from '../../../../core/texture-retry.ts';
import { fitSheet, sheetFor, type Sheet } from '../../blur/dressing-signs.ts';
import { blockSheet } from '../../hillclimb/ldrevisit-sheet.ts';
import { dropCanvasOnceSent } from '../../hillclimb/mem-pix-canvas.ts';
import { compressFinal } from '../../../../core/slim/compress-final.ts';
import { groundGrain } from '../../blur/dressing-ground.ts';
import { holdOnGpu, refill } from '../../sparse-layers.ts';
import * as TSL from 'three/tsl';
import type { Host, PartView } from '../view.ts';
import { COLS, NET, ROWS, RUT, SIGN } from './draw.ts';
import type { Fact } from './facts.ts';
import { WORKS } from './index.ts';
import { BOARD, CHAIN, DEBRIS } from './model.ts';
import { groundPixels, netPixels } from './textures.ts';

type N = any;
const T = TSL as N;

function data(px: Uint8Array, n: number, srgb: boolean, aniso: number) {
  const t = new THREE.DataTexture(px, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const upright = (b: N, k: number) => { const xy = b.rg.mul(2).sub(1); return T.normalMap(T.vec3(b.rg, T.sqrt(T.max(T.float(1).sub(T.dot(xy, xy)), 0)).mul(0.5).add(0.5)), T.vec2(k, k)); };

interface Slot { t: THREE.DataTexture; fill: (px: Uint8ClampedArray) => void }

function slot(n: number, srgb: boolean, aniso: number, src: Uint8Array, m: number): Slot {
  const t = holdOnGpu(data(m === n ? src : stretchTo(src, m, n), n, srgb, aniso));
  return { t, fill: (q) => { refill(t, q); if (srgb) compressFinal(t); } };
}

function stretchTo(src: Uint8Array, m: number, n: number) {
  const out = new Uint32Array(n * n), s = new Uint32Array(src.buffer, src.byteOffset, m * m);
  for (let y = 0; y < n; y++) { const r = Math.floor((y * m) / n) * m; for (let x = 0; x < n; x++) out[y * n + x] = s[r + Math.floor((x * m) / n)]; }
  return new Uint8Array(out.buffer);
}

async function pixels(h: Host, path: string | undefined, n: number): Promise<Uint8ClampedArray | null> {
  if (!path) return null;
  const r = await h.ctx.assets.fetch(path);
  if (!r.ok) { if (r.status === 404 || r.status === 410) return null; throw new Error(`${path}: ${r.status}`); }
  const bmp = await createImageBitmap(await r.blob(), { resizeWidth: n, resizeHeight: n, resizeQuality: 'medium', imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0); bmp.close();
  return g.getImageData(0, 0, n, n).data;
}

function loader(h: Host, id: string, n: number, slots: Record<string, Slot>) {
  const e = h.ctx.assets.get(id);
  if (!e?.maps) return () => {};
  const maps = [...(e.lods ?? [])].filter((l) => l.maps?.basecolor && (l.resolution ?? 0) >= n).sort((a, b) => a.resolution! - b.resolution!)[0]?.maps ?? e.maps;
  let done = false;
  return () => {
    if (done) return;
    done = true;
    for (const [k, s] of Object.entries(slots)) {
      if (!maps[k]) continue;
      const get = () => pixels(h, maps[k], n), again = () => keepTrying(get, s.fill);
      get().then((q) => { if (q) s.fill(q); }, again);
    }
  };
}

const scanSize = (h: Host, id: string, n: number) => (h.ctx.assets.get(id)?.maps ? (h.plan.quality === 'low' ? 512 : 1024) : n);

function net(h: Host, n0: number, aniso: number) {
  const id = 'infra_mat_constr_wear', n = scanSize(h, id, n0), px = netPixels(n0);
  const sa = slot(n, false, aniso, px.a, n0), sb = slot(n, false, aniso, px.b, n0);
  const c = T.attribute('wcol', 'vec4'), uv = T.uv(), mode = c.a.mul(255);
  const is = (m: number) => T.step(m - 32, mode).mul(T.step(mode, m + 32));
  const board = is(BOARD), debris = is(DEBRIS), chain = T.step(CHAIN - 32, mode), tint = c.rgb.mul(255 / 128);
  const w = T.texture(sa.t, uv.div(6)), w2 = T.texture(sa.t, uv.div(T.vec2(17, 9)).add(0.37)), fine = T.texture(sa.t, uv.div(1.3)), b = T.texture(sb.t, uv.div(0.8));
  const fold = T.sin(uv.x.mul(4.1).add(uv.y.mul(1.3)).add(w2.g.mul(5))).mul(0.5).add(T.sin(uv.x.mul(9.7).sub(uv.y.mul(2.2))).mul(0.25));
  const drip = T.texture(sa.t, T.vec2(uv.x.div(5), uv.y.div(3.2))).r;
  const hem = T.max(T.oneMinus(T.step(0.14, uv.y)), T.step(1.84, uv.y));
  const mud = T.oneMinus(T.smoothstep(0.05, 0.6, uv.y.add(w.g.sub(0.4).mul(0.8)).add(fine.g.sub(0.4).mul(0.3))));
  let scr = tint.mul(fold.mul(0.1).add(fine.b.sub(0.5).mul(0.4)).add(0.95)).mul(hem.mul(0.3).oneMinus());
  scr = T.mix(scr, T.vec3(0.1, 0.075, 0.052), mud.mul(0.7));
  const g = T.length(T.vec2(T.fract(uv.x.div(0.6)).sub(0.5).mul(0.6), T.min(T.abs(uv.y.sub(0.11)), T.abs(uv.y.sub(1.87)))));
  scr = T.mix(scr, T.vec3(0.4, 0.37, 0.28), T.oneMinus(T.smoothstep(0.012, 0.018, g)));
  const foot = T.oneMinus(T.smoothstep(0.1, 1.4, uv.y.add(w2.g.sub(0.4).mul(1.2)).add(w.g.sub(0.4).mul(0.7))));
  const grain = T.texture(sa.t, T.vec2(uv.x.mul(0.9), uv.y.mul(0.15))).g;
  let pan = tint.mul(grain.sub(0.4).mul(0.25).add(1));
  pan = T.mix(pan, T.vec3(0.17, 0.13, 0.09), T.clamp(foot.mul(0.9).add(foot.mul(drip).mul(0.6)).add(fine.g.mul(T.smoothstep(1.3, 0.2, uv.y)).mul(0.35)).add(T.smoothstep(0.55, 0.95, w2.g).mul(0.25)), 0, 1));
  pan = pan.mul(T.oneMinus(drip.mul(0.45)));
  const deb = tint.mul(fold.mul(0.15).add(w.g.mul(0.4)).add(0.8));
  const q = T.vec2(uv.x.add(uv.y), uv.x.sub(uv.y)).mul(14), f = T.abs(T.fract(q).sub(0.5)), far = T.smoothstep(0.08, 0.4, T.fwidth(q.x));
  const dither = T.interleavedGradientNoise(T.screenCoordinate.xy);
  const wireA = T.mix(T.step(0.44, T.max(f.x, f.y)), T.step(dither, T.float(0.22)), far);
  const q2 = uv.mul(9), f2 = T.abs(T.fract(q2).sub(0.5)), far2 = T.smoothstep(0.15, 0.6, T.fwidth(q2.x));
  const cover = T.float(0.6).add(w.g.sub(0.4).mul(0.3)).add(fold.mul(0.08));
  const debA = T.mix(T.step(0.22, T.max(f2.x, f2.y)), T.step(dither, cover), far2);
  const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 });
  m.name = NET;
  let col = T.mix(scr, pan, board);
  col = T.mix(col, deb, debris);
  col = T.mix(col, T.vec3(0.32, 0.33, 0.34), chain);
  m.colorNode = T.vec4(T.clamp(col, 0, 1), T.mix(T.mix(T.float(1), debA, debris), wireA, chain));
  m.roughnessNode = T.mix(T.mix(0.92, 0.72, board), 0.5, chain); m.metalnessNode = chain.mul(0.4);
  m.normalNode = upright(b, 0.4);
  return { m, load: loader(h, id, n, { basecolor: sa, normal: sb }) };
}

function rut(h: Host, n0: number, aniso: number, range: number) {
  const id = 'infra_mat_constr_ground', n = scanSize(h, id, n0), px = groundPixels(n0);
  const sa = slot(n, true, aniso, px.a, n0), sn = slot(n, false, aniso, px.n, n0), sd = slot(n, false, aniso, px.d, n0);
  const c = T.attribute('wcol', 'vec4'), uv = T.uv();
  const glow = T.step(245 / 255, c.b), pane = T.step(0.25, c.b).sub(glow), plain = T.step(0.25, c.b), cell = T.min(T.floor(c.g.mul(255 / 64)), 3), gy = T.floor(cell.add(0.25).div(2));
  const inner = 496 / 1024, at = T.vec2(cell.sub(gy.mul(2)), T.oneMinus(gy)).mul(0.5).add(8 / 1024).add(T.fract(uv).mul(inner));
  const dx = uv.dFdx().mul(inner), dy = uv.dFdy().mul(inner);
  const grain = groundGrain(h.ctx.services.materials, h.plan.quality, aniso);
  const { a, b, d } = grain.over({ a: T.texture(sa.t, at).grad(dx, dy), b: T.texture(sn.t, at).grad(dx, dy), d: T.texture(sd.t, at).grad(dx, dy) }, cell, uv, plain);
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  m.name = RUT; m.fog = false;
  const strength = c.r.mul(255 / 128);
  m.colorNode = T.mix(a.rgb.mul(strength), T.vec3(0.1, 0.13, 0.14), pane); m.roughnessNode = T.mix(T.mix(d.g, 1, glow), 0.08, pane); m.metalnessNode = pane.mul(0.6); m.normalNode = T.mix(upright(b, 1.2), T.normalViewGeometry, plain);
  const mv = T.modelViewMatrix.mul(T.vec4(T.positionLocal, 1)).xyz, len = T.length(mv);
  const patchy = T.step(0.5, cell).mul(T.step(cell, 2.5));
  const alpha = T.mix(d.r.mul(c.a), T.smoothstep(0.0, T.mix(0.45, 0.8, T.step(1.5, cell)), c.a.mul(1.4).sub(d.r).sub(0.1)).mul(T.min(c.a.mul(4), 1)), patchy);
  m.opacityNode = T.mix(alpha.mul(T.oneMinus(T.smoothstep(range * 0.6, range, len))).mul(T.mix(1, 0.6, T.step(1.5, cell).mul(patchy))), 0, glow).add(pane.mul(T.smoothstep(1, 0, T.abs(T.dot(T.normalViewGeometry, T.positionViewDirection))).mul(0.35)).add(pane.mul(0.4)));
  const r2 = T.max(T.oneMinus(T.length(uv)), 0);
  const spill = T.vec3(1.6, 1.1, 0.62).mul(r2.mul(r2).mul(strength).mul(h.night as N).mul(glow));
  m.outputNode = T.vec4(T.output.rgb.mul(T.output.a).add(spill), T.output.a);
  const pull = T.min(len.mul(0.004).add(0.03), len.mul(0.2)).mul(T.oneMinus(pane));
  m.vertexNode = T.cameraProjectionMatrix.mul(T.vec4(mv.mul(T.float(1).sub(pull.div(T.max(len, 0.01)))), 1));
  const scans = loader(h, id, n, { basecolor: sa, normal: sn, data: sd });
  return { m, load: () => { scans(); grain.load(); } };
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

function atlas(boards: Fact[], sheet: Sheet, aniso: number, r: THREE.WebGPURenderer) {
  const W = 512, H = 192, cv = document.createElement('canvas');
  cv.width = sheet.w; cv.height = sheet.h;
  const g = cv.getContext('2d')!;
  g.scale(sheet.scale, sheet.scale);
  const text = (s: string, x: number, y: number, size: number, max: number, col: string, weight = 800) => {
    g.fillStyle = col; g.font = `${weight} ${size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    const w = g.measureText(s).width, k = Math.min(1, max / w);
    g.save(); g.translate(x, y); g.scale(k, Math.max(k, 0.8)); g.fillText(s, 0, 0); g.restore();
  };
  boards.forEach((f, i) => {
    g.save(); g.translate((i % COLS) * W, Math.floor(i / COLS) * H);
    if (!i) {
      g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, W, H); g.fillStyle = '#c8201a'; g.fillRect(0, 0, W, 70);
      text('DANGER', 150, 58, 60, 300, '#fff'); text('CONSTRUCTION AREA', 40, 122, 46, 432, '#111'); text('HARD HATS REQUIRED · KEEP OUT', 40, 170, 34, 432, '#111', 700);
    } else {
      const base = f.campus ? '#13294b' : hex(f.screen ?? 0x22262b), acc = f.campus ? '#e84a27' : '#d8b25a';
      g.fillStyle = base; g.fillRect(0, 0, W, H);
      g.fillStyle = acc; g.fillRect(0, 0, 14, H); g.fillRect(0, H - 46, W, 46);
      if (f.campus) { g.fillStyle = '#e84a27'; for (const [x, y, w, h] of [[34, 30, 50, 16], [47, 30, 24, 90], [34, 104, 50, 16]]) g.fillRect(x, y, w, h); }
      else { g.fillStyle = acc; [[34, 80, 18, 40], [56, 50, 20, 70], [80, 66, 14, 54]].forEach(([x, y, w, h]) => g.fillRect(x, y, w, h)); }
      text(f.title ?? '', 112, 72, 46, 384, '#ffffff');
      text(f.line ?? '', 112, 112, 24, 384, '#dfe4ea', 600);
      text(f.crew ?? 'Construction in progress', 30, H - 15, 24, 460, f.campus ? '#ffffff' : '#16181a', 700);
    }
    g.restore();
  });
  const t = fitSheet(new THREE.CanvasTexture(cv), sheet);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; compressFinal(t); dropCanvasOnceSent(r, t);
  const m = new THREE.MeshStandardNodeMaterial({ map: t, roughness: 0.55 });
  m.name = SIGN;
  return m;
}

export const view: PartView = (h) => {
  const W = WORKS.get(h.plan);
  if (!W?.sites.length) return;
  const low = h.plan.quality === 'low', aniso = low ? 2 : 8, n = low ? 256 : 512;
  const A = net(h, n, aniso), B = rut(h, low ? 128 : 512, aniso, 140 * h.scale);
  h.material(NET, A.m, true);
  h.material(SIGN, atlas(W.boards, blockSheet(sheetFor(h.plan.quality, 512 * COLS, 192 * ROWS, 192 * Math.ceil(W.boards.length / COLS), low ? 0.5 : 1.5, 3), 512 * COLS, 192 * ROWS), aniso, h.ctx.renderer));
  h.material(RUT, B.m);
  h.onChunk((_, d) => { if (d.own[NET]) A.load(); if (d.own[RUT]) B.load(); });
};
