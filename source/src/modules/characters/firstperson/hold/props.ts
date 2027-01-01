import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { normalView, vertexColor } from 'three/tsl';

type G = THREE.BufferGeometry;
let paint: THREE.MeshStandardNodeMaterial | null = null;

export function paintMat() {
  if (!paint) {
    paint = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
    paint.emissiveNode = vertexColor().rgb.mul(normalView.y.mul(0.08).add(0.2));
    paint.userData.weather = false;
  }
  return paint;
}

function tint(g: G, hex: number) {
  const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), col = new Float32Array(n.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i);
  n.setAttribute('color', new THREE.BufferAttribute(col, 3));
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') n.deleteAttribute(k);
  return n;
}
const box = (w: number, h: number, d: number, c: number, x = 0, y = 0, z = 0, r = 0) =>
  tint((r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d)).translate(x, y, z), c);
const cyl = (top: number, bot: number, h: number, c: number, x = 0, y = 0, z = 0, seg = 20) => tint(new THREE.CylinderGeometry(top, bot, h, seg).translate(x, y, z), c);
const ball = (rx: number, ry: number, rz: number, c: number, x = 0, y = 0, z = 0) => tint(new THREE.SphereGeometry(1, 16, 10).scale(rx, ry, rz).translate(x, y, z), c);
const ring = (r: number, t: number, c: number, x = 0, y = 0, z = 0, arc = Math.PI) => tint(new THREE.TorusGeometry(r, t, 8, 16, arc).translate(x, y, z), c);

function made(name: string, parts: G[]) {
  const g = mergeGeometries(parts)!;
  g.userData.shared = true;
  const m = new THREE.Mesh(g, paintMat());
  m.name = `fp.${name}`; m.castShadow = false; m.raycast = () => {};
  return m;
}

const cache = new Map<string, THREE.Object3D>();
function once(key: string, make: () => THREE.Object3D) { let o = cache.get(key); if (!o) cache.set(key, (o = make())); return o; }


