import * as THREE from 'three/webgpu';
import type { HeroFix } from '../fix.ts';
import { Soup, byRevision, inscribe, join, lay, linear, meshesOf, random, crown, leaves, paintCourses, painted, put, quad, take, wall, type Face, type Plane, type V3 } from './_quadn.ts';

const green = ([r, g, b]: V3) => g > r * 1.3 && g > b * 1.8;

const grey = (k: number): V3 => [k, k, k];
function patch(s: Soup, at: Plane, l: number, r: number, b: number, t: number, o: number, k: number) {
  const p = [at(l, b, o), at(r, b, o), at(r, t, o), at(l, t, o)];
  quad(s, p, grey(k), p.map(([x, y, z]) => [(x + z) / 3.25, -y / 3.25]));
}

function brickwork(s: Soup) {
  const pier = (at: Plane, w: number) => { for (let i = 0; i < 18; i++) { const y = 7.85 + i * 0.394; patch(s, at, -w / 2, w / 2, y, y + 0.09, 0.015, 0.4); } };
  for (const side of [1, -1]) {
    for (const [z, w] of [[10.45, 0.3], [12.85, 0.6], [15.4, 0.6], [17.95, 0.6], [20.35, 0.3]]) pier(wall(-28.88, 0, z * side, -1, 0), w);
    for (const [z, w] of [[21.82, 0.6], [24.775, 1.19], [28.025, 1.19], [31.275, 1.19], [34.23, 0.6]]) pier(wall(-31.38, 0, z * side, -1, 0), w);
    pier(wall(-30.05, 0, 20.72 * side, 0, -side), 2.5);
    for (let i = 0; i < 12; i++) pier(wall(-27.96 + i * 2.62, 0, 35.33 * side, 0, side), 0.67);
    for (const x of [-30.41, 3.31]) pier(wall(x, 0, 35.33 * side, 0, side), 0.33);
  }
  const at = wall(-30.16, 0, 0, -1, 0);
  for (let i = -21; i <= 21; i++) {
    const u = i * 0.466;
    patch(s, at, u - 0.16, u + 0.16, 16.02, 16.52, 0.015, 0.38);
    patch(s, at, u - 0.08, u + 0.08, 16.52, 16.6, 0.015, 0.38);
  }
  patch(s, wall(-30.1, 0, 0, -1, 0), -10, 10, 16.6, 16.72, 0.015, 0.45);
}

async function first(scene: THREE.Object3D) {
    const blobs = new Map<THREE.Mesh, Face[]>();
    take(meshesOf(scene, /^lib_paint$/), (f) => green(f.col) && f.c[1] < 6 && ((q) => { (blobs.get(q.mesh) ?? blobs.set(q.mesh, []).get(q.mesh)!).push(q); }));
    if (blobs.size) {
      const cards = new Soup();
      let seed = 1;
      for (const faces of blobs.values()) {
        const box = new THREE.Box3(), h = new THREE.Vector3();
        for (const f of faces) for (const p of f.p) box.expandByPoint(new THREE.Vector3(...p));
        box.getSize(h).multiplyScalar(0.5);
        crown(cards, box.getCenter(new THREE.Vector3()), h, h.x > 1.3 ? 110 : 36, seed++);
      }
      put(scene, cards, await leaves('foliage_noyes', linear(0x485c2e)));
    }
    const stone = new Soup(), to = lay(stone, 3.2, (c) => c);
    const body = meshesOf(scene, /^shr_trim/).filter((m) => m.name === 'body' || m.parent?.name === 'body');
    take(body, (f) => f.c[0] < -28.7 && f.c[0] > -31 && Math.abs(f.c[2]) < 10.2 && f.hi < 7.3 && f.area > 0.5 && Math.abs(f.n[1]) < 0.2 && !(Math.abs(f.c[2]) < 2.55 && f.hi < 2.1) && !(Math.abs(f.n[2]) > 0.9 && Math.abs(f.c[2]) < 3) && to);
    if (!stone.empty) put(scene, stone, await painted('noyes_portal_stone', paintCourses({ rows: 10, per: 5, rough: 1, joint: 1.2, seed: 3 }), linear(0xd2cbbd), 0.8));

    const bricks = meshesOf(scene, /^shr_brick/), trims = meshesOf(scene, /^shr_trim/);
    if (bricks.length) { const b = new Soup(); brickwork(b); join(scene, b, bricks[0]); }
    if (trims.length) {
      const t = new Soup(), ink = grey(0.42);
      take(body, (f) => Math.abs(f.c[0] + 30.62) < 0.01 && Math.abs(f.c[2]) < 2.9 && f.lo > 7.6 && f.hi < 7.95 && (() => {}));
      inscribe(t, wall(-30.62, 8.0, 0, -1, 0), 'WILLIAM ALBERT NOYES', 4.9, 0.22, ink);
      inscribe(t, wall(-30.62, 7.68, 0, -1, 0), 'LABORATORY OF CHEMISTRY', 5.5, 0.22, ink);
      inscribe(t, wall(32.21, 2.8, 0, 1, 0), 'CHEMISTRY', 2.9, 0.3, ink);
      for (const side of [1, -1]) inscribe(t, wall(-21.41, 6.38, 35.7 * side, 0, side), 'NOYES LABORATORY', 2.7, 0.18, ink);
      join(scene, t, trims[0]);
    }
}

