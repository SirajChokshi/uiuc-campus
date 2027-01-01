import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { makeRng } from '../../../core/load.ts';
import { isOn } from './adopt-on.ts';

type N = any;
const T: N = TSL;
type G = CanvasRenderingContext2D;

const MODELS = /monitor_keyboard|computer_workstation/;
const COLS = 4, ROWS = 2, W = 256, H = 150;

const PAGES: ((g: G, R: () => number) => void)[] = [
  (g, R) => { box(g, '#d9dde3', 0, 0, W, H); box(g, '#2b5797', 0, 0, W, 16); box(g, '#fbfbfa', 58, 24, 140, H); box(g, '#333', 72, 36, 70, 6); text(g, R, '#8a8f98', 72, 52, 112, 11); },
  (g, R) => { box(g, '#1e2128', 0, 0, W, H); box(g, '#282c34', 0, 0, 52, H); text(g, R, '#6b7280', 8, 14, 36, 12); for (let i = 0; i < 14; i++) { let x = 62 + Math.floor(R() * 3) * 12; for (let k = 0; k < 3; k++) { const l = 10 + R() * 40; box(g, ['#c678dd', '#61afef', '#98c379', '#e5c07b', '#abb2bf'][Math.floor(R() * 5)], x, 10 + i * 10, l, 4); x += l + 6; } } },
  (g, R) => { box(g, '#f7f8f7', 0, 0, W, H); box(g, '#217346', 0, 0, W, 16); for (let i = 0; i < 12; i++) { box(g, '#d0d4d0', 0, 24 + i * 11, W, 1); for (let j = 0; j < 6; j++) box(g, i ? '#777' : '#333', 8 + j * 42, 28 + i * 11, 12 + R() * 22, 3); } for (let j = 1; j < 6; j++) box(g, '#d0d4d0', 4 + j * 42, 24, 1, H); box(g, 'rgba(33,115,70,.25)', 88, 57, 84, 33); },
  (g, R) => { box(g, '#f4f4f2', 0, 0, W, H); box(g, '#cfd3d8', 0, 0, W, 14); box(g, '#13294b', 0, 14, W, 18); box(g, '#e84a27', 10, 20, 40, 6); sky(g, 12, 40, 140, 70, '#e9a46a', '#3d5a80'); text(g, R, '#777', 162, 42, 80, 7); text(g, R, '#999', 12, 118, 230, 3); },
  (g, R) => { box(g, '#fafafa', 0, 0, W, H); box(g, '#444', 30, 16, 2, 116); box(g, '#444', 30, 130, 206, 2); for (const c of ['#c0392b', '#2c6fbb']) { g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); const p = R() * 6; for (let x = 0; x <= 200; x += 8) g.lineTo(34 + x, 80 + Math.sin(x / 28 + p) * 30 - x * 0.1); g.stroke(); } },
  (g) => { sky(g, 0, 0, W, H, '#5b8fd0', '#1d3b66'); for (let i = 0; i < 5; i++) box(g, ['#f0c050', '#e8eef5', '#70b080'][i % 3], 12, 12 + i * 24, 14, 12); box(g, 'rgba(20,24,30,.8)', 0, H - 12, W, 12); },
  (g, R) => { box(g, '#3a3d42', 0, 0, W, H); for (let i = 0; i < 4; i++) box(g, '#ddd', 8, 10 + i * 34, 40, 26); box(g, '#fff', 60, 18, 186, 112); box(g, '#7a2e3a', 72, 30, 110, 10); text(g, R, '#666', 72, 54, 80, 7); for (let i = 0; i < 4; i++) { const h = 20 + R() * 45; box(g, '#d08a3a', 166 + i * 17, 118 - h, 12, h); } },
  (g) => { box(g, '#0d0f12', 0, 0, W, H); },
];
function box(g: G, c: string, x: number, y: number, w: number, h: number) { g.fillStyle = c; g.fillRect(x, y, w, h); }
function text(g: G, R: () => number, c: string, x: number, y: number, w: number, n: number) { for (let i = 0; i < n; i++) box(g, c, x, y + i * 9, w * (0.55 + R() * 0.45), 3); }
function sky(g: G, x: number, y: number, w: number, h: number, a: string, b: string) {
  const s = g.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, a); s.addColorStop(1, b); g.fillStyle = s; g.fillRect(x, y, w, h);
  g.fillStyle = 'rgba(20,30,40,.45)'; g.beginPath(); g.moveTo(x, y + h); for (let i = 0; i <= 8; i++) g.lineTo(x + (w * i) / 8, y + h * (0.7 + 0.12 * Math.sin(i * 1.7))); g.lineTo(x + w, y + h); g.fill();
}

let sheet: THREE.CanvasTexture | undefined;
function pages() {
  if (sheet) return sheet;
  const c = document.createElement('canvas'); c.width = W * COLS; c.height = H * ROWS;
  const g = c.getContext('2d')!;
  PAGES.forEach((draw, i) => { g.save(); g.translate((i % COLS) * W, Math.floor(i / COLS) * H); g.beginPath(); g.rect(0, 0, W, H); g.clip(); draw(g, makeRng(3, `screen${i}`)); g.restore(); });
  sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 4;
  return sheet;
}

const made = new WeakMap<THREE.BufferGeometry, THREE.Material>();

let shared: N;
function picture(): N {
  if (shared) return shared;
  const P: N = T.positionGeometry, pane: N = T.materialReference('pane', 'vec4');
  const u: N = pane.x.sub(P.x).div(pane.z), v: N = P.y.sub(pane.y).div(pane.w);
  const n: N = T.normalLocal, right: N = T.vec3(n.z, 0, n.x.negate());
  const mid: N = T.positionLocal.add(right.mul(P.x.sub(pane.x.sub(pane.z.mul(0.5)))));
  const cell: N = T.floor(mid.xz.mul(1.7).add(0.31));
  const pick: N = T.floor(T.fract(T.sin(T.dot(cell, T.vec2(12.9898, 78.233))).mul(43758.5453)).mul(COLS * ROWS - 0.001));
  const k: N = T.varying(pick).setInterpolation('flat');
  const col: N = T.mod(k, COLS), row: N = T.floor(k.add(0.5).div(COLS));
  const at: N = T.vec2(col.add(u.clamp(0.01, 0.99)).div(COLS), T.float(ROWS - 1).sub(row).add(v.clamp(0.01, 0.99)).div(ROWS));
  return (shared = T.texture(pages(), at).rgb.mul(0.8));
}

export function screenFor(id: string, geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Material {
  if (mat.name !== 'emissive_screen' || !isOn('tpl-academic') || !MODELS.test(id) || typeof document === 'undefined') return mat;
  let m = made.get(geo);
  if (m) return m;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const b = geo.boundingBox!, w = b.max.x - b.min.x, h = b.max.y - b.min.y;
  if (!(w > 0 && h > 0)) return mat;
  const s = Object.assign(new THREE.MeshBasicNodeMaterial({ name: mat.name, side: mat.side }), { pane: new THREE.Vector4(b.max.x, b.min.y, w, h) });
  s.colorNode = picture();
  s.userData.weather = false;
  made.set(geo, (m = s));
  return m;
}