type Face = 'home' | 'camera' | 'lock';
function screen(kind: Face) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 540;
  const g = c.getContext('2d')!;
  const rr = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  if (kind === 'camera') {
    const sky = g.createLinearGradient(0, 60, 0, 300); sky.addColorStop(0, '#5d8fc4'); sky.addColorStop(1, '#c9dbe8');
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 540);
    g.fillStyle = sky; g.fillRect(0, 70, 256, 340);
    g.fillStyle = '#8c4a36'; g.fillRect(50, 170, 156, 130); g.fillStyle = '#e6dcc8';
    for (let i = 0; i < 6; i++) g.fillRect(66 + i * 23, 195, 10, 90);
    g.beginPath(); g.moveTo(44, 172); g.lineTo(128, 125); g.lineTo(212, 172); g.fill();
    g.fillStyle = '#5f8a45'; g.fillRect(0, 300, 256, 110);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5;
    for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(i * 85, 70); g.lineTo(i * 85, 410); g.moveTo(0, 70 + i * 113); g.lineTo(256, 70 + i * 113); g.stroke(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 470, 26, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(128, 470, 33, 0, 7); g.stroke();
  } else if (kind === 'lock') {
    const bg = g.createLinearGradient(0, 0, 256, 540); bg.addColorStop(0, '#1f6f8b'); bg.addColorStop(0.5, '#3d5a98'); bg.addColorStop(1, '#c96f53');
    g.fillStyle = bg; g.fillRect(0, 0, 256, 540);
    g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.arc(230, 420, 170, 0, 7); g.fill(); g.beginPath(); g.arc(10, 250, 110, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 76px system-ui, sans-serif'; g.fillText('2:40', 128, 150);
    g.font = '500 17px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('Tuesday', 128, 78);
    rr(30, 356, 196, 30, 14, 'rgba(20,24,40,.3)'); rr(16, 300, 224, 74, 18, 'rgba(20,24,40,.7)');
    g.fillStyle = '#34c759'; g.beginPath(); g.arc(48, 337, 17, 0, 7); g.fill();
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(53, 332, 10, 1.7, 3.0); g.stroke();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = '600 19px system-ui, sans-serif'; g.fillText('Missed calls', 76, 333);
    g.font = '500 15px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.75)'; g.fillText('Roommate (6)', 76, 355);
    for (const x of [52, 204]) { g.fillStyle = 'rgba(20,24,40,.45)'; g.beginPath(); g.arc(x, 474, 20, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, 474, 6, 0, 7); g.fill(); }
    rr(84, 522, 88, 5, 3, 'rgba(255,255,255,.9)');
  } else {
    const bg = g.createLinearGradient(0, 0, 256, 540); bg.addColorStop(0, '#16294a'); bg.addColorStop(0.55, '#3b3f78'); bg.addColorStop(1, '#d9622b');
    g.fillStyle = bg; g.fillRect(0, 0, 256, 540);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '600 64px system-ui, sans-serif'; g.fillText('2:40', 128, 118);
    g.font = '500 16px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('Campus', 128, 146);
    const hues = ['#34c759', '#0a84ff', '#ff9f0a', '#ff375f', '#5e5ce6', '#30b0c7', '#ffd60a', '#bf5af2', '#ff6b35', '#64d2ff', '#32d74b', '#f2f2f7'];
    hues.forEach((h, i) => {
      const x = 22 + (i % 4) * 57, y = 190 + Math.floor(i / 4) * 70;
      rr(x, y, 42, 42, 11, h);
      g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath();
      if (i % 3 === 0) g.arc(x + 21, y + 21, 9, 0, 7); else if (i % 3 === 1) g.rect(x + 12, y + 14, 18, 14); else { g.moveTo(x + 21, y + 11); g.lineTo(x + 31, y + 30); g.lineTo(x + 11, y + 30); }
      g.fill();
    });
    rr(12, 440, 232, 66, 20, 'rgba(255,255,255,.22)');
    ['#34c759', '#0a84ff', '#ff9f0a', '#ff375f'].forEach((h, i) => rr(24 + i * 55, 452, 42, 42, 11, h));
    rr(84, 522, 88, 5, 3, 'rgba(255,255,255,.9)');
  }
  rr(92, 12, 72, 20, 10, '#000');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function phone(kind: Face = 'camera') {
  return once(`phone.${kind}`, () => {
    const W = 0.072, H = 0.15, D = 0.008, o = new THREE.Group();
    o.name = 'fp.phone';
    const lost = kind === 'lock';
    o.add(made(lost ? 'phone.lost' : 'phone.body', [box(W, H, D, lost ? 0x8fa9c4 : 0x2a2d33, 0, 0, 0, 0.004), ...(lost ? [box(W - 0.002, H - 0.002, 0.002, 0x15171b, 0, 0, D / 2 - 0.0006, 0.001)] : []), box(0.03, 0.03, 0.003, lost ? 0x6f8aa8 : 0x1a1c20, 0.016, 0.054, -D / 2 - 0.001, 0.001),
      ...[[0.022, 0.06], [0.022, 0.047], [0.01, 0.054]].map(([x, y]) => tint(new THREE.CylinderGeometry(0.005, 0.005, 0.003, 12).rotateX(Math.PI / 2).translate(x, y, -D / 2 - 0.003), 0x07080a))]));
    const s = new THREE.Shape(), w = W / 2 - 0.003, h = H / 2 - 0.003, r = 0.008;
    s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h);
    s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
    const geo = new THREE.ShapeGeometry(s, 4), P = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) + w) / (2 * w), (P.getY(i) + h) / (2 * h));
    const mat = new THREE.MeshBasicNodeMaterial({ map: typeof document === 'undefined' ? null : screen(kind), color: 0xd8d8d8 });
    mat.userData.weather = false;
    const face = new THREE.Mesh(geo, mat); face.position.z = D / 2 + 0.0006; face.raycast = () => {};
    o.add(face);
    return o;
  });
}


