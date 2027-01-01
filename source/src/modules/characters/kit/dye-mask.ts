import * as THREE from 'three/webgpu';
import { compressFinal } from '../../../core/slim/compress-final.ts';
import { HEAD, JAW } from '../rig.ts';
import { at, flat, pixels, type Attr } from '../surface-read.ts';
import type { KitLevel, Shared } from './assemble.ts';
import { CHANNELS, type Channel } from './format.ts';
import { FACIAL_TOP, faceBases, maskWeights, measuredBases, tone, type KitFamily } from './look.ts';
import { fitMask, type Mask } from './mask.ts';
import { noteWorn } from './worn.ts';

export function stampHair(m: Mask, uv: ArrayLike<number>, index: ArrayLike<number>, hair: Uint8Array) {
  const { data, width: W, height: H } = m, hit = new Uint8Array(W * H);
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    if (hair[a] + hair[b] + hair[c] < 2) continue;
    const ax = uv[a * 2] * W, ay = uv[a * 2 + 1] * H, bx = uv[b * 2] * W, by = uv[b * 2 + 1] * H, cx = uv[c * 2] * W, cy = uv[c * 2 + 1] * H;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)) + 1);
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)) + 1);
    const slack = -0.75 / Math.max(1, Math.sqrt(Math.abs(det)));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, u = (px * (cy - ay) - py * (cx - ax)) / det, v = ((bx - ax) * py - (by - ay) * px) / det, w = 1 - u - v;
      if (u < slack || v < slack || w < slack) continue;
      hit[y * W + x] = 1;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const was = hit.slice();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, o = i * 4;
      if (was[i] || data[o] || data[o + 1] || data[o + 2] || data[o + 3]) continue;
      if ((x > 0 && was[i - 1]) || (x < W - 1 && was[i + 1]) || (y > 0 && was[i - W]) || (y < H - 1 && was[i + W])) hit[i] = 1;
    }
  }
  for (let i = 0; i < hit.length; i++) if (hit[i]) { const o = i * 4; data[o] = data[o + 1] = data[o + 2] = 255; data[o + 3] = 0; }
}

const linear = Float32Array.from({ length: 256 }, (_, i) => { const x = i / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });

const lumAt = (px: Uint8ClampedArray, o: number, c: THREE.Color) => 0.2126 * linear[px[o]] * c.r + 0.7152 * linear[px[o + 1]] * c.g + 0.0722 * linear[px[o + 2]] * c.b;

function hairLum(s: Shared, hair: Uint8Array | null): number | null {
  const { geometry: g, material: m } = s.piece, U = g.attributes.uv as Attr | undefined, px = U && pixels(m.map);
  if (!px || !U) return null;
  const idx = s.all, seen: number[] = [], c = m.color ?? new THREE.Color(1, 1, 1), step = 3 * Math.max(1, Math.floor(idx.length / 9000));
  const vc = m.vertexColors ? g.attributes.color as Attr | undefined : undefined;
  for (let t = 0; t + 2 < idx.length; t += step) {
    const a = idx[t], b = idx[t + 1], d = idx[t + 2];
    if (hair && !(hair[a] && hair[b] && hair[d])) continue;
    const u = (U.getX(a) + U.getX(b) + U.getX(d)) / 3, v = (U.getY(a) + U.getY(b) + U.getY(d)) / 3, o = at(u, m.map!.flipY ? 1 - v : v);
    if (!hair && px[o + 3] < 128) continue;
    let l = lumAt(px, o, c);
    if (vc) l *= 0.2126 * vc.getX(a) + 0.7152 * vc.getY(a) + 0.0722 * vc.getZ(a);
    seen.push(l);
  }
  if (seen.length < 8) return null;
  seen.sort((x, y) => x - y);
  return Math.max(seen[seen.length >> 1], 0.004);
}

function raster(W: number, H: number, uv: ArrayLike<number>, a: number, b: number, c: number, f: (i: number, j: number, wa: number, wb: number, wc: number) => void) {
  const ax = uv[a * 2] * W, ay = uv[a * 2 + 1] * H, bx = uv[b * 2] * W, by = uv[b * 2 + 1] * H, cx = uv[c * 2] * W, cy = uv[c * 2 + 1] * H;
  const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (Math.abs(det) < 1e-9) return;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const px = i + 0.5 - ax, py = j + 0.5 - ay, u = (px * (cy - ay) - py * (cx - ax)) / det, v = ((bx - ax) * py - (by - ay) * px) / det, w = 1 - u - v;
    if (u < -0.02 || v < -0.02 || w < -0.02) continue;
    f(i, j, w, u, v);
  }
}

