
import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Drawn, Exterior } from './walkin-shells-door.ts';
import { CLEAR, HUNG, PANE, SOLID, Soup, gather, median, readable, worldOf, type Axes, type Kind } from './walkin-portal-scan.ts';

const GLASS = 8, WOOD = 9, FACADE = 13, CURTAIN = 14, FOLIAGE = 17, GLAZED = 18;
const GLASSY = /glass|glaz|window|(^|_)panes?(_|$|\d)/i, DOORISH = /door|wood|oak|walnut|mahogany|timber/i;
const SKIP = /shadow|caster|proxy|collid|collision|occluder|decal|grime|stain|puddle|halo|glow|foliage|leaves|plant|flower|ivy|neon|sign/i;

const surface = (g: THREE.BufferGeometry) => { const s = g.attributes.srf; return s?.itemSize === 4 && g.attributes.color && g.index ? s : null; };

function kindOf(m: THREE.Mesh): Kind | null {
  const mat = m.material as THREE.MeshPhysicalMaterial, n = `${mat.name} ${m.name}`;
  if (SKIP.test(n) || (m as THREE.InstancedMesh).isInstancedMesh) return null;
  if (surface(m.geometry)) return SOLID;
  if (mat.transparent || mat.transmission > 0) return GLASSY.test(n) ? CLEAR : null;
  if (mat.alphaTest > 0 || mat.alphaHash) return null;
  return GLASSY.test(n) || DOORISH.test(n) ? PANE : SOLID;
}

function meshes(o: THREE.Object3D, out: THREE.Mesh[] = []) {
  if (!o.visible) return out;
  if (readable(o)) out.push(o);
  for (const c of o.children) meshes(c, out);
  return out;
}

export function drawnModel(ctx: Pick<Ctx, 'scene'>, X: Exterior): THREE.Object3D | null {
  if (X.hero) return X.hero.object && X.hero.lod >= 0 && X.hero.lod <= 1 && X.hero.object.parent?.visible !== false ? X.hero.object : null;
  if (!X.mark || X.mark.lod < 0 || X.mark.lod > 1) return null;
  const root = ctx.scene?.children.find((c) => c.name === 'landmarks');
  const g = root?.children.find((c) => c.name === `landmark:${X.mark!.key}`);
  return g?.visible ? g : null;
}

const CELL = 0.1, HALF = 3, COLS = 60, ROWS = 30, Y0 = 0.1, BEHIND = 3, AHEAD = 2.5;

export interface Relief { z: Float32Array; leaf: Uint8Array }

export function reliefOf(soup: Soup, leaf: (t: number) => boolean | null, lo = -BEHIND, hi = AHEAD): Relief {
  const R: Relief = { z: new Float32Array(COLS * ROWS).fill(-Infinity), leaf: new Uint8Array(COLS * ROWS) }, T = soup.t;
  for (let t = 0; t < soup.n; t++) {
    if (soup.face[t] === -1) continue;
    const k = leaf(t);
    if (k === null) continue;
    const o = t * 9, x0 = (T[o + 1] + HALF) / CELL - 0.5, y0 = (T[o + 2] - Y0) / CELL - 0.5, x1 = (T[o + 4] + HALF) / CELL - 0.5, y1 = (T[o + 5] - Y0) / CELL - 0.5, x2 = (T[o + 7] + HALF) / CELL - 0.5, y2 = (T[o + 8] - Y0) / CELL - 0.5;
    const i0 = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), i1 = Math.min(COLS - 1, Math.floor(Math.max(x0, x1, x2)));
    if (i0 > i1) continue;
    const j0 = Math.max(0, Math.ceil(Math.min(y0, y1, y2))), j1 = Math.min(ROWS - 1, Math.floor(Math.max(y0, y1, y2)));
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (j0 > j1 || Math.abs(det) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = ((i - x0) * (y2 - y0) - (x2 - x0) * (j - y0)) / det, v = ((x1 - x0) * (j - y0) - (i - x0) * (y1 - y0)) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const a = T[o] + u * (T[o + 3] - T[o]) + v * (T[o + 6] - T[o]), c = j * COLS + i;
      if (a < lo || a > hi || a <= R.z[c]) continue;
      R.z[c] = a; R.leaf[c] = k ? 1 : 0;
    }
  }
  return R;
}

const row = (y: number) => Math.max(0, Math.min(ROWS - 1, Math.floor((y - Y0) / CELL)));
const mid = (i: number) => (i + 0.5) * CELL - HALF;

