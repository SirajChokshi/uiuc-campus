import type * as THREE from 'three';
import { aimHeadlamps } from '../carlights.ts';
import { fitCables } from '../climb/cables/flex.ts';
import type { Glows } from '../glow.ts';
import { beamShare, haloShare } from '../lightfade.ts';
import { BIT } from '../material.ts';
import { L, M as MAT, MeshBuilder, RIG, vehicleGeometry, type P3, type Rig } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import { isShare } from '../twowheel/ridefeel/share.ts';
import { litMask } from '../wreck/bike/lights.ts';

const S = 19;
export interface Lamp { at: P3; size: number; pivot: P3 | null }
export interface Lamps { head: Lamp | null; tail: Lamp | null;   pedal: boolean }

const known = new WeakMap<Model, Lamps>();
const verts = (q: Part) => {
  const b = (q.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined)?.data;
  return b && b.stride === S ? (b.array as Float32Array) : null;
};
const pedalOnly = (m: Model) => known.get(m)?.pedal ?? (!m.electric && !isShare({ model: m }));

export function findLamps(m: Model): Lamps {
  const had = known.get(m);
  if (had) return had;
  const box = () => ({ lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], pivot: null as P3 | null });
  const H = box(), T = box();
  for (const parts of new Set([m.lods[1] ?? m.lods[0], m.lods[0]])) {
    for (const q of parts ?? []) {
      const b = verts(q);
      if (!b) continue;
      for (let o = 0; o < b.length; o += S) {
        const ch = b[o + 12], B = ch === L.head ? H : ch === L.tail || ch === L.brake ? T : null;
        if (!B) continue;
        for (let i = 0; i < 3; i++) { if (b[o + i] < B.lo[i]) B.lo[i] = b[o + i]; if (b[o + i] > B.hi[i]) B.hi[i] = b[o + i]; }
        if (b[o + 18] === RIG.steer) B.pivot ??= [b[o + 15], b[o + 16], b[o + 17]];
      }
    }
    if (H.lo[0] < Infinity || T.lo[0] < Infinity) break;
  }
  const lamp = (B: ReturnType<typeof box>, front: boolean): Lamp | null => B.lo[0] > B.hi[0] ? null : {
    at: [(B.lo[0] + B.hi[0]) / 2, (B.lo[1] + B.hi[1]) / 2, front ? B.lo[2] : B.hi[2]],
    size: Math.max(B.hi[0] - B.lo[0], B.hi[1] - B.lo[1]), pivot: B.pivot,
  };
  const out = { head: lamp(H, true), tail: lamp(T, false), pedal: pedalOnly(m) };
  known.set(m, out);
  return out;
}

export function rideMask(m: Model, mask: number) {
  return mask & BIT.brake && pedalOnly(m) ? mask & ~BIT.brake : mask;
}

function midline(parts: Part[]) {
  const out: { b: Float32Array; t: number[] }[] = [];
  for (const q of parts) {
    const b = verts(q), I = q.geo.index?.array, t: number[] = [];
    if (!b || !I || q.glass) continue;
    for (let i = 0; i + 2 < I.length; i += 3) {
      const a = I[i] * S, code = b[a + 18];
      if (code !== RIG.fixed && code !== RIG.steer) continue;
      const c = I[i + 1] * S, d = I[i + 2] * S;
      if ((b[a] < -0.02 && b[c] < -0.02 && b[d] < -0.02) || (b[a] > 0.02 && b[c] > 0.02 && b[d] > 0.02)) continue;
      t.push(a, c, d);
    }
    out.push({ b, t });
  }
  return out;
}

function surface(mid: ReturnType<typeof midline>, x: number, y: number, dir: number) {
  let best: { z: number; rig: Rig } | null = null;
  for (const { b, t: T } of mid) for (let i = 0; i < T.length; i += 3) {
    const a = T[i], c = T[i + 1], d = T[i + 2];
    const ay = b[a + 1] - y, cy = b[c + 1] - y, dy = b[d + 1] - y;
    if ((ay < 0 && cy < 0 && dy < 0) || (ay > 0 && cy > 0 && dy > 0)) continue;
    const ax = b[a] - x, cx = b[c] - x, dx = b[d] - x;
    const u = ax * cy - ay * cx, v = cx * dy - cy * dx, w = dx * ay - dy * ax, t = u + v + w;
    if (Math.abs(t) < 1e-10 || ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0))) continue;
    const z = (b[d + 2] * u + b[a + 2] * v + b[c + 2] * w) / t;
    if (!best || z * dir > best.z * dir) best = { z, rig: [b[a + 15], b[a + 16], b[a + 17], b[a + 18]] };
  }
  return best;
}

function mount(parts: ReturnType<typeof midline>, prefer: number, lo: number, hi: number, dir: number, ok: (z: number) => boolean) {
  const hits: { x: number; y: number; z: number; rig: Rig }[] = [];
  for (let y = lo; y <= hi; y += 0.015) for (const x of [0, 0.012, -0.012]) {
    const s = surface(parts, x, y, dir);
    if (s && ok(s.z)) { hits.push({ x, y, ...s }); break; }
  }
  if (!hits.length) return null;
  const near = (l: typeof hits) => l.reduce((a, b) => (Math.abs(b.y - prefer) < Math.abs(a.y - prefer) ? b : a));
  const first = near(hits), out = Math.max(...hits.map((h) => h.z * dir));
  return out - first.z * dir > 0.12 ? near(hits.filter((h) => out - h.z * dir < 0.03)) : first;
}