interface Eyes { x: number; y: number; z: number; dx: number; dy: number }
function eyesOf(m: Mask, P: ArrayLike<number>, uv: ArrayLike<number>, index: ArrayLike<number>, from: number, to: number): Eyes | null {
  let nx = 0, ny = 0, nz = Infinity;
  for (let t = from; t < to; t++) { const i = index[t] * 3; if (P[i + 2] < nz) { nx = P[i]; ny = P[i + 1]; nz = P[i + 2]; } }
  if (!Number.isFinite(nz)) return null;
  const { data, width: W, height: H } = m;
  let sx = 0, sy = 0, n = 0;
  for (let t = from; t + 2 < to; t += 3) {
    const a = index[t], b = index[t + 1], c = index[t + 2];
    const y = (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3 - ny, z = (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3 - nz;
    if (y < 0 || y > 0.07 || z > 0.07) continue;
    raster(W, H, uv, a, b, c, (i, j, wa, wb, wc) => {
      if (data[(j * W + i) * 4 + 3] >= 128) return;
      const ex = Math.abs(P[a * 3] * wa + P[b * 3] * wb + P[c * 3] * wc - nx), ey = P[a * 3 + 1] * wa + P[b * 3 + 1] * wb + P[c * 3 + 1] * wc - ny;
      if (ex < 0.015 || ex > 0.05 || ey < 0.015 || ey > 0.05) return;
      sx += ex; sy += ey; n++;
    });
  }
  return { x: nx, y: ny, z: nz, dx: n >= 4 ? sx / n : 0.03, dy: n >= 4 ? sy / n : 0.032 };
}

function clearOfEyes(e: Eyes, x: number, y: number, z: number) {
  if (z - e.z > 0.08) return 1;
  const dx = (Math.abs(x - e.x) - e.dx) / 0.021, dy = (y - e.y - e.dy) / 0.0105, d = Math.hypot(dx, dy);
  return THREE.MathUtils.smoothstep(d, 0.85, 1.25);
}

const MARKED = 0.35;

export function stampFacialHair(m: Mask, B: ArrayLike<number>, uv: ArrayLike<number>, index: ArrayLike<number>,
  texel: (u: number, v: number) => number, skinL: number, P?: ArrayLike<number>, runs?: [number, number][]): number | null {
  const { data, width: W, height: H } = m, done = new Uint8Array(W * H), seen: number[] = [], cl = THREE.MathUtils.clamp;
  const at: number[] = [], rels: number[] = [], clear: number[] = [];
  for (const [from, len] of runs ?? [[0, index.length]]) {
    const eyes = P ? eyesOf(m, P, uv, index, from, from + len) : null;
    for (let t = from; t + 2 < from + len; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2], bone = B[a * 4];
      if (!runs && bone !== HEAD && bone !== JAW) continue;
      raster(W, H, uv, a, b, c, (i, j, wa, wb, wc) => {
        const q = j * W + i, o = q * 4, s = data[o + 3];
        if (done[q] || s < 128 || data[o] || data[o + 1] || data[o + 2]) return;
        done[q] = 1;
        at.push(q); rels.push(texel((i + 0.5) / W, (j + 0.5) / H) / skinL);
        if (eyes && P) {
          const g = (k: number) => P[a * 3 + k] * wa + P[b * 3 + k] * wb + P[c * 3 + k] * wc;
          clear.push(clearOfEyes(eyes, g(0), g(1), g(2)));
        } else clear.push(1);
      });
    }
  }
  let marks = 0;
  for (let n = 0; n < at.length; n++) if (data[at[n] * 4 + 3] < 235 && rels[n] < 0.7) marks++;
  const authored = marks >= 8;
  for (let n = 0; n < at.length; n++) {
    const o = at[n] * 4, s = data[o + 3], rel = rels[n];
    const k = clear[n] * (authored
      ? Math.min(cl((1 - s / 255) / (MARKED * 0.7), 0, 1), cl((0.85 - rel) / 0.5, 0, 1))
      : cl((0.5 - rel) / 0.3, 0, 1));
    if (authored && s < 255) data[o + 3] = 255;
    if (k <= 0.02) continue;
    data[o] = data[o + 1] = data[o + 2] = Math.max(1, Math.round(255 * FACIAL_TOP * k)); data[o + 3] = Math.round(255 * (1 - k));
    if (k > 0.7 && seen.length < 20000) seen.push(rel * skinL);
  }
  if (seen.length < 8) return null;
  seen.sort((x, y) => x - y);
  return Math.max(seen[seen.length >> 1], 0.004);
}

function albedo(map: THREE.Texture | null, c: THREE.Color, n: number): ((u: number, v: number) => number) | null {
  const img = (map?.source?.data ?? map?.image) as (CanvasImageSource & { width: number }) | undefined;
  if (!map || !img?.width || typeof document === 'undefined') return null;
  const S = Math.min(n, Math.max(64, img.width)), cv = document.createElement('canvas');
  cv.width = cv.height = S;
  try {
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, S, S);
    const px = g.getImageData(0, 0, S, S).data, flip = map.flipY;
    const at1 = (x: number) => Math.min(S - 1, Math.max(0, Math.floor(x * S)));
    return (u, v) => lumAt(px, (at1(flip ? 1 - v : v) * S + at1(u)) * 4, c);
  } catch { return null; }
}

