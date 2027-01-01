import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroSpec } from '../../interiors/hero-spec.ts';
import { fairAt, fairPlaces, fairSpot, hasFair, placeFair, WCS_FAIR } from './wcs-stand.ts';

const PURPLE = '#5b2a86', DEEP = '#3b1a5c', GOLD = '#f6b93b', CREAM = '#fbf7ef', STEEL = '#8d939b', INK = '#23232b', TEAL = '#2fa7a0';
const FONT = 'Arial, Helvetica, sans-serif';
const BACK = WCS_FAIR.back - 0.04, SIGN = [2, 0.72, 2.32] as const;

const paint = (g: THREE.BufferGeometry, c: string) => {
  const n = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), k = n.attributes.position.count, a = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) a.set([col.r, col.g, col.b], i * 3);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (r: number, h: number, x: number, y: number, z: number, c: string, seg = 12) => paint(new THREE.CylinderGeometry(r, r, h, seg).translate(x, y, z), c);

function frame() {
  const [w, h, d] = WCS_FAIR.table, [sw, sh, sy] = SIGN;
  const parts = [
    box(w, 0.04, d, 0, h - 0.02, 0, CREAM),
    box(w, h - 0.06, 0.02, 0, (h - 0.04) / 2, -d / 2 + 0.01, PURPLE),
    box(w, 0.05, 0.025, 0, 0.08, -d / 2 + 0.005, GOLD),
    box(0.02, h - 0.06, d, -w / 2 + 0.01, (h - 0.04) / 2, 0, DEEP),
    box(0.02, h - 0.06, d, w / 2 - 0.01, (h - 0.04) / 2, 0, DEEP),
    box(0.34, 0.02, 0.23, -0.52, h + 0.01, 0.08, STEEL),
    paint(new THREE.BoxGeometry(0.34, 0.22, 0.015).rotateX(-0.2).translate(-0.52, h + 0.12, -0.05), STEEL),
    box(0.23, 0.015, 0.3, -0.08, h + 0.008, -0.04, '#8a5a35'),
    box(0.19, 0.01, 0.25, -0.08, h + 0.02, -0.04, '#ffffff'),
    box(0.012, 0.012, 0.14, 0.08, h + 0.006, -0.05, INK),
    box(0.21, 0.04, 0.28, 0.32, h + 0.02, 0, GOLD),
    box(0.2, 0.01, 0.27, 0.32, h + 0.045, 0, '#ffffff'),
    cyl(0.1, 0.06, 0.64, h + 0.03, -0.06, TEAL),
    cyl(0.04, 0.01, 0.62, h + 0.065, -0.07, GOLD),
    cyl(0.04, 0.01, 0.67, h + 0.07, -0.03, PURPLE),
    box(sw - 0.1, sy - sh / 2, 0.03, 0, (sy - sh / 2) / 2, BACK, DEEP),
    box(sw + 0.06, sh + 0.06, 0.05, 0, sy, BACK, GOLD),
    cyl(0.02, sy + sh / 2, -sw / 2 - 0.03, (sy + sh / 2) / 2, BACK, STEEL, 8),
    cyl(0.02, sy + sh / 2, sw / 2 + 0.03, (sy + sh / 2) / 2, BACK, STEEL, 8),
    box(0.06, 0.03, 0.3, -sw / 2 - 0.03, 0.015, BACK, STEEL),
    box(0.06, 0.03, 0.3, sw / 2 + 0.03, 0.015, BACK, STEEL),
  ];
  return mergeGeometries(parts)!;
}

function line(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, size: number, color: string) {
  g.font = `800 ${size}px ${FONT}`;
  const m = g.measureText(text).width;
  if (m > w) g.font = `800 ${Math.floor((size * w) / m)}px ${FONT}`;
  g.fillStyle = color;
  g.fillText(text, x, y);
}

export function drawSign(g: CanvasRenderingContext2D, w: number, h: number) {
  const words = ['Women in', 'Computer Science'];
  g.fillStyle = PURPLE; g.fillRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  line(g, words[0], w / 2, h * 0.3, w * 0.92, Math.round(h * 0.42), '#ffffff');
  line(g, words[1], w / 2, h * 0.72, w * 0.94, Math.round(h * 0.42), '#ffffff');
  return words.join(' ');
}

function drawSkirt(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = PURPLE; g.fillRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  line(g, 'WCS', w / 2, h * 0.4, w * 0.8, Math.round(h * 0.55), GOLD);
  line(g, 'Join us today!', w / 2, h * 0.8, w * 0.8, Math.round(h * 0.2), '#ffffff');
}