function extend(parts: Part[], add: MeshBuilder): Part[] {
  const extra = add.build(), eb = verts({ geo: extra, skin: null })!, ei = extra.index!.array;
  const i = parts.findIndex((q) => !q.skin && !q.glass && verts(q) && q.geo.index);
  if (i < 0) return [...parts, { geo: extra, skin: null }];
  const g = parts[i].geo, b = verts(parts[i])!, I = g.index!.array, n = b.length / S;
  const buf = new Float32Array(b.length + eb.length);
  buf.set(b); buf.set(eb, b.length);
  const idx = buf.length / S > 65535 ? new Uint32Array(I.length + ei.length) : new Uint16Array(I.length + ei.length);
  idx.set(I);
  for (let k = 0; k < ei.length; k++) idx[I.length + k] = ei[k] + n;
  const out = parts.slice();
  out[i] = { ...parts[i], geo: vehicleGeometry(buf, idx) };
  return out;
}

export function fitLamps(m: Model, motor: boolean) {
  lampsOn(m, motor);
  fitCables(m);
  return m;
}

function lampsOn(m: Model, motor: boolean) {
  const had = findLamps(m);
  had.pedal = !motor;
  if (had.head || had.tail) return m;
  const parts = m.lods[1] ?? m.lods[0], front = m.wheels.find((w) => w.front), rear = m.wheels.find((w) => !w.front);
  if (!parts || !front || !rear) return m;
  const top = Math.max(front.y, rear.y) + m.wheelR + 0.05, bar = m.fit ? m.fit.hand[1] + m.surface[1] : 1.02, seat = m.surface[1];
  const mid = midline(parts);
  const f = mount(mid, bar - 0.1, top, Math.max(top + 0.1, bar), -1, (z) => z < front.z + 0.5);
  const r = mount(mid, seat - 0.16, top - 0.04, Math.max(top + 0.05, seat - 0.1), 1, (z) => z > 0);
  if (!f || !r) return m;
  const add = new MeshBuilder(1);
  add.rig = f.rig;
  add.tube([[f.x, f.y, f.z + 0.015], [f.x, f.y, f.z - 0.05]], 0.02, MAT.black, 12);
  add.tube([[f.x, f.y, f.z - 0.045], [f.x, f.y, f.z - 0.056]], 0.017, MAT.head, 12);
  add.rig = r.rig;
  add.box(r.x, r.y, r.z + 0.008, 0.045, 0.04, 0.04, MAT.black);
  add.box(r.x, r.y, r.z + 0.03, 0.038, 0.03, 0.01, MAT.tail);
  const done = new Map<Part[], Part[]>();
  const fit = (p: Part[]) => { let o = done.get(p); if (!o) done.set(p, (o = extend(p, add))); return o; };
  m.lods = [fit(m.lods[0]), fit(m.lods[1]), m.lods[2]];
  if (m.stream) {
    const load = m.stream.load;
    m.stream.load = async () => { const p = await load(); return p && extend(p, add); };
  }
  known.delete(m);
  findLamps(m).pedal = !motor;
  return m;
}

function place(p: THREE.Vector3, l: Lamp, off: number, steer: number, rake: number) {
  p.set(l.at[0], l.at[1], l.at[2] + off);
  if (!l.pivot || !steer) return p;
  const [ox, oy, oz] = l.pivot, x = p.x - ox, y = p.y - oy, z = p.z - oz;
  const c = Math.cos(steer), s = Math.sin(steer), ky = Math.cos(rake), kz = Math.sin(rake), k = (ky * y + kz * z) * (1 - c);
  return p.set(ox + x * c + (ky * z - kz * y) * s, oy + y * c + kz * x * s + ky * k, oz + z * c - ky * x * s + kz * k);
}

export function rideLamps(g: Glows, spot: THREE.SpotLight, v: { model: Model; steer: number }, body: THREE.Matrix4, base: THREE.Matrix4,
  cam: THREE.Quaternion, p: THREE.Vector3, mask: number, facing: number, night: number, dist: number, mine: boolean, beam?: (nose: number, gain: number) => void) {
  const m = v.model, { head, tail, pedal } = findLamps(m);
  mask = litMask(v, mask);
  const away = Math.min(1, Math.max(0, (dist - 6) / 30));
  if (head && mask & BIT.head) {
    const gain = night * (mine ? 0.6 : 1) * beamShare(night, dist);
    if (gain > 0 && !(mine && spot.userData.shaped)) beam?.(-head.at[2], gain);
    if (mine && night > 0.2) aimHeadlamps(spot, m, base, night, true);
    if (facing > 0.1) {
      const a = facing * facing * (0.1 + 0.6 * night) * (0.7 + 0.3 * away) * haloShare(facing), r = Math.max(0.16, head.size * 1.8) + 0.2 * away + dist * 0.006;
      g.flare(place(p, head, -0.03, v.steer, m.rake).applyMatrix4(body), cam, r, a, a * 0.95, a * 0.85);
    }
  }
  const brake = !pedal && !!(mask & BIT.brake);
  if (tail && (brake || mask & BIT.tail) && facing < -0.1) {
    const a = -facing * (brake ? 0.8 : 0.35) * Math.max(night, 0.4) * (0.8 + 0.2 * away) * haloShare(-facing), r = Math.max(0.14, tail.size * 1.6) + (brake ? 0.05 : 0) + 0.15 * away + dist * 0.005;
    g.flare(place(p, tail, 0.03, v.steer, m.rake).applyMatrix4(body), cam, r, a, 0.03 * a, 0.02 * a);
  }
}