export const hairBase = new WeakMap<THREE.BufferGeometry, number>();
export const faceBase = new WeakMap<THREE.BufferGeometry, number>();
export const hairPieces = new WeakSet<THREE.BufferGeometry>();

const MOST = 1024;

function measure(L: KitLevel, m: Mask): Partial<Record<Channel, string>> {
  const seen: Record<Channel, number[][]> = { top: [], bottom: [], outer: [], skin: [], hair: [] };
  L.shared.forEach((s, i) => {
    const { geometry: g, material: mat } = s.piece, U = g.attributes.uv as Attr | undefined, px = U && pixels(mat.map);
    if (!px || !U) return;
    const c = mat.color ?? new THREE.Color(1, 1, 1), hair = L.hair[i], idx = s.all, step = 3 * Math.max(1, Math.floor(idx.length / 18000));
    for (let t = 0; t + 2 < idx.length; t += step) {
      const a = idx[t], b = idx[t + 1], d = idx[t + 2];
      const u = (U.getX(a) + U.getX(b) + U.getX(d)) / 3, v = (U.getY(a) + U.getY(b) + U.getY(d)) / 3, o = at(u, mat.map!.flipY ? 1 - v : v);
      let ch: Channel | null = null;
      if (hair && hair[a] && hair[b] && hair[d]) { if (px[o + 3] >= 128) ch = 'hair'; }
      else if (i === 0) {
        const q = (Math.min(m.height - 1, Math.max(0, Math.floor(v * m.height))) * m.width + Math.min(m.width - 1, Math.max(0, Math.floor(u * m.width)))) * 4;
        const w = maskWeights([m.data[q], m.data[q + 1], m.data[q + 2], m.data[q + 3]]);
        let best = 127;
        w.forEach((x, k) => { if (x > best) { best = x; ch = CHANNELS[k]; } });
      }
      if (ch) seen[ch].push([linear[px[o]] * c.r, linear[px[o + 1]] * c.g, linear[px[o + 2]] * c.b]);
    }
  });
  const out: Partial<Record<Channel, string>> = {}, col = new THREE.Color();
  for (const ch of CHANNELS) {
    const l = seen[ch];
    if (l.length < 8) continue;
    const lum = (x: number[]) => 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
    l.sort((x, y) => lum(x) - lum(y));
    const [r, g, b] = l[l.length >> 1];
    out[ch] = `#${col.setRGB(r, g, b).getHexString()}`;
  }
  return out;
}

export function dressKit(f: KitFamily, L: KitLevel, crowd = false, finest = false) {
  dress(f, L, crowd, finest);
  for (const { piece: { geometry: g, mask } } of L.shared) noteWorn(g, { mask, kit: { of: f, hair: hairPieces.has(g), hairLum: hairBase.get(g), faceLum: faceBase.get(g) } });
}