const cups = (cols: number[], lid: boolean) => [
  box(0.26, 0.05, 0.26, 0xb89a72, 0, 0.025, 0, 0.006),
  ...cols.flatMap((c, i) => {
    const x = (i % 2 ? 1 : -1) * 0.062, z = (i < 2 ? 1 : -1) * 0.062;
    return [cyl(0.043, 0.031, 0.14, c, x, 0.1, z), cyl(0.044, 0.044, 0.006, 0xf4f1ea, x, 0.17, z),
      ...(lid ? [ball(0.04, 0.03, 0.04, 0xfaf6ee, x, 0.172, z), ball(0.01, 0.01, 0.01, 0xc8202a, x, 0.203, z)] : [cyl(0.005, 0.005, 0.08, 0xffffff, x + 0.01, 0.2, z, 8)])];
  }),
];

const ORDERS: Record<string, () => G[]> = {
  Cake: () => [box(0.3, 0.03, 0.3, 0xe8e2d6, 0, 0.0, 0), cyl(0.14, 0.14, 0.08, 0xf7d9e0, 0, 0.052, 0, 28), cyl(0.105, 0.105, 0.07, 0xfbe9ee, 0, 0.127, 0, 28), cyl(0.07, 0.07, 0.06, 0xfff3f5, 0, 0.192, 0, 24),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => ball(0.012, 0.012, 0.012, 0xd8324a, Math.cos(i * 0.785) * 0.122, 0.098, Math.sin(i * 0.785) * 0.122)),
    ...[-0.03, 0, 0.03].map((x) => cyl(0.005, 0.005, 0.05, 0x5aa0e0, x, 0.245, 0, 8))],
  Stack: () => [0, 1, 2].flatMap((i) => [box(0.36, 0.042, 0.36, i % 2 ? 0xeadcc2 : 0xe2d2b4, (i % 2) * 0.008, 0.022 + i * 0.045, 0).rotateY(i * 0.05), box(0.362, 0.01, 0.362, 0xc0392b, (i % 2) * 0.008, 0.022 + i * 0.045, 0).rotateY(i * 0.05)])
    .concat([cyl(0.08, 0.08, 0.002, 0xc0392b, 0, 0.135, 0, 24)]),
  Smoothies: () => cups([0xe0607e, 0xf2a33a, 0x8cc152, 0x9b6fc4], false),
  Shakes: () => cups([0xf3b6c6, 0x8a5a3c, 0xf1e6c8, 0xf3b6c6], true),
  Dumplings: () => [0, 1].flatMap((i) => [cyl(0.12, 0.12, 0.05, 0xc9a066, 0, 0.025 + i * 0.052, 0, 28), cyl(0.123, 0.123, 0.01, 0x9c7440, 0, 0.045 + i * 0.052, 0, 28)])
    .concat([cyl(0.11, 0.11, 0.004, 0x8a6a40, 0, 0.103, 0, 28), ...[0, 1, 2, 3, 4, 5].map((i) => ball(0.024, 0.018, 0.024, 0xf3ead8, Math.cos(i * 1.047) * 0.065, 0.113, Math.sin(i * 1.047) * 0.065)), ball(0.024, 0.018, 0.024, 0xf3ead8, 0, 0.113, 0)]),
  Ramen: () => [box(0.32, 0.015, 0.26, 0x3a2a22, 0, 0.008, 0), ...[-0.075, 0.075].flatMap((x) => [cyl(0.07, 0.04, 0.08, 0xb3262a, x, 0.056, 0, 24), cyl(0.064, 0.064, 0.004, 0xd9a35a, x, 0.096, 0, 24),
    ball(0.018, 0.008, 0.014, 0xffffff, x - 0.02, 0.1, 0.01), ball(0.009, 0.006, 0.009, 0xf2b632, x - 0.02, 0.106, 0.01), ball(0.02, 0.006, 0.02, 0x5c8a3a, x + 0.025, 0.1, -0.015)])],
  Soup: () => [cyl(0.12, 0.11, 0.15, 0x9aa0a6, 0, 0.075, 0, 28), cyl(0.125, 0.125, 0.012, 0xb8bec4, 0, 0.152, 0, 28), ball(0.11, 0.03, 0.11, 0xb8bec4, 0, 0.158, 0), ball(0.018, 0.014, 0.018, 0x222222, 0, 0.195, 0),
    box(0.04, 0.015, 0.05, 0x222222, 0.135, 0.12, 0), box(0.04, 0.015, 0.05, 0x222222, -0.135, 0.12, 0)],
  Trays: () => [0, 1].flatMap((i) => [box(0.38, 0.06, 0.26, 0xb9bec4, 0, 0.03 + i * 0.07, 0, 0.008), box(0.4, 0.01, 0.28, 0xd5d9dd, 0, 0.062 + i * 0.07, 0)])
    .concat([box(0.12, 0.004, 0.07, 0xffffff, 0.05, 0.139, 0.02), box(0.08, 0.005, 0.012, 0xe8641c, 0.05, 0.14, 0.02)]),
  Pizza: () => [0, 1].flatMap((i) => [box(0.36, 0.045, 0.36, 0xe9dcc4, 0, 0.023 + i * 0.048, 0), box(0.362, 0.012, 0.362, 0xc0392b, 0, 0.023 + i * 0.048, 0)]).concat([cyl(0.08, 0.08, 0.002, 0xc0392b, 0, 0.095, 0, 24)]),
};

