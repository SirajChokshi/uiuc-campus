import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { joinSoups, type InsetCut } from '../../../core/insets.ts';
import { addCaster, castLists, type CastLists, type CastRun, type Runs } from '../casters.ts';
import type { MeshBuf } from '../mesh.ts';
import { isOpen, type Detail, type Model } from '../model.ts';
import type { Packed, Slice } from '../scene.ts';
import { coreSteps, type Core, type CoreSeal, type CoreVoid } from './shadow-core.ts';

const OPEN_ARCH = new Set<string>(['canopy', 'parking', 'greenhouse']);
interface Held { cores: Map<string, Core>; room: number }
const held = new WeakMap<object, Held>();
const made = new WeakMap<Detail[], Core | null>();
const STEP = 1;
let job: { of: Detail[]; steps: Generator<void, Core | null>; m: Model } | null = null;

function plan(m: Model, buf: MeshBuf, i0: number, i1: number, also: readonly CoreVoid[], ms: number) {
  if (!m.site || m.site.failed || OPEN_ARCH.has(m.arch)) return null;
  const seals: CoreSeal[] = [], voids: CoreVoid[] = [...also];
  m.detail?.forEach((d, i) => {
    const q = m.masses[i];
    if (!q || isOpen(q)) return;
    for (const h of d.hollows ?? []) voids.push({ top: h.top, rings: h.pieces.map((k) => k.pts) });
    for (const { e, runs } of d.walls) for (const r of runs) {
      if (r.own || !(r.hide > q.y0)) continue;
      const at = (s: number): XZ => [e.a[0] + e.tx * s, e.a[1] + e.tz * s];
      seals.push({ a: at(r.s0), b: at(r.s1), y0: -1e9, y1: Math.min(r.hide, q.y1) });
    }
  });
  return coreSteps(m.masses.filter((q) => !isOpen(q)), seals, buf.f, buf.c, buf.idx, i0, i1, voids, ms);
}

function advance(j: NonNullable<typeof job>) {
  let core: Core | null = null;
  try { const r = j.steps.next(); if (!r.done) return false; core = r.value; }
  catch (err) { console.warn(`buildings: no shadow core for ${j.m.id}`, err); }
  made.set(j.of, core);
  if (job === j) job = null;
  return true;
}

export function coreOf(m: Model, buf: MeshBuf, i0: number, i1: number, also: readonly CoreVoid[] = []): Core | null {
  while (job && !advance(job));
  try { return plan(m, buf, i0, i1, also, Infinity)?.next().value as Core ?? null; }
  catch (err) { console.warn(`buildings: no shadow core for ${m.id}`, err); return null; }
}

export function insetVoids(m: Model, cuts: readonly InsetCut[]): CoreVoid[] {
  return cuts.flatMap((c) => c.volumes.map((v) => ({ bottom: v.bottom < m.base + 1.5 ? -1e9 : v.bottom, top: v.top, rings: [v.polygon] })));
}

export function* keepCore(m: Model, buf: MeshBuf, i0: number, i1: number, also: readonly CoreVoid[] = []): Generator<void> {
  const of = m.detail;
  if (i1 <= i0 || !of) return;
  if (!made.has(of)) {
    yield;
    while (job && !advance(job)) yield;
    if (!made.has(of)) {
      const steps = plan(m, buf, i0, i1, also, STEP);
      if (!steps) made.set(of, null);
      else {
        const mine = (job = { of, steps, m });
        try { while (job === mine && !advance(mine)) yield; }
        finally { if (job === mine) job = null; }
      }
    }
  }
  const core = made.get(of);
  if (!core) return;
  let l = held.get(buf);
  if (!l) held.set(buf, (l = { cores: new Map(), room: 0 }));
  l.cores.set(m.id, core); l.room += core.pos.length / 3;
}

export function addCore(buf: MeshBuf, id: string, more: Core) {
  let l = held.get(buf);
  if (!l) held.set(buf, (l = { cores: new Map(), room: 0 }));
  const c = l.cores.get(id);
  l.cores.set(id, c ? joinSoups([c, more]) : more);
  l.room += more.pos.length / 3;
}