function dress(f: KitFamily, L: KitLevel, crowd: boolean, finest: boolean) {
  let cards: number | null = null, lum: number | null = null, face: number | null = null;
  const bodies: number[] = [];
  L.shared.forEach((s, i) => {
    const { geometry: g, material } = s.piece;
    if (material.name !== 'hair') { bodies.push(i); return; }
    hairPieces.add(g);
    const l = hairLum(s, null);
    if (l) { hairBase.set(g, l); cards ??= l; }
  });
  const src = L.texels, own = src ? Math.max(src.width, src.height) : 256;
  const body = bodies.length ? L.shared[bodies[0]].piece.material.map?.image as { width?: number } | undefined : undefined;

  const want = Math.min(MOST, finest ? Math.max(own, Math.min(body?.width ?? own, own * 2)) : crowd || !body?.width ? own : Math.min(own, Math.max(256, body.width / 2)));
  const n = Math.max(4, Math.round(want / 4) * 4);
  const mask: Mask = !src ? { data: new Uint8Array(n * n * 4), width: n, height: n } : src.width === n && src.height === n ? { data: src.data.slice(), width: n, height: n } : n > own ? grow(src, n) : { data: fitMask(src, n), width: n, height: n };
  for (let o = 0; o < mask.data.length; o += 4) { const d = mask.data, k = Math.min(d[o], d[o + 1], d[o + 2]); if (k) { d[o] -= k; d[o + 1] -= k; d[o + 2] -= k; } }
  if (crowd && !measuredBases.has(L.kit)) {
    const got = measure(L, mask);
    measuredBases.set(L.kit, got);
    if (!L.kit.skin.base && got.skin) f.tones.skin = tone(got.skin);
  }
  if (!bodies.length) return;
  for (const i of bodies) {
    const s = L.shared[i], g = s.piece.geometry, hair = L.hair[i], U = g.attributes.uv as Attr | undefined;
    if (!hair || !U) continue;
    stampHair(mask, flat(U, 2), s.all, hair);
    lum ??= hairLum(s, hair);
  }
  for (const i of bodies) {
    const s = L.shared[i], { geometry: g, material: mat } = s.piece, A = g.attributes;
    const texel = A.uv && A.aBones && albedo(mat.map, mat.color ?? new THREE.Color(1, 1, 1), n);
    if (!texel) continue;
    const runs = s.layout.ranges.filter((r) => r.slot === 'head').map((r): [number, number] => [r.i, r.n]);
    const l = stampFacialHair(mask, flat(A.aBones as Attr, 4), flat(A.uv as Attr, 2), s.all, texel, f.tones.skin.lum, flat(A.position as Attr, 3), runs);
    face ??= l;
  }
  const ref = lum ?? cards ?? face ?? f.tones.hair.lum;
  for (const i of bodies) {
    const g = L.shared[i].piece.geometry;
    hairBase.set(g, ref);
    if (face !== null) faceBase.set(g, face);
  }
  const got = measuredBases.get(L.kit);
  if (crowd && got && !got.hair && face !== null) got.hair = `#${new THREE.Color(face, face, face).getHexString()}`;
  if (crowd && face !== null) {
    const h = new Uint8Array(n * n);
    for (let i = 0; i < h.length; i++) {
      const v = Math.min(mask.data[i * 4], mask.data[i * 4 + 1], mask.data[i * 4 + 2]);
      h[i] = v > 255 * FACIAL_TOP + 1 ? 0 : Math.min(255, Math.round(v / FACIAL_TOP));
    }
    L.facial = { data: h, n };
    faceBases.set(L.kit, face);
  }
  const t = new THREE.DataTexture(mask.data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  compressFinal(t, { mask: 15, packed: true });
  L.mask = t;
  for (const i of bodies) L.shared[i].piece.mask = t;
}

function grow({ data, width: W, height: H }: Mask, n: number): Mask {
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    const fy = Math.min(H - 1, Math.max(0, ((y + 0.5) * H) / n - 0.5)), y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < n; x++) {
      const fx = Math.min(W - 1, Math.max(0, ((x + 0.5) * W) / n - 0.5)), x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), tx = fx - x0;
      for (let c = 0; c < 4; c++) {
        const a = data[(y0 * W + x0) * 4 + c], b = data[(y0 * W + x1) * 4 + c], d = data[(y1 * W + x0) * 4 + c], e = data[(y1 * W + x1) * 4 + c];
        out[(y * n + x) * 4 + c] = Math.round((a + (b - a) * tx) * (1 - ty) + (d + (e - d) * tx) * ty);
      }
    }
  }
  return { data: out, width: n, height: n };
}
