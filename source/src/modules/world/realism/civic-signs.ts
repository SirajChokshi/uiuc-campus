import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { rng } from '../util.ts';
import { round, type P2 } from './civic-kit.ts';
import { XB_ANGLE, XB_LEN, XB_W, cornerOf, outlineOf, type Outline } from './civic-traffic.ts';

type N = any;
const T = TSL as N;
type G = CanvasRenderingContext2D;

const INK = '#161616', WHITE = '#ecece6', RED = '#b3121c', LIME = '#c9dd1c', GREEN = '#0e6238';

const FACES: Record<string, [number, number, number, number, Outline?]> = {
  stop: [384, 384, 0.76, 0.76, 'oct'], yield: [368, 320, 0.92, 0.8, 'tri'], speed: [192, 240, 0.61, 0.76, 'rect'], oneway: [384, 128, 0.91, 0.3, 'rect'],
  ped: [384, 384, 1, 1, 'diamond'], arrow: [256, 128, 0.6, 0.3, 'rect'], bike: [256, 320, 0.61, 0.76, 'rect'], noentry: [320, 320, 0.76, 0.76, 'rect'],
  nopark: [160, 240, 0.31, 0.46, 'rect'], access: [160, 240, 0.31, 0.46, 'rect'], share: [200, 248, 0.45, 0.56, 'rect'], push: [160, 200, 0.2, 0.25, 'rect'],
  tracks: [256, 84, 0.62, 0.2, 'rect'], crossbuck: [448, 304, 1.4, 0.95], emergency: [96, 368, 0.26, 1], mail: [192, 144, 0.4, 0.3], fixit: [96, 96, 0.15, 0.15],
  name: [384, 64, 1.2, 0.2],
};

const room = (kind: string) => (kind === 'name' ? 0.75 : 0.8);
let on = false, shared = false;
const faceOf = (kind: string) => (on && !(shared && kind === 'name') ? FACES[kind] : undefined);
interface Atlas { mat: THREE.MeshStandardNodeMaterial; tex: THREE.Texture; data(q: { key: string; c: number[] }[]): unknown }
export function useCivicSigns(atlas: Atlas, keys: Iterable<string>, labels: unknown[] = []) {
  on = true; shared = labels.length > 0;
  const kind = (k: string) => k.split(':')[0];
  const first = [...new Set(keys)].filter((k) => kind(k) !== 'name' && FACES[kind(k)]).sort((p, q) => FACES[kind(q)][1] - FACES[kind(p)][1]);
  atlas.data(first.map((key) => ({ key, c: new Array<number>(12).fill(0) })));
  if (shared) return;
  const m = atlas.mat, tex = atlas.tex;
  tex.anisotropy = 8;
  const n = 256, d = new Uint8Array(n * n * 4), R = rng(4), blob = Array.from({ length: 64 }, () => R());
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = x / 32, fy = y / 32, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, at = (a: number, b: number) => blob[(b % 8) * 8 + (a % 8)];
    const s = (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v, o = (y * n + x) * 4;
    d[o] = s * 255; d[o + 1] = R() * 255; d[o + 2] = ((x + y) % 8 < 2 || (x - y + 512) % 8 < 2 ? 0 : 255); d[o + 3] = 255;
  }
  const grain = new THREE.DataTexture(d, n, n);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.generateMipmaps = true; grain.minFilter = THREE.LinearMipmapLinearFilter; grain.magFilter = THREE.LinearFilter; grain.needsUpdate = true;
  const c = T.texture(tex, T.uv()), w = T.vec2(T.positionWorld.x.add(T.positionWorld.z), T.positionWorld.y);
  const a = T.texture(grain, w.mul(0.7)), b = T.texture(grain, w.mul(9));
  m.map = null;
  const col = c.rgb.mul(a.r.mul(0.14).add(0.86)).mul(b.b.mul(0.08).add(0.92));
  m.colorNode = col.mul(0.92); m.opacityNode = c.a;
  m.roughnessNode = a.r.mul(0.25).add(b.g.mul(0.1)).add(0.28);
  const back = T.pow(T.max(T.dot(T.normalViewGeometry, T.positionViewDirection), 0), 4);
  m.emissiveNode = c.rgb.mul(back).mul(sheetNight).mul(T.smoothstep(10, 90, T.length(T.positionView)).oneMinus()).mul(0.06);
}
export const sheetNight: N = T.uniform(0);

export const civicFaceSize = (kind: string): [number, number] | undefined => { const f = faceOf(kind); return f ? [Math.round(f[0] * room(kind)), Math.round(f[1] * room(kind))] : undefined; };

