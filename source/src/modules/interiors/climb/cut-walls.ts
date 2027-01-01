

import * as THREE from 'three/webgpu';
import { awakeTimeout } from '../../../core/awake.ts';
import { Enclosure, ShellBuilder, type Shell } from '../../../core/enclosure.ts';
import { Enclosed } from '../../../core/enclosure-view.ts';
import { yawForward } from '../../../core/geo.ts';
import { gatherFast } from '../../../core/hillclimb/walkin-stall-gather.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroSpec, Place } from '../hero-spec.ts';
import { untrimmed } from '../hillclimb/walkin-leaf-near.ts';
import { walksOf } from './walkstair-spec.ts';
import type { Door, Job, Soup } from './cut-walls-merge.ts';

export const MOST = 14000;
const SLICE = 1.5, LOOK = 100;
const LOOKS = 300, PATIENCE = 15000;
const HIGH = 4;

interface Kept { key: string; view: Enclosure }
type Host = { root: THREE.Object3D | null; key: string; job: unknown; view: Enclosure | null; kept: WeakMap<THREE.Object3D, Kept[]> };
type Make = (j: Job) => Promise<Soup | null>;

function away(j: Job): Promise<Soup | null> {
  return new Promise((done) => {
    let w: Worker;
    try { w = new Worker(new URL('./cut-walls-worker.ts', import.meta.url), { type: 'module' }); } catch { done(null); return; }
    const end = (s: Soup | null) => { late(); w.terminate(); done(s); };
    const late = awakeTimeout(() => end(null), PATIENCE);
    w.onmessage = (e: MessageEvent<Soup | null>) => end(e.data);
    w.onerror = (e) => { e.preventDefault(); end(null); };
    try { w.postMessage(j, [j.t.buffer as ArrayBuffer, j.two.buffer as ArrayBuffer]); } catch { end(null); }
  });
}

const pause = (ms = 0) => new Promise<void>((ok) => setTimeout(ok, ms));

function hostOf(ctx: Pick<Ctx, 'renderer'>): Host | null {
  const e = (ctx.renderer as { drawingPipeline?: { occlusion?: { enclosed?: unknown } } } | undefined)?.drawingPipeline?.occlusion?.enclosed;
  const H = e as unknown as Host | undefined;
  return e instanceof Enclosed && H!.kept instanceof WeakMap ? H! : null;
}

export function doorsOf(spec: Pick<HeroSpec, 'exits' | 'hops' | 'behind'>): Door[] {
  const at = (p: Place, width: number): Door => { const [nx, nz] = yawForward(p.yaw); return { x: p.at[0], y: p.y, z: p.at[1], nx, nz, half: width / 2, high: HIGH }; };
  return [...spec.exits.map((x) => at(x.at, Math.max(x.width, 1))), ...spec.hops.filter((h) => h.leave || h.kind === 'door').map((h) => at(h.at, 2)), ...(spec.behind?.ways ?? []).map((w) => at(w.at, 2)), ...walksOf(spec).map((w) => ({ x: w.at[0], y: w.y, z: w.at[1], nx: w.n[0], nz: w.n[1], half: w.width / 2, high: w.height }))];
}

function shown(o: THREE.Object3D, root: THREE.Object3D) {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) { if (!n.visible) return false; if (n === root) return true; }
  return false;
}

function whole(root: THREE.Object3D, ms: THREE.Mesh[]): Shell {
  const cut: [THREE.Mesh, THREE.BufferGeometry][] = [];
  for (const m of ms) { const was = untrimmed.get(m); if (was) { cut.push([m, m.geometry]); m.geometry = was; } }
  try {
    const g = gatherFast(root, ms, Infinity);
    for (;;) { const r = g.next(); if (r.done) return r.value; }
  } finally { for (const [m, g] of cut) m.geometry = g; }
}
const weight = (m: THREE.Mesh) => ((m.geometry?.index ?? m.geometry?.attributes.position)?.count ?? 0) / 3;

function soupOf(parts: Shell[], n: number): Soup {
  const t = new Float32Array(n * 9), two = new Uint8Array(n);
  let k = 0;
  for (const s of parts) for (const p of s.patches) { t.set(p.t, k * 9); const c = p.t.length / 9; if (p.two) two.fill(1, k, k + c); k += c; }
  return { t, two, n: k };
}

