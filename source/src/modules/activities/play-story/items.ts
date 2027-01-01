import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Keepsake } from '../../characters/play-story/extend.ts';
import { makeProp } from '../packs/story/props.ts';

type Part = THREE.BufferGeometry;
const paint = (g: Part, c: string): Part => {
  const n = g.index ? g.toNonIndexed() : g, col = new THREE.Color(c), k = n.attributes.position.count, a = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) a.set([col.r, col.g, col.b], i * 3);
  n.setAttribute('color', new THREE.BufferAttribute(a, 3));
  n.deleteAttribute('uv');
  return n;
};
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const cyl = (r: number, h: number, x: number, y: number, z: number, c: string, top = r, seg = 10) => paint(new THREE.CylinderGeometry(top, r, h, seg).translate(x, y, z), c);
const disc = (r: number, x: number, y: number, z: number, c: string, flat: number) => paint(new THREE.SphereGeometry(r, 16, 10).scale(1, 1, flat).translate(x, y, z), c);

const DARK = '#2b1a10', RED = '#e23b3b', CREAM = '#f6ecd8';
function canopy(): Part[] {
  const out: Part[] = [];
  for (let i = 0; i < 8; i++) {
    const c = i % 2 ? CREAM : RED, a = (i / 8) * Math.PI * 2, w = Math.PI / 4;
    out.push(paint(new THREE.CylinderGeometry(0.3, 0.56, 0.13, 2, 1, true, a, w).translate(0, -0.065, 0), c));
    out.push(paint(new THREE.CylinderGeometry(0.02, 0.3, 0.1, 2, 1, true, a, w).translate(0, 0.05, 0), c));
    out.push(inside(paint(new THREE.CylinderGeometry(0.02, 0.55, 0.21, 2, 1, true, a, w).translate(0, -0.02, 0), c)));
  }
  return out;
}
function inside(g: Part) {
  const N = g.attributes.normal.array as Float32Array;
  for (let i = 0; i < N.length; i++) N[i] = -N[i];
  for (const k of ['position', 'normal']) {
    const A = g.attributes[k].array as Float32Array;
    for (let i = 0; i < A.length; i += 9) for (let j = 0; j < 3; j++) { const t = A[i + 3 + j]; A[i + 3 + j] = A[i + 6 + j]; A[i + 6 + j] = t; }
  }
  return g;
}

const SHAPES = {
  guitar: () => [
    disc(0.19, 0, -0.1, 0, '#c7863f', 0.3), disc(0.145, 0, 0.12, 0, '#c7863f', 0.36),
    disc(0.055, 0, 0, -0.052, DARK, 0.2), box(0.13, 0.03, 0.02, 0, -0.15, -0.058, DARK),
    box(0.055, 0.46, 0.035, 0, 0.44, -0.02, '#7a4e2c'), box(0.085, 0.14, 0.03, 0, 0.72, -0.02, '#4a2e1a'),
    paint(new THREE.BoxGeometry(0.012, 0.8, 0.004).rotateX(0.03).translate(0, 0.25, -0.056), '#d8cbb0'),
  ],
  umbrella: () => [
    cyl(0.012, 0.95, 0, 0.45, 0, '#3a3d44', 0.012, 6), cyl(0.022, 0.14, 0, 0, 0, '#5a3418'),
    paint(new THREE.TorusGeometry(0.04, 0.018, 6, 10, Math.PI).rotateZ(Math.PI).translate(-0.04, -0.07, 0), '#5a3418'),
    cyl(0.012, 0.08, 0, 0.95, 0, '#3a3d44', 0.004, 6),
  ],
  canopy,
  cards: () => [-0.5, 0, 0.5].flatMap((a, i) => [
    box(0.1, 0.16, 0.008, 0, 0.1, 0, i === 1 ? '#e7b53c' : '#ffffff'), box(0.07, 0.03, 0.012, 0, 0.14, 0, '#2f6fd0'), box(0.05, 0.012, 0.012, 0, 0.1, 0, '#23304a'),
  ].map((g) => g.rotateZ(a).translate(0, 0, i * 0.012).scale(0.8, 0.8, 0.8))),
} satisfies Record<string, () => Part[]>;

const geos = new Map<string, THREE.BufferGeometry>();
function mesh(k: keyof typeof SHAPES) {
  let g = geos.get(k);
  if (!g) { g = mergeGeometries(SHAPES[k]())!; g.userData.shared = true; geos.set(k, g); }
  const m = new THREE.Mesh(g, (makeProp('cards').children[0] as THREE.Mesh).material);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export const CANOPY_Y = 0.84;

export function keepsake(kind: Keepsake): THREE.Group {
  const o = new THREE.Group();
  o.name = `story-held-${kind}`;
  o.add(mesh(kind));
  if (kind === 'umbrella') { const c = mesh('canopy'); c.name = 'canopy'; c.position.y = CANOPY_Y; o.add(c); }
  return o;
}
