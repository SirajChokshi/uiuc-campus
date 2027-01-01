
import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { Events } from '../../../core/events.ts';
import { Interactions } from '../../../core/interactions.ts';
import { resolveUri } from '../../../core/packs.ts';
import { Physics, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { cutsFor } from '../hero-parts-plan.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { Hero, Load } from '../hero.ts';
import { inCab, readStops, unblock, type Stop } from '../int-interiors/elevator-ride.ts';
import { checkLifts, droppedStops, type Lifts, type Running } from './jumpcheck-lifts.ts';
import { Rig, type Around, type Attempt, type Outcome, type Solid } from './jumpcheck-rig.ts';
import { checkJumps, type Finding, type Report } from './jumpcheck.ts';

export interface Review extends Report {
  origin: [number, number, number];
  lifts: Lifts;
  notes: string[];
}
type Mesh = { v: Float32Array; i: Uint32Array };
type Peek = { e: AssetEntry; got: Load | null };
type Doc = {
  buffers?: { uri?: string }[]; materials?: unknown; textures?: unknown; images?: unknown; samplers?: unknown; animations?: unknown;
  extensionsUsed?: string[]; extensionsRequired?: string[];
  nodes?: { name?: string; mesh?: number; children?: number[] }[];
  meshes?: { primitives: { material?: number; attributes: Record<string, number>; targets?: unknown }[] }[];
};

const peek = (h: Hero) => h as unknown as Peek;
const bytes = async (A: Assets, path: string) => { const r = await A.fetch(path); return r.ok ? r.arrayBuffer() : null; };

export function soupOf(root: THREE.Object3D, [ox, oy, oz]: number[]): Mesh {
  root.updateMatrixWorld(true);
  const v: number[] = [], idx: number[] = [], p = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh, pos = m.isMesh && m.geometry.attributes.position, ix = m.isMesh ? m.geometry.index : null;
    if (!pos) return;
    for (let k = 0, n = m.isInstancedMesh ? m.count : 1; k < n; k++) {
      if (m.isInstancedMesh) { m.getMatrixAt(k, I); M.multiplyMatrices(m.matrixWorld, I); } else M.copy(m.matrixWorld);
      const base = v.length / 3;
      for (let j = 0; j < pos.count; j++) { p.fromBufferAttribute(pos, j).applyMatrix4(M); v.push(p.x + ox, p.y + oy, p.z + oz); }
      for (let j = 0, t = ix ? ix.count : pos.count; j + 2 < t; j += 3) {
        const a = base + (ix ? ix.getX(j) : j), b = base + (ix ? ix.getX(j + 1) : j), c = base + (ix ? ix.getX(j + 2) : j + 2);
        if (a !== b && b !== c && a !== c) idx.push(a, b, c);
      }
    }
  });
  return { v: new Float32Array(v), i: new Uint32Array(idx) };
}

async function bareModel(A: Assets, path: string, only?: Set<string>): Promise<THREE.Object3D | null> {
  const data = await bytes(A, path);
  if (!data) return null;
  const head = new DataView(data), text = new TextDecoder();
  let doc: Doc, bin: ArrayBuffer | null = null;
  if (data.byteLength >= 20 && head.getUint32(0, true) === 0x46546c67) {
    const len = head.getUint32(12, true), at = 20 + len;
    doc = JSON.parse(text.decode(new Uint8Array(data, 20, len)));
    if (at + 8 <= data.byteLength) bin = data.slice(at + 8, at + 8 + head.getUint32(at, true));
  } else doc = JSON.parse(text.decode(data));
  if (doc.extensionsRequired?.some((x) => /draco|meshopt/i.test(x))) return null;
  delete doc.materials; delete doc.textures; delete doc.images; delete doc.samplers; delete doc.animations;
  const keep = (x: string) => x === 'EXT_mesh_gpu_instancing' || x === 'KHR_mesh_quantization';
  doc.extensionsUsed = doc.extensionsUsed?.filter(keep); doc.extensionsRequired = doc.extensionsRequired?.filter(keep);
  for (const m of doc.meshes ?? []) for (const q of m.primitives) { delete q.material; delete q.targets; q.attributes = { POSITION: q.attributes.POSITION }; }
  if (only) {
    const nodes = doc.nodes ?? [], clean = (n = '') => THREE.PropertyBinding.sanitizeNodeName(n), want = new Set([...only].map(clean)), kept = new Set<number>();
    const mark = (i: number) => { if (kept.has(i)) return; kept.add(i); nodes[i]?.children?.forEach(mark); };
    nodes.forEach((n, i) => { if (n.name && want.has(clean(n.name))) mark(i); });
    if (!kept.size) return new THREE.Group();
    nodes.forEach((n, i) => { if (!kept.has(i)) delete n.mesh; });
  }
  const bufs = doc.buffers ?? [];
  if (bufs.length > 1 || bufs[0]?.uri?.startsWith('data:')) return null;
  const body = new Uint8Array((bufs[0]?.uri ? await bytes(A, resolveUri(path, bufs[0].uri)) : bin) ?? new ArrayBuffer(0));
  if (bufs[0]?.uri && !body.length) return null;
  if (bufs[0]) delete bufs[0].uri;
  const json = new TextEncoder().encode(JSON.stringify(doc)), pad = (n: number) => (n + 3) & ~3, J = pad(json.length), B = pad(body.length);
  const glb = new Uint8Array(28 + J + B), w = new DataView(glb.buffer);
  [[0, 0x46546c67], [4, 2], [8, glb.length], [12, J], [16, 0x4e4f534a], [20 + J, B], [24 + J, 0x004e4942]].forEach(([o, v]) => w.setUint32(o, v, true));
  glb.fill(32, 20, 20 + J); glb.set(json, 20); glb.set(body, 28 + J);
  return (await new GLTFLoader().parseAsync(glb.buffer, '')).scene;
}