function shellOf(s: Soup, most: number): Shell {
  const B = new ShellBuilder(), t = s.t;
  for (let i = 0, o = 0; i < s.n; i++, o += 9) B.add(t[o], t[o + 1], t[o + 2], t[o + 3], t[o + 4], t[o + 5], t[o + 6], t[o + 7], t[o + 8], s.two[i] === 1, 0);
  return B.build(most);
}

const made = new WeakMap<THREE.Object3D, Map<string, { of: THREE.Mesh[]; view: Enclosure | null }>>();
const REMEMBER = 6;
const BATCH = 6000;
let now: { root: THREE.Object3D; key: string; job: Promise<void> } | null = null;

const OWN = new Set<PropertyKey>(['patches', 'box', 'tris'] satisfies (keyof Shell)[]);

function inherit(to: Shell, from: Shell) {
  if (to === from) return;
  for (const k of Reflect.ownKeys(from)) if (!OWN.has(k)) Object.defineProperty(to, k, Object.getOwnPropertyDescriptor(from, k)!);
}

function put(H: Host, root: THREE.Object3D, key: string, view: Enclosure) {
  const had = H.kept.get(root) ?? [], was = (H.root === root && H.key === key && H.view) || had.find((k) => k.key === key)?.view;
  if (was) inherit(view.shell, was.shell);
  const list = had.filter((k) => k.key !== key);
  H.kept.set(root, [...list.slice(-3), { key, view }]);
  if (H.root === root && H.key === key) { H.job = null; H.view = view; }
}

const same = (a: readonly THREE.Mesh[], b: readonly THREE.Mesh[]) => a.length === b.length && a.every((m, i) => m === b[i]);

async function improve(H: Host, root: THREE.Object3D, key: string, of: THREE.Mesh[], doors: () => Door[], make: Make, most: number, wait: number, mine: () => boolean) {
  const here = () => mine() && H.root === root && H.key === key;
  for (let i = 0; !H.view; i++) { if (i > LOOKS) return; await pause(wait); if (!here()) return; }
  let view: Enclosure | null = null;
  const usual = H.view.shell;
  if (usual.tris >= most) {
    const got: Shell[] = [];
    let n = 0, t0 = performance.now();
    for (let i = 0; i < of.length;) {
      let j = i, w = 0;
      while (j < of.length && w < BATCH) w += weight(of[j++]);
      const s = whole(root, of.slice(i, j));
      i = j;
      if (s.tris) { got.push(s); n += s.tris; }
      if (performance.now() - t0 > SLICE) { await pause(); if (!here()) return; t0 = performance.now(); }
    }
    const res = n > most ? await make({ ...soupOf(got, n), doors: doors(), most }) : null;
    if (res?.n) { const shell = shellOf(res, most); inherit(shell, usual); view = new Enclosure(shell); }
  }
  let known = made.get(root);
  if (!known) made.set(root, (known = new Map()));
  known.delete(key); known.set(key, { of, view });
  if (known.size > REMEMBER) known.delete(known.keys().next().value!);
  if (view && H.root === root && H.key === key) put(H, root, key, view);
}

export function mendWalls(ctx: Pick<Ctx, 'renderer'>, spec: Pick<HeroSpec, 'exits' | 'hops' | 'behind'>, root: THREE.Object3D, parts: readonly THREE.Mesh[], make?: Make, most = MOST): Promise<void> | undefined {
  if (!make && typeof Worker === 'undefined') return;
  const H = hostOf(ctx);
  if (!H || H.root !== root) return;
  const key = H.key;
  if (now && now.root === root && now.key === key) return now.job;
  const of = parts.filter((m) => shown(m, root)), had = made.get(root)?.get(key);
  if (had && same(had.of, of)) { now = null; if (had.view && H.view !== had.view) put(H, root, key, had.view); return; }
  const me = { root, key, job: Promise.resolve() };
  now = me;
  me.job = improve(H, root, key, of, () => doorsOf(spec), make ?? away, most, make ? 0 : LOOK, () => now === me)
    .catch((e) => { console.warn('[interiors] walls', e); })
    .finally(() => { if (now === me) now = null; });
  return me.job;
}