function islands(faces: Face[]) {
  const parent = new Map<string, string>(), key = (p: V3) => p.map((v) => Math.round(v * 50)).join();
  const root = (k: string): string => { const q = parent.get(k); if (q === undefined) { parent.set(k, k); return k; } if (q === k) return k; const r = root(q); parent.set(k, r); return r; };
  for (const f of faces) { const a = root(key(f.p[0])); for (const p of f.p.slice(1)) parent.set(root(key(p)), a); }
  const out = new Map<string, THREE.Box3>();
  for (const f of faces) { const k = root(key(f.p[0])), b = out.get(k) ?? out.set(k, new THREE.Box3()).get(k)!; for (const p of f.p) b.expandByPoint(new THREE.Vector3(...p)); }
  return [...out.values()];
}

function hedge(s: Soup, b: THREE.Box3, rnd: () => number) {
  const card = (c: V3, t: V3, u: V3, n: V3, k: number) => {
    const r = 0.4 + rnd() * 0.12, p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [0, 1, 2].map((a) => c[a] + (t[a] * i + u[a] * j) * r) as V3);
    const from = s.nor.length;
    quad(s, p, grey(k), [[0, 1], [1, 1], [1, 0], [0, 0]]);
    for (let i = from; i < s.nor.length; i += 3) { s.nor[i] = n[0]; s.nor[i + 1] = n[1]; s.nor[i + 2] = n[2]; }
  };
  for (let z = b.min.z + 0.3; z < b.max.z; z += 0.4) {
    for (const side of [-1, 1]) for (let y = b.min.y + 0.35; y < b.max.y; y += 0.4)
      card([(side < 0 ? b.min.x : b.max.x) + side * 0.06, y + (rnd() - 0.5) * 0.15, z], [0, 0, -side], [0, 1, 0], [side * 0.8, 0.6, 0], 0.7 + rnd() * 0.4);
    card([(b.min.x + b.max.x) / 2, b.max.y + 0.06, z], [1, 0, 0], [0, 0, -1], [0, 1, 0], 1.1 + rnd() * 0.3);
  }
  for (const side of [-1, 1]) for (let y = b.min.y + 0.35; y < b.max.y; y += 0.4)
    card([(b.min.x + b.max.x) / 2, y, (side < 0 ? b.min.z : b.max.z) + side * 0.06], [side, 0, 0], [0, 1, 0], [0, 0.6, side * 0.8], 0.8);
}

async function rebuilt(scene: THREE.Object3D) {
  const paints = meshesOf(scene, /^shr_sc_paint/), trims = meshesOf(scene, /^shr_sc_stone_trim/), bricks = meshesOf(scene, /^shr_sc_brick/);
  if (!paints.length || !trims.length || !bricks.length) return;

  const leafy: Face[] = [], soil: Face[] = [];
  take(paints, (f) => {
    if (f.c[0] > -30 || f.c[1] > 6) return false;
    if (green(f.col)) { leafy.push(f); return f.c[0] > -39 && (() => {}); }
    if (f.c[1] > 3.2 && f.col[0] > f.col[2] * 2 && f.col[0] < 0.3) soil.push(f);
    return false;
  });
  const cards = new Soup(), rnd = random(9);
  let seed = 1;
  for (const b of islands(leafy)) {
    const h = b.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    if (h.z > 6) hedge(cards, b, rnd); else crown(cards, b.getCenter(new THREE.Vector3()), h, 130, seed++);
  }
  for (const b of islands(soil)) {
    const from = cards.col.length;
    crown(cards, b.getCenter(new THREE.Vector3()), new THREE.Vector3(0.75, 0.4, 0.75), 60, seed++);
    for (let i = from; i < cards.col.length; i += 18) if (rnd() < 0.6) for (let j = i; j < i + 18; j += 3) { const k = cards.col[j]; cards.col[j] = k * 8; cards.col[j + 1] = k * 1.3; cards.col[j + 2] = k * 7; }
  }
  if (!cards.empty) put(scene, cards, await leaves('foliage_noyes', linear(0x485c2e)));

  const stone = new Soup(), to = lay(stone, 3.2, (c) => [c[0] * 1.08, c[1], c[2] * 0.88]);
  take(trims, (f) => f.c[0] < -28.7 && f.c[0] > -30.7 && Math.abs(f.c[2]) < 10.2 && f.hi < 7.25 && (f.area > 0.5 || f.hi > 7.1) && Math.abs(f.n[1]) < 0.2 && f.col[2] < f.col[0] * 1.08 && !(Math.abs(f.n[2]) > 0.9 && Math.abs(f.c[2]) < 3) && to);
  if (!stone.empty) put(scene, stone, await painted('noyes_portal_stone', paintCourses({ rows: 10, per: 5, rough: 1, joint: 1.2, seed: 3 }), linear(0xd2cbbd), 0.8));

  const b = new Soup(); brickwork(b); join(scene, b, bricks[0]);
  const t = new Soup(), ink = grey(0.3);
  take(trims, (f) => Math.abs(f.c[0] + 30.62) < 0.01 && Math.abs(f.c[2]) < 2.9 && f.lo > 7.6 && f.hi < 8.25 && (() => {}));
  inscribe(t, wall(-30.61, 8.0, 0, -1, 0), 'WILLIAM ALBERT NOYES', 4.9, 0.22, ink);
  inscribe(t, wall(-30.61, 7.67, 0, -1, 0), 'LABORATORY OF CHEMISTRY', 5.5, 0.22, ink);
  inscribe(t, wall(31.91, 3.05, 0, 1, 0), 'CHEMISTRY', 2.6, 0.28, ink);
  for (const side of [1, -1]) inscribe(t, wall(-21.45, 6.4, 35.66 * side, 0, side), 'NOYES LABORATORY', 2.7, 0.18, ink);
  join(scene, t, trims[0]);
}

const fix: HeroFix = byRevision({ '2026-12-29T07:13:45Z': first, '2026-12-29T10:32:49Z': rebuilt });
export default fix;