function drawBack(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = DEEP; g.fillRect(0, 0, w, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  line(g, '</>', w / 2, h * 0.12, w * 0.3, Math.round(h * 0.12), GOLD);
  g.fillStyle = TEAL; g.fillRect(w * 0.05, h * 0.22, w * 0.9, 8);
  g.fillStyle = GOLD; g.fillRect(w * 0.05, h * 0.5, w * 0.9, 6);
}

function sheet(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => unknown) {
  const c = typeof document === 'undefined' ? null : document.createElement('canvas'), g = c?.getContext('2d');
  if (!c || !g) return null;
  c.width = w; c.height = h;
  const said = draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { mat: new THREE.MeshStandardNodeMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.55, roughness: 0.8 }), said };
}

let made: THREE.Group | null = null;
function build() {
  const root = new THREE.Group(), [w, h, d] = WCS_FAIR.table, [sw, sh, sy] = SIGN;
  root.name = WCS_FAIR.object;
  const body = new THREE.Mesh(frame(), new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.05 }));
  body.name = 'wcs-fair-table';
  body.receiveShadow = true;
  root.add(body);
  const sign = sheet(1024, 368, drawSign);
  if (sign) {
    const geo = mergeGeometries([
      new THREE.PlaneGeometry(sw, sh).rotateY(Math.PI).translate(0, sy, BACK - 0.03),
      new THREE.PlaneGeometry(sw, sh).translate(0, sy, BACK + 0.03),
    ])!;
    const m = new THREE.Mesh(geo, sign.mat);
    m.name = 'wcs-fair-sign';
    m.userData.text = sign.said;
    root.add(m);
  }
  const skirt = sheet(768, 280, drawSkirt);
  if (skirt) root.add(new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, 0.58).rotateY(Math.PI).translate(0, h - 0.36, -d / 2 - 0.006), skirt.mat));
  const back = sheet(512, 512, drawBack);
  if (back) root.add(new THREE.Mesh(new THREE.PlaneGeometry(sw - 0.12, sy - sh / 2 - 0.04).rotateY(Math.PI).translate(0, (sy - sh / 2) / 2, BACK - 0.02), back.mat));
  root.userData.room = WCS_FAIR.room;
  return root;
}

function clear(ctx: Ctx, f: ReturnType<typeof fairSpot>) {
  const ph = ctx.physics;
  if (!ph?.raycast) return true;
  const mask = GROUP.static | GROUP.prop, down = { x: 0, y: -1, z: 0 };
  const floor = ph.raycast({ x: f.x, y: f.y + 1.5, z: f.z }, down, 2, mask | GROUP.ground);
  if (!floor) return true;
  for (const side of [-1.05, -0.5, 0, 0.5, 1.05]) for (const out of [-1.05, -0.6, 0, 0.4, 1]) {
    const [x, z] = fairAt(side, out, f);
    const hit = ph.raycast({ x, y: f.y + 2.2, z }, down, 2.1, mask);
    if (hit && hit.point.y > f.y + 0.15) return false;
  }
  const [ax, az] = fairAt(-1.05, -0.5), [bx, bz] = fairAt(1.05, -0.5);
  return !ph.raycast({ x: ax, y: f.y + 1, z: az }, { x: (bx - ax) / 2.1, y: 0, z: (bz - az) / 2.1 }, 2.1, mask);
}

export function settleFair(ctx: Ctx, spec: HeroSpec) {
  if (!hasFair(spec)) return false;
  const now = fairSpot();
  if (clear(ctx, now)) return false;
  const f = fairPlaces(spec).find((q) => clear(ctx, q));
  if (!f) return false;
  placeFair(spec, f.k);
  return true;
}

export function showFair(ctx: Ctx, spec: HeroSpec): () => void {
  if (!hasFair(spec) || !ctx.scene) return () => {};
  const o = (made ??= build()), f = fairSpot(), [w, h, d] = WCS_FAIR.table;
  o.position.set(f.x, f.y, f.z);
  o.rotation.set(0, f.yaw, 0);
  o.updateMatrixWorld(true);
  ctx.scene.add(o);
  const [bx, bz] = fairAt(0, -BACK), tag = { kind: 'interior_prop' };
  const cols = ctx.physics?.addBox ? [
    ctx.physics.addBox({ x: f.x, y: f.y + h / 2, z: f.z }, { x: w, y: h, z: d }, f.yaw, tag),
    ctx.physics.addBox({ x: bx, y: f.y + 1.2, z: bz }, { x: SIGN[0], y: 2.4, z: 0.06 }, f.yaw, tag),
  ] : [];
  return () => {
    o.removeFromParent();
    for (const c of cols) ctx.physics.remove(c);
  };
}