function text(g: G, t: string, x: number, y: number, size: number, maxW: number, color: string, squeeze = 0.82, weight = 700) {
  g.save(); g.translate(x, y);
  g.font = `${weight} ${size}px "Overpass", "Highway Gothic", "Roboto", "Helvetica Neue", Arial, sans-serif`;
  const w = g.measureText(t).width, k = Math.min(squeeze, maxW / Math.max(1, w));
  g.scale(k, 1); g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText(t, 0, size * 0.36);
  g.restore();
}
function path(g: G, p: P2[]) { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
function line(g: G, w: number, color: string, ...p: number[]) { g.strokeStyle = color; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }
function disc(g: G, x: number, y: number, r: number, color: string) { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }

function shape(s: Outline, W: number, H: number, mw: number, mh: number, inset: number): P2[] {
  const k = W / mw, ky = H / mh, r = cornerOf(s, mw, mh), o = outlineOf(s, mw, mh), d = inset / k;
  const f = s === 'tri' ? 3 : s === 'diamond' ? Math.SQRT2 : 1;
  const out: P2[] = s === 'rect' ? [[-mw / 2 + d, -mh / 2 + d], [mw / 2 - d, -mh / 2 + d], [mw / 2 - d, mh / 2 - d], [-mw / 2 + d, mh / 2 - d]]
    : s === 'tri' ? o.map(([x, y]) => { const cy = mh / 6, q = 1 - (d * f) / mh; return [x * q, cy + (y - cy) * q] as P2; })
      : o.map(([x, y]) => { const q = 1 - (2 * d * f) / mw; return [x * q, y * q] as P2; });
  return round(out, Math.max(0.003, s === 'tri' ? r * (d ? 0.6 : 1) : r - d * (s === 'diamond' ? 1.4 : 1)), 6).map(([x, y]) => [W / 2 + x * k, H / 2 - y * ky]);
}
function fill(g: G, p: P2[], c: string) { path(g, p); g.fillStyle = c; g.fill(); }

function walker(g: G, x: number, y: number, s: number, c: string) {
  const P = (...a: number[]) => a.map((v, i) => (i % 2 ? y : x) + v * s);
  disc(g, x - 0.02 * s, y - 0.78 * s, 0.16 * s, c);
  line(g, 0.32 * s, c, ...P(0.0, -0.42, 0.06, -0.02));
  line(g, 0.19 * s, c, ...P(0.0, 0.02, -0.2, 0.42, -0.42, 0.86)); line(g, 0.19 * s, c, ...P(0.1, 0.02, 0.22, 0.46, 0.46, 0.86));
  line(g, 0.14 * s, c, ...P(-0.08, -0.44, -0.26, -0.16, -0.46, 0.0)); line(g, 0.14 * s, c, ...P(0.1, -0.42, 0.3, -0.2, 0.4, 0.06));
}
function bicycle(g: G, x: number, y: number, s: number, c: string) {
  g.strokeStyle = c; g.lineWidth = s * 0.07;
  for (const q of [-0.55, 0.55]) { g.beginPath(); g.arc(x + q * s, y + 0.15 * s, 0.36 * s, 0, 7); g.stroke(); }
  const P = (...a: number[]) => a.map((v, i) => (i % 2 ? y : x) + v * s);
  line(g, s * 0.07, c, ...P(-0.55, 0.15, -0.05, 0.18, -0.22, -0.25, -0.55, 0.15)); line(g, s * 0.07, c, ...P(-0.2, -0.2, 0.38, -0.2, -0.05, 0.18));
  line(g, s * 0.07, c, ...P(0.55, 0.15, 0.34, -0.36, 0.48, -0.4)); line(g, s * 0.09, c, ...P(-0.32, -0.33, -0.14, -0.33));
}

function soil(g: G, w: number, h: number, seed: number) {
  const R = rng(seed);
  g.save(); g.globalCompositeOperation = 'source-atop';
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(60,50,40,0.05)'); gr.addColorStop(0.7, 'rgba(60,50,40,0)'); gr.addColorStop(1, 'rgba(60,50,40,0.12)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) {
    const x = R() * w, y = R() * h, r = (0.05 + R() * 0.15) * Math.min(w, h), q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, 'rgba(50,42,34,0.07)'); q.addColorStop(1, 'rgba(50,42,34,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(40,34,28,0.035)'; g.fillRect(R() * w, 0, 1 + R() * 3, h * (0.2 + R() * 0.6)); }
  g.restore();
}

export function drawCivicFace(g: G, kind: string, arg: string, w: number, h: number, short: (s: string) => string): boolean {
  const f = faceOf(kind);
  if (!f) return false;
  g.scale(w / f[0], h / f[1]);
  paint(g, f, kind, arg, short);
  return true;
}