export const order = (kind: string) => once(`order.${kind}`, () => made(kind, (ORDERS[kind] ?? ORDERS.Trays)()));

const THINGS: Record<string, () => G[]> = {
  backpack: () => [box(0.28, 0.36, 0.15, 0x2c4a7a, 0, 0.18, 0, 0.05), box(0.2, 0.15, 0.06, 0xe8641c, 0, 0.11, 0.085, 0.025), box(0.16, 0.008, 0.01, 0x1a1a1a, 0, 0.16, 0.116),
    ring(0.035, 0.009, 0x1c1c1c, 0, 0.355, 0), box(0.05, 0.3, 0.025, 0x1c1c1c, 0.07, 0.19, -0.085), box(0.05, 0.3, 0.025, 0x1c1c1c, -0.07, 0.19, -0.085)],
  duffel: () => [tint(new THREE.CapsuleGeometry(0.12, 0.24, 6, 16).rotateZ(Math.PI / 2).translate(0, 0.12, 0), 0xe8651c),
    ...[-0.09, 0.09].map((x) => tint(new THREE.CylinderGeometry(0.124, 0.124, 0.035, 20).rotateZ(Math.PI / 2).translate(x, 0.12, 0), 0x13294b)),
    ring(0.09, 0.012, 0x13294b, 0, 0.22, 0)],
  lunch: () => [box(0.24, 0.19, 0.15, 0x3f7f5f, 0, 0.095, 0, 0.025), box(0.245, 0.025, 0.155, 0xf2b134, 0, 0.15, 0), ring(0.05, 0.01, 0x222222, 0, 0.19, 0)],
  tube: () => [cyl(0.038, 0.038, 0.6, 0x2f5fa8, 0, 0, 0), cyl(0.042, 0.042, 0.04, 0xf4f1e8, 0, 0.3, 0), cyl(0.042, 0.042, 0.04, 0xf4f1e8, 0, -0.3, 0)],
  books: () => [0xb5483a, 0x3f6e8c, 0xd8a93c].flatMap((c, i) => [box(0.2, 0.006, 0.26, c, 0, 0.003 + i * 0.042, 0), box(0.19, 0.03, 0.25, 0xf1e8d2, 0.003, 0.021 + i * 0.042, 0), box(0.2, 0.006, 0.26, c, 0, 0.039 + i * 0.042, 0), box(0.008, 0.042, 0.26, c, -0.098, 0.021 + i * 0.042, 0)].map((g) => g.rotateY(i * 0.12))),
  earbuds: () => [box(0.06, 0.045, 0.024, 0xf4f4f2, 0, 0, 0, 0.011), box(0.061, 0.0015, 0.025, 0x9a9a9a, 0, 0.008, 0), ball(0.002, 0.002, 0.001, 0x40e080, 0, -0.004, 0.0122)],
  keys: () => [ring(0.016, 0.002, 0xc8ccd0, 0, 0, 0, Math.PI * 2), box(0.026, 0.045, 0.012, 0x222428, 0.012, 0.035, 0, 0.005),
    box(0.02, 0.02, 0.003, 0xc9a54a, -0.012, 0.026, 0.004, 0.001), box(0.007, 0.04, 0.003, 0xc9a54a, -0.012, 0.055, 0.004), box(0.02, 0.02, 0.003, 0xc8ccd0, -0.004, 0.024, -0.006, 0.001), box(0.007, 0.036, 0.003, 0xc8ccd0, -0.004, 0.05, -0.006)],
  toolbox: () => [box(0.36, 0.18, 0.18, 0xc8321e, 0, 0.09, 0, 0.01), box(0.364, 0.02, 0.184, 0xd8d8d8, 0, 0.13, 0), box(0.16, 0.022, 0.03, 0x222222, 0, 0.215, 0, 0.008),
    box(0.02, 0.04, 0.025, 0x222222, 0.07, 0.195, 0), box(0.02, 0.04, 0.025, 0x222222, -0.07, 0.195, 0)],
  snack: () => [box(0.04, 0.06, 0.018, 0x3d6fa8, 0, -0.02, 0, 0.003), box(0.034, 0.05, 0.014, 0xc08a4e, 0, 0.03, 0, 0.004)],
  fry: () => [box(0.011, 0.011, 0.075, 0xe8b04a, 0, 0, -0.037, 0.002)],
  tender: () => [tint(new THREE.CapsuleGeometry(0.014, 0.05, 4, 10).rotateX(Math.PI / 2).translate(0, 0, -0.035), 0xc98432)],
  sticks: () => [...[-1, 1].map((s) => box(0.005, 0.005, 0.2, 0xa87c4c, s * 0.008, 0, -0.1).rotateY(s * 0.03)), ball(0.016, 0.014, 0.016, 0xd9a55a, 0, 0, -0.008)],
};