export interface Seen { s: number; a: number; width?: number; framed: boolean }

export function readDoor(R: Relief, width: number): Seen | null {
  const col: number[] = [], leafy: boolean[] = [];
  for (let i = 0; i < COLS; i++) {
    const a: number[] = [];
    let n = 0;
    for (let j = row(0.9); j <= row(1.8); j++) { const c = j * COLS + i; if (R.z[c] > -Infinity) { a.push(R.z[c]); n += R.leaf[c]; } }
    col.push(a.length > 3 ? median(a) : -Infinity); leafy.push(a.length > 3 && n > a.length * 0.5);
  }
  const c0 = COLS / 2, around = col.slice(c0 - 5, c0 + 5).filter((z) => z > -Infinity), here = around.length > 3 ? median(around) : NaN;
  const grounded = (a: number, b: number, z: number, leaf: boolean) => {
    let n = 0, all = 0;
    for (let i = a + 1; i < b; i++) for (const y of [0.45, 0.6]) { const c = row(y) * COLS + i; all++; if (Math.abs(R.z[c] - z) < 0.3 && (!leaf || R.leaf[c] || y < 0.5)) n++; }
    return all > 0 && n > all * 0.5;
  };
  let best: Seen | null = null, low = Infinity;
  const weigh = (a: number, b: number, z: number, bonus: number) => {
    const w = (b - a + 1) * CELL, s = (mid(a) + mid(b)) / 2;
    if (w < 0.8 || w > Math.max(3, width + 1) || a < 2 || b > COLS - 3 || Math.abs(s) > Math.max(1.3, w / 2)) return;
    if (here === here && z > here + 0.6) return;
    const cost = Math.abs(s) + Math.abs(w - Math.min(width, 3)) * 0.3 - bonus;
    if (cost < low) { low = cost; best = { s, a: z, width: w, framed: true }; }
  };
  const grow = (i: number, d: number, ok: (k: number) => boolean) => { for (;;) { let n = 1; while (n <= 2 && !ok(i + d * n)) n++; const k = i + d * n; if (k < 0 || k >= COLS || !ok(k)) return i; i = k; } };
  for (let i = 8; i < COLS - 8; i++) {
    const z = col[i];
    if (!(z > -Infinity)) continue;
    if (leafy[i] && !(leafy[i - 1] && Math.abs(col[i - 1] - z) < 0.25)) {
      const b = grow(i, 1, (k) => k < COLS && leafy[k] && Math.abs(col[k] - z) < 0.25);
      if (grounded(i, b, z, true)) weigh(i, b, z, 0.4);
    }
    if (i % 2) continue;
    const open = (k: number) => k >= 0 && k < COLS && col[k] <= z + 0.1 && col[k] > z - 0.6;
    const a = grow(i, -1, open), b = grow(i, 1, open);
    if (col[a - 1] > z + 0.07 && col[b + 1] > z + 0.07 && grounded(a, b, z, false)) weigh(a, b, z, 0);
  }
  return best ?? (here === here ? { s: 0, a: here, framed: false } : null);
}

export function* seeDoor(model: THREE.Object3D, d: Drawn, y: number, wall?: number): Generator<void, Drawn | null> {
  const f: Axes = { x: d.x, y, z: d.z, nx: d.nx, nz: d.nz };
  const lo = wall === undefined ? -BEHIND : wall - 0.9, hi = wall === undefined ? AHEAD : wall + 0.6;
  const soup = yield* gather(meshes(model), f, { a0: lo, a1: hi, s0: -HALF, s1: HALF, y0: Y0, y1: Y0 + ROWS * CELL }, kindOf, new Soup());
  if (!soup.n) return null;
  yield;
  const R = reliefOf(soup, (t) => {
    const g = soup.meshes[soup.src[t]].geometry, S = surface(g);
    if (!S) return soup.kind[t] === HUNG ? null : soup.kind[t] !== SOLID;
    const k = Math.round(S.getX(g.index!.getX(soup.at[t])));
    return k === FOLIAGE || k === FACADE ? null : k === GLASS || k === WOOD || k === GLAZED || k === CURTAIN;
  }, lo, hi);
  yield;
  const q = readDoor(R, d.width);
  if (!q) return null;
  const s = q.framed && d.source === 'record' ? q.s : q.framed && Math.abs(q.s) < 0.6 ? q.s : 0, p = worldOf(f, q.a, s, 0);
  return { ...d, x: p.x, z: p.z, width: q.framed && q.width ? q.width : d.width, source: q.framed ? 'seen' : d.source };
}