export function roomFor(buf: MeshBuf): Float32Array {
  const n = buf.nv * 10, l = held.get(buf);
  return l ? new Float32Array(n + l.room * 10).subarray(0, n) : new Float32Array(n);
}

export function packVertices(buf: MeshBuf): Float32Array {
  const n = buf.nv * 10;
  if (!held.has(buf)) return buf.f.slice(0, n);
  const f = roomFor(buf);
  f.set(buf.f.subarray(0, n));
  return f;
}

export function handCores(buf: MeshBuf, p: Packed) {
  const l = held.get(buf);
  if (l) { held.delete(buf); held.set(p, l); }
}

interface Joined { p: Packed; nv: number; ends: number[]; shift: number[] }
const joinedFor = new WeakMap<CastLists, Joined>();

function join(p: Packed, l: Map<string, Core>): Joined {
  held.delete(p);
  let nv = 0, ni = 0;
  for (const [id] of p.spans) { const c = l.get(id); if (c) { nv += c.pos.length / 3; ni += c.idx.length; } }
  const n0 = p.f.length / 10, size = (n0 + nv) * 10, idx = new Uint32Array(p.idx.length + ni);
  let f: Float32Array;
  if (p.f.byteOffset === 0 && p.f.buffer.byteLength >= size * 4) f = new Float32Array(p.f.buffer, 0, size);
  else { f = new Float32Array(size); f.set(p.f); }
  const spans: Packed['spans'] = [], ends: number[] = [0], shift: number[] = [0];
  let v = n0, n = 0, from = 0;
  for (const [id, a, b] of p.spans) {
    idx.set(p.idx.subarray(from, b), n); n += b - from; from = b;
    const start = n - (b - a), c = l.get(id);
    if (c) {
      for (let i = 0, o = v * 10; i < c.pos.length; i += 3, o += 10) { f[o] = c.pos[i]; f[o + 1] = c.pos[i + 1]; f[o + 2] = c.pos[i + 2]; }
      for (let i = 0; i < c.idx.length; i++) idx[n++] = v + c.idx[i];
      v += c.pos.length / 3;
    }
    spans.push([id, start, n]);
    ends.push(b); shift.push(n - b);
  }
  idx.set(p.idx.subarray(from), n);
  const at = (o: number) => { let j = 0; while (j + 1 < ends.length && ends[j + 1] <= o) j++; return o + shift[j]; };
  const clipped = p.clipped && { ...p.clipped, runs: p.clipped.runs.map((r) => ({ cut: r.cut, start: at(r.start), end: r.end + at(r.start) - r.start })) };
  return { p: { f, c: p.c, idx, spans, clipped }, nv, ends, shift };
}

export function* coredLists(p: Packed, skip = 0): Generator<void, CastLists> {
  const l = held.get(p)?.cores;
  if (!l) return yield* castLists(p, skip);
  const J = join(p, l);
  yield;
  const lists = yield* castLists(J.p, skip);
  joinedFor.set(lists, J);
  return lists;
}

export function coredCaster(mesh: THREE.Mesh, p: Packed, runs: Runs, skip = 0, cast?: CastRun[], lists?: CastLists): Slice[][] {
  const l = lists ? undefined : held.get(p)?.cores, J = lists ? joinedFor.get(lists) : l && join(p, l);
  if (!J) return addCaster(mesh, p, runs, skip, cast, lists);
  if (lists) joinedFor.delete(lists);
  const { ends, shift } = J, f = J.p.f;
  let k = 0;
  const cuts = runs.cuts.map((o) => { while (k + 1 < ends.length && ends[k + 1] <= o) k++; return o + shift[k]; });

  const ib = (mesh.geometry.attributes.position as THREE.InterleavedBufferAttribute).data;
  ib.array = f;
  const slices = addCaster(mesh, J.p, { cuts, b: runs.b }, skip, cast, lists);
  const own = new THREE.InterleavedBufferAttribute(ib, 3, 0);
  Object.defineProperty(own, 'count', { value: p.f.length / 10 + J.nv });
  (mesh.children[mesh.children.length - 1] as THREE.Mesh).geometry.setAttribute('position', own);
  return slices;
}