export const thing = (kind: string) => once(kind, () => made(kind, THINGS[kind]()));

export const LANTERN_GRIP = 0.21;
let lampGlass: THREE.Mesh | null = null;
export function lantern(lamp: THREE.Material) {
  const o = once('lantern', () => {
    const iron = 0x2c2f34, brass = 0xc59a45;
    const lathe = (pts: number[][], c: number) => tint(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 24), c);
    const rod = (a: number[], b: number[], r: number, c: number) => {
      const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), l = d.length();
      const g = new THREE.CylinderGeometry(r, r, l, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      return tint(g.translate(A.x + (d.x * l) / 2, A.y + (d.y * l) / 2, A.z + (d.z * l) / 2), c);
    };
    const y = LANTERN_GRIP, w = 0.066, k = 0.8;
    const body = [
      lathe([[0, 0], [0.046, 0], [0.05, 0.012], [0.038, 0.026], [0.038, 0.034], [0, 0.034]], iron),
      lathe([[0, 0.124], [0.05, 0.12], [0.05, 0.128], [0.022, 0.156], [0.017, 0.172], [0, 0.176]], iron),
      tint(new THREE.TorusGeometry(0.05, 0.003, 6, 24).rotateX(Math.PI / 2).translate(0, 0.124, 0), brass),
      ...[0, 1, 2, 3].map((i) => { const a = i * Math.PI / 2 + 0.4, x = Math.cos(a) * 0.04, z = Math.sin(a) * 0.04; return rod([x, 0.03, z], [x, 0.124, z], 0.0035, iron); }),
    ].map((g) => g.scale(k, k, k));
    const parts = [...body,
      ...[-1, 1].flatMap((s) => [rod([s * 0.037, 0.1, 0], [s * w, 0.125, 0], 0.0035, brass), rod([s * w, 0.125, 0], [s * w, y - 0.012, 0], 0.0035, brass), rod([s * w, y - 0.013, 0], [s * (w - 0.01), y, 0], 0.0035, brass)]),
      tint(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 14).rotateZ(Math.PI / 2).translate(0, y, 0), 0x6b4a2f),
      rod([-w + 0.008, y, 0], [w - 0.008, y, 0], 0.004, brass),
    ];
    const g = new THREE.Group(); g.name = 'fp.lantern';
    lampGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.029, 0.034, 0.09, 16).translate(0, 0.078, 0).scale(k, k, k));
    lampGlass.raycast = () => {};
    g.add(made('lantern.body', parts), lampGlass);
    return g;
  });
  lampGlass!.material = lamp;
  return o;
}