function paint(g: G, f: (typeof FACES)[string], kind: string, arg: string, short: (s: string) => string) {
  const [W, H] = f;
  const [, , mw, mh, s] = f, c = W / 2, m = H / 2, o = (i: number, col: string) => fill(g, shape(s!, W, H, mw, mh, i), col);
  const framed = (bg: string, ink: string, i = W * 0.025, t = W * 0.028) => { o(0, bg); o(i, ink); o(i + t, bg); };
  g.lineCap = 'round'; g.lineJoin = 'round';
  switch (kind) {
    case 'name':
      g.fillStyle = GREEN; g.fillRect(0, 0, W, H); g.strokeStyle = WHITE; g.lineWidth = 3; g.beginPath(); g.roundRect(5, 5, W - 10, H - 10, 6); g.stroke();
      text(g, short(arg), c, m, 42, W - 32, WHITE, 0.9, 600); break;
    case 'stop': o(0, WHITE); o(10, RED); text(g, 'STOP', c, m, 148, W - 76, WHITE, 0.78); break;
    case 'yield': o(0, WHITE); o(5, RED); o(58, WHITE); text(g, 'YIELD', c, 98, 40, 150, RED); break;
    case 'speed': framed(WHITE, INK); text(g, 'SPEED', c, 42, 40, 153, INK); text(g, 'LIMIT', c, 86, 40, 153, INK); text(g, arg, c, 168, 105, 153, INK); break;
    case 'oneway':
      o(0, WHITE); o(4, INK);
      fill(g, [[24, 34], [272, 34], [272, 10], [366, 64], [272, 118], [272, 94], [24, 94]], WHITE); text(g, 'ONE WAY', 160, 64, 52, 250, INK); break;
    case 'ped': framed(LIME, INK, 7, 8); walker(g, c, m, 100, INK); break;
    case 'arrow':
      framed(LIME, INK, 5, 6);
      g.save(); g.translate(c, m); g.rotate(Math.PI - 0.6);
      fill(g, [[-62, -11], [18, -11], [18, -36], [66, 0], [18, 36], [18, 11], [-62, 11]], INK); g.restore(); break;
    case 'bike': framed(WHITE, INK); bicycle(g, c, 110, 100, INK); g.fillStyle = INK; g.fillRect(12, 190, W - 24, 118); text(g, 'BIKE LANE', c, 250, 62, 214, WHITE); break;
    case 'noentry': o(0, WHITE); disc(g, c, m, W / 2 - 6, RED); g.fillStyle = WHITE; g.fillRect(40, m - 24, W - 80, 48); text(g, 'DO NOT', c, 92, 56, 200, WHITE); text(g, 'ENTER', c, 230, 56, 190, WHITE); break;
    case 'nopark': framed(WHITE, RED, 5, 5); text(g, 'NO', c, 70, 70, 120, RED); text(g, 'PARKING', c, 130, 36, 130, RED); text(g, 'ANY TIME', c, 176, 30, 120, RED); break;
    case 'access': framed(WHITE, '#1c4c9c', 5, 5); text(g, 'RESERVED', c, 36, 26, 130, '#1c4c9c'); g.fillStyle = '#1c4c9c'; g.fillRect(40, 60, 80, 90); disc(g, 76, 78, 9, WHITE); line(g, 10, WHITE, 76, 96, 76, 118, 98, 118, 106, 138); g.strokeStyle = WHITE; g.lineWidth = 7; g.beginPath(); g.arc(76, 124, 17, 2.6, 5.3, true); g.stroke(); text(g, 'PARKING', c, 186, 30, 130, '#1c4c9c'); break;
    case 'share': o(0, WHITE); o(5, '#1e8a82'); bicycle(g, c, 100, 82, WHITE); text(g, 'BIKE SHARE', c, 184, 34, 170, WHITE); break;
    case 'push':
      framed(WHITE, INK, 4, 5); walker(g, c, 62, 38, INK); text(g, 'PUSH BUTTON', c, 124, 24, 136, INK); text(g, 'FOR', c, 150, 20, 100, INK);
      fill(g, [[118, 166], [56, 166], [56, 156], [36, 172], [56, 188], [56, 178], [118, 178]], INK); break;
    case 'tracks': framed(WHITE, INK, 4, 5); text(g, '2 TRACKS', c, m, 50, 220, INK); break;
    case 'crossbuck': {
      const k = W / mw, L = XB_LEN * k, B = XB_W * k;
      for (const a of [XB_ANGLE, -XB_ANGLE]) { g.save(); g.translate(c, m); g.rotate(-a); g.fillStyle = WHITE; g.beginPath(); g.roundRect(-L / 2, -B / 2, L, B, 5); g.fill(); g.restore(); }
      for (const [i, a] of [-XB_ANGLE, XB_ANGLE].entries()) { g.save(); g.translate(c, m); g.rotate(a); text(g, i ? 'RAIL' : 'CROSS', -L * 0.3, 0, B * 0.66, L * 0.34, INK); text(g, i ? 'ROAD' : 'ING', L * 0.3, 0, B * 0.66, L * 0.3, INK); g.restore(); }
      break;
    }
    case 'emergency': g.save(); g.translate(c, m); g.rotate(-Math.PI / 2); text(g, 'EMERGENCY', 0, 0, 74, H - 24, WHITE, 0.8); g.restore(); case 'mail': text(g, 'U.S. MAIL', c, 50, 44, W - 12, WHITE, 0.9); g.fillStyle = WHITE; g.fillRect(30, 82, W - 60, 4); text(g, 'COLLECTION', c, 108, 22, W - 40, WHITE, 1, 600); case 'fixit': disc(g, c, m, 46, WHITE); bicycle(g, c, m + 2, 38, '#b02a1c'); return;
  }
  soil(g, W, H, kind.length * 7 + arg.length);
}