export async function readSolid(A: Assets, e: AssetEntry, spec: HeroSpec): Promise<Solid | null> {
  const data = e.maps?.collider ? await bytes(A, e.maps.collider) : null;
  if (!data) return null;
  const m = soupOf((await new GLTFLoader().parseAsync(data, '')).scene, spec.origin);
  const stops = readStops(e.extra?.interior, spec);
  return { v: m.v, i: stops.length ? unblock(stops, m.v, m.i) : m.i, boxes: [] };
}

function modelsOf(e: AssetEntry, spec: HeroSpec) {
  const cuts = spec.parts ? cutsFor(e, spec, 'low') : null;
  if (cuts) return [cuts.main, ...cuts.parts].map((c) => c.path);
  const lods = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level);
  return [lods.at(-1)?.path ?? e.path];
}

async function liftsApart(around: Around, e: AssetEntry, spec: HeroSpec, solid: Solid, notes: string[]): Promise<Lifts> {
  const stops = readStops(e.extra?.interior, spec);
  let models: THREE.Object3D[] | null = null;
  if (stops.length) {
    const names = new Set(stops.flatMap((s) => s.panels));
    const got = await Promise.all(modelsOf(e, spec).map((p) => bareModel(around.assets, p, names).catch(() => null)));
    if (got.every(Boolean)) models = got as THREE.Object3D[];
    else notes.push('elevator doors not checked: the model is missing');
  }
  const t = around.data.terrain, ph = await Physics.create({ ...t, cols: 2, rows: 2, heights: [0, 0, 0, 0] });
  try {
    const ctx = { physics: ph, events: new Events(), interactions: new Interactions(), services: {} } as unknown as Ctx;
    return await checkLifts(ctx, e, spec, solid, (m): RAPIER.Collider[] => [ph.addTrimesh(m.v, m.i)], models);
  } finally { ph.world.free(); }
}

export async function reviewApart(around: Around, h: Hero, o: { most?: number; held?: boolean } = {}): Promise<Review | null> {
  await h.known();
  const { e } = peek(h), spec = h.spec, solid = await readSolid(around.assets, e, spec), notes: string[] = [];
  if (!solid?.i.length) return null;
  if (spec.furniture.some((f) => f.solid)) notes.push('solid furniture left out');
  const lifts = await liftsApart(around, e, spec, solid, notes);
  return { ...(await checkJumps(around, e, spec, solid, o)), origin: spec.origin, lifts, notes };
}

export interface Shown {
  origin: readonly number[];
  solid: Solid;
  cabs: { at: V3; ok: boolean; why?: string }[];
  heard: string[];
}

export const stopsOf = (h: Hero): Stop[] => readStops(peek(h).e.extra?.interior, h.spec);

export async function reviewShown(around: Around, h: Hero, { origin, solid, cabs, heard }: Shown, o: { most?: number; held?: boolean } = {}): Promise<Review> {
  await h.known();
  const { e } = peek(h), spec = h.spec, said = [...heard], live: Running = { cabs: [] };
  const d = spec.origin.map((v, k) => v - origin[k]), to = (p: V3): V3 => ({ x: p.x + d[0], y: p.y + d[1], z: p.z + d[2] });
  if (d.some((v) => v)) {
    solid = { v: solid.v.map((v, k) => v + d[k % 3]), i: solid.i, boxes: solid.boxes.map((b) => ({ ...b, c: to(b.c) })) };
    cabs = cabs.map((c) => ({ ...c, at: to(c.at) }));
  }
  for (const s of stopsOf(h)) {
    const c = cabs.find(({ at }) => Math.abs(at.y - s.y) < 0.05 && inCab(s, at));
    if (!c) continue;
    live.cabs.push({ s, broken: !c.ok });
    if (c.why) said.push(`elevator ${s.shaft} on level ${s.level}: ${c.why}`);
  }
  const lifts = await droppedStops(e, spec, live.cabs.length ? live : null, said);
  return { ...(await checkJumps(around, e, spec, solid, o)), origin: spec.origin, lifts, notes: [] };
}

export async function replay(around: Around, h: Hero, a: Attempt, held = false): Promise<Outcome | null> {
  await h.known();
  const solid = await readSolid(around.assets, peek(h).e, h.spec);
  if (!solid) return null;
  const rig = await Rig.make(around, peek(h).e, h.spec, solid);
  try { return rig.attempt(a, held); } finally { rig.dispose(); }
}

const fmt = (p: V3, o: readonly number[] = [0, 0, 0]) => `(${[p.x - o[0], p.y - o[1], p.z - o[2]].map((v) => v.toFixed(2)).join(', ')})`;
export const replayArg = (id: string, f: Finding) => [id, ...[f.from.x, f.from.y, f.from.z, f.attempt.dx, f.attempt.dz, f.attempt.run], f.held ? 1 : 0].join(',');

export function problems(r: Review): string[] {
  return [
    ...r.lifts.dropped.map((d) => `elevator stop dropped: ${d.why}${d.at ? ` at world ${fmt(d.at)} mesh ${fmt(d.at, r.origin)}` : ''}`),
    ...r.findings.map((f) => `jump ${f.fault} on level ${f.level}${f.room ? ` (${f.room})` : ''}: ${f.why}${f.held ? ' [only the edge stop holds players here]' : ''}; `
      + `world ${fmt(f.from)} -> ${fmt(f.at)}, mesh ${fmt(f.from, r.origin)} -> ${fmt(f.at, r.origin)}; ${f.count} run(s); --replay=${replayArg(r.id, f)}`),
  ];
}
