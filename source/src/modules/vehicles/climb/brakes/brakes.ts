
import type { InterleavedBufferAttribute } from 'three';
import { STRIDE } from '../../compiled.ts';
import { settled } from '../../drive-load/away.ts';
import { FINISH, FINISH_STEP } from '../../finish.ts';
import { RIG } from '../../mesh.ts';
import type { Model, Part, WheelSlot } from '../../model.ts';
import { refit } from '../../packed.ts';
import { authoredOf, surfaceIndex } from '../../wreck/authored/index.ts';

const CARS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'sports', 'police']);
const done = new WeakSet<Part[]>();

interface Rim { slot: WheelSlot; x0: number; x1: number; r: number; y0: number; y1: number }
interface Piece { verts: number[]; y0: number; y1: number; z0: number; z1: number; out: boolean }

const dataOf = (p: Part) => (p.geo.attributes.position as InterleavedBufferAttribute | undefined)?.data;
const bufOf = (p: Part) => dataOf(p)!.array as Float32Array;
const usable = (p: Part) => !p.glass && !!p.geo.index && dataOf(p)?.stride === STRIDE;
const fixed = (b: Float32Array, o: number) => b[o + 18] === RIG.fixed && b[o + 16] === 0 && b[o + 12] % FINISH_STEP < 0.5 && b[o + 11] < 1.5 && Math.floor(b[o + 12] / FINISH_STEP) !== FINISH.cabin;

function rimsOf(parts: Part[], wheels: readonly WheelSlot[]): Rim[] {
  const rims = wheels.map((slot): Rim => ({ slot, x0: Infinity, x1: -Infinity, r: 0, y0: Infinity, y1: -Infinity }));
  for (const p of parts) {
    if (!usable(p)) continue;
    const b = bufOf(p);
    for (let o = 0; o < b.length; o += STRIDE) {
      const code = b[o + 18];
      if (code !== RIG.roll && code !== RIG.steerRoll) continue;
      const q = rims.find((w) => Math.abs(w.slot.x - b[o + 15]) < 0.02 && Math.abs(w.slot.z - b[o + 17]) < 0.02);
      if (!q) continue;
        q.x0 = Math.min(q.x0, b[o]); q.x1 = Math.max(q.x1, b[o]);
      q.y0 = Math.min(q.y0, b[o + 1]); q.y1 = Math.max(q.y1, b[o + 1]);
    }
  }
  for (const q of rims) q.r = (q.y1 - q.y0) / 2;
  return rims.filter((q) => q.r > 0.15);
}

export function rigLevel(parts: Part[], wheels: readonly WheelSlot[]): number {
  if (done.has(parts)) return 0;
  done.add(parts);
  const rims = rimsOf(parts, wheels);
  if (!rims.length) return 0;
  const inside = (x: number, y: number, z: number) => {
    for (let i = 0; i < rims.length; i++) {
      const q = rims[i], dy = y - q.slot.y, dz = z - q.slot.z;
      if (x > q.x0 - 0.005 && x < q.x1 + 0.005 && dy * dy + dz * dz < 0.72 * q.r * q.r) return i;
    }
    return -1;
  };
  const authored = authoredOf(parts);
  const carried = parts.map((p) => new Uint8Array(usable(p) ? bufOf(p).length / STRIDE : 0));
  if (authored) {
    const of = new Map(parts.map((p, k) => [surfaceIndex(p), carried[k]]));
    for (const a of Object.values(authored.parts)) for (const s of a?.spans ?? []) of.get(s.part)?.fill(1, s.start, s.start + s.count);
  }

  const ids = parts.map(() => new Int32Array(0));
  const weld = new Map<string, number>(), parent: number[] = [], rimOf: number[] = [], refs: number[][] = [];
  const find = (i: number): number => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const join = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) parent[a] = b; };
  parts.forEach((p, k) => {
    if (!usable(p)) return;
    const b = bufOf(p), n = b.length / STRIDE;
    ids[k] = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE;
      if (carried[k][i] || !fixed(b, o)) continue;
      const r = inside(b[o], b[o + 1], b[o + 2]);
      if (r < 0) continue;
      const key = `${Math.round(b[o] * 2000)},${Math.round(b[o + 1] * 2000)},${Math.round(b[o + 2] * 2000)}`;
      let w = weld.get(key);
      if (w === undefined) { weld.set(key, (w = parent.length)); parent.push(w); rimOf.push(r); refs.push([]); }
      ids[k][i] = w;
      refs[w].push(k, i);
    }
  });
  if (!parent.length) return 0;
  const leaks = new Uint8Array(parent.length);
  parts.forEach((p, k) => {
    if (!usable(p)) return;
    const I = p.geo.index!.array, id = ids[k];
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = id[I[t]], b = id[I[t + 1]], c = id[I[t + 2]];
      if (a < 0 && b < 0 && c < 0) continue;
      if (a >= 0 && b >= 0 && c >= 0 && rimOf[a] === rimOf[b] && rimOf[a] === rimOf[c]) { join(a, b); join(a, c); continue; }
      for (const v of [a, b, c]) if (v >= 0) leaks[v] = 1;
    }
  });
  const pieces = new Map<number, Piece & { rim: number }>();
  for (let w = 0; w < parent.length; w++) {
    const root = find(w), rim = rimOf[w];
    let q = pieces.get(root);
    if (!q) pieces.set(root, (q = { rim, verts: [], y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity, out: false }));
    const b = bufOf(parts[refs[w][0]]), o = refs[w][1] * STRIDE;
    q.verts.push(w);
    q.y0 = Math.min(q.y0, b[o + 1]); q.y1 = Math.max(q.y1, b[o + 1]);
    q.z0 = Math.min(q.z0, b[o + 2]); q.z1 = Math.max(q.z1, b[o + 2]);
    if (leaks[w]) q.out = true;
  }
  let moved = 0;
  for (const q of pieces.values()) {
    if (q.out || q.verts.length < 3) continue;
    const s = rims[q.rim].slot, h = q.y1 - q.y0, l = q.z1 - q.z0;
    const disc = Math.hypot((q.y0 + q.y1) / 2 - s.y, (q.z0 + q.z1) / 2 - s.z) < 0.03 && Math.abs(h - l) < 0.04 && h > 0.05;
    const code = disc ? (s.front ? RIG.steerRoll : RIG.roll) : s.front ? RIG.steer : RIG.fixed;
    if (code === RIG.fixed) continue;
    for (const w of q.verts) for (let j = 0; j < refs[w].length; j += 2) {
      const b = bufOf(parts[refs[w][j]]), o = refs[w][j + 1] * STRIDE;
      b[o + 15] = s.x; b[o + 16] = s.y; b[o + 17] = s.z; b[o + 18] = code;
      moved++;
    }
  }
  if (moved) for (const p of parts) if (usable(p)) refit(p.geo);
  return moved;
}

export function rigBrakes(m: Model, role: string) {
  if (!CARS.has(role) || m.spec.two || m.trailer || m.wheels.length < 4) return;
  for (const l of m.lods.slice(0, 2)) if (l !== m.lods[2]) rigLevel(l, m.wheels);
  if (m.stream) {
    const load = m.stream.load;
    m.stream.load = async () => {
      const p = await load();
      if (p) { await settled(p); rigLevel(p, m.wheels); }
      return p;
    };
  }
}
