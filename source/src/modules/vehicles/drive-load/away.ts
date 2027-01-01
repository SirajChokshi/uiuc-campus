
import * as THREE from 'three';
import type { Source } from '../assets.ts';
import type { Cabin } from '../climb/research/buscabin.ts';
import { vehicleGeometry, type Rig } from '../mesh.ts';
import type { Part } from '../model.ts';
import { fill, type Job, type Made, type Piece } from './fill.ts';
import type { Measured, Spans } from './spans.ts';

const LEAST = 4000;
let least = LEAST;
const IDLE = 60000, PATIENCE = 10000;

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
interface Group { verts: number; faces: number; skin: Part['skin']; glass?: boolean }
interface Reply { id: number; made: Made[] | null; back: ArrayBuffer }
interface Port { postMessage(m: { id: number; job: Job }, moved: Transferable[]): void; terminate(): void; onmessage: ((e: MessageEvent<Reply>) => void) | null; onerror: ((e: ErrorEvent) => void) | null }

export interface Look { m: THREE.Matrix4; nm: THREE.Matrix3; rig: Rig; flip: boolean; col: { r: number; g: number; b: number }; rough: number; metal: number; coat: number; ch: number; lift: number; split: number; keep: boolean; lit?: THREE.Material }

const plain = (a: Attr, width: number, n: number, wider = false) => {
  const b = a as THREE.BufferAttribute;
  return !!b.isBufferAttribute && !b.normalized && b.array instanceof Float32Array && b.count >= n && (b.itemSize === width || (wider && b.itemSize === width + 1));
};

export interface Later { spans: Spans[]; finish(parts: Part[], m: Measured): void }

export class Gathered {
  readonly groups: Group[] = [];
  private pieces: Piece[] = [];
  private copies: [number, ArrayBufferView][] = [];
  private placed = new Map<ArrayBufferView, number>();
  private words = 0;
  private verts = 0;
  private room: Cabin | null = null;
  private spans: Spans[] | undefined;
  open = true;
  private unfit = false;

  close(groups: Iterable<Group>, room: Cabin | null, fills: (() => void)[], later?: () => Later) {
    for (const g of groups) this.groups.push(g);
    this.room = room;
    for (const f of fills) { f(); if (this.unfit) break; }
    this.open = false;
    if (this.unfit || this.verts < least) return null;
    const L = later?.();
    this.spans = L?.spans;
    return defer(this, L);
  }

  private put(a: ArrayBufferView) {
    let at = this.placed.get(a);
    if (at === undefined) { this.placed.set(a, (at = this.words)); this.copies.push([at, a]); this.words += Math.ceil(a.byteLength / 4); }
    return at;
  }

  add(g: Group, geo: THREE.BufferGeometry, C: Attr, k: Look) {
    const P = geo.attributes.position, N = geo.attributes.normal, UV = k.keep ? geo.attributes.uv : undefined, I = geo.index, n = P.count;
    const ia = I?.array;
    if (!plain(P, 3, n) || (N && !plain(N, 3, n)) || (UV && !plain(UV, 2, n)) || (C && !plain(C, 3, n, true))
      || (ia && !(ia instanceof Uint16Array || ia instanceof Uint32Array || ia instanceof Uint8Array))) { this.unfit = true; return; }
    const arr = (a: Attr) => (a ? this.put((a as THREE.BufferAttribute).array) : -1);
    const idx = !ia ? -1 : this.put(ia instanceof Uint8Array ? Uint16Array.from(ia) : ia);
    this.verts += n;
    this.pieces.push({
      group: this.groups.indexOf(g), n, pos: arr(P), nrm: arr(N), uv: arr(UV), col: arr(C), cols: C?.itemSize ?? 3,
      idx, count: I?.count ?? 0, wide: ia instanceof Uint32Array,
      m: k.m.elements.slice(), nm: k.nm.elements.slice(), rig: k.rig, flip: k.flip,
      r: k.col.r, g: k.col.g, b: k.col.b, rough: k.rough, metal: k.metal, coat: k.coat, ch: k.ch, lift: k.lift, split: k.split,
      ...(k.lit && { lit: [k.lit.name, k.lit.transparent] as [string, boolean] }),
    });
  }

  drop() { this.copies = []; this.placed.clear(); }

  job(): Job {
    const need = this.words * 4, data = spare && spare.byteLength >= need ? spare : new ArrayBuffer(need);
    spare = null;
    const out = new Uint8Array(data);
    for (const [at, a] of this.copies) out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), at * 4);
    return { data, pieces: this.pieces, groups: this.groups.map((g) => [g.verts, g.faces]), room: this.room, ...(this.spans && { spans: this.spans }) };
  }
}

const usual = () => new Worker(new URL('./fill-worker.ts', import.meta.url), { type: 'module' }) as unknown as Port;
let make: () => Port = usual;
let port: Port | null = null, up = false, broken = false, next = 0, spare: ArrayBuffer | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (m: Made[] | null) => void>();

export function buildThrough(f: (() => Port) | null, from = 0) {
  stop(); broken = false; least = f ? from : LEAST; make = f ?? usual;
  if (f) { start(); up = true; }
}

function later(f: () => void, ms: number) {
  clearTimeout(timer);
  timer = setTimeout(f, ms);
  (timer as { unref?: () => void }).unref?.();
}
function stop() {
  clearTimeout(timer);
  if (port) { port.onmessage = port.onerror = null; port.terminate(); }
  port = null; up = false; spare = null;
  const all = [...waiting.values()];
  waiting.clear();
  for (const done of all) done(null);
}
function fail() { broken = true; stop(); }

function start() {
  if (port || broken || typeof Worker === 'undefined') return;
  try {
    const w = (port = make());
    w.onerror = (e) => { e.preventDefault(); fail(); };
    w.onmessage = ({ data }) => {
      if (data.id < 0) { up = true; if (!waiting.size) later(stop, IDLE); return; }
      const take = waiting.get(data.id);
      if (!take) return;
      waiting.delete(data.id);
      if (!spare || spare.byteLength < data.back.byteLength) spare = data.back;
      later(waiting.size ? fail : stop, waiting.size ? PATIENCE : IDLE);
      take(data.made);
    };
    later(stop, IDLE);
  } catch { fail(); }
}

function send(job: Job) {
  return new Promise<Made[] | null>((done) => {
    try {
      const id = next++;
      waiting.set(id, done);
      later(fail, PATIENCE);
      port!.postMessage({ id, job }, [job.data]);
    } catch { fail(); }
  });
}

const armed = new WeakSet<object>();
const pending = new WeakMap<Part[], Promise<void>>();

export function deferring(src: Source): Source {
  if (!src.owned) return src;
  return { ...src, owned: true, maxTex: src.maxTex, texture: (p, srgb) => src.texture(p, srgb), gltf: async (id, lod) => { start(); const g = await src.gltf(id, lod); if (g) armed.add(g.scene); return g; } };
}

export function gathering(scene: THREE.Object3D, lod: number): Gathered | null {
  if (lod !== 0 || !armed.delete(scene) || !up) return null;
  let n = 0;
  scene.traverse((o) => { n += (o as THREE.Mesh).geometry?.attributes.position?.count ?? 0; });
  return n < least ? null : new Gathered();
}

function defer(got: Gathered, later?: Later): Part[] {
  const parts: Part[] = got.groups.map((g) => ({ geo: null!, skin: g.skin, glass: g.glass }));
  pending.set(parts, send(got.job()).then((made) => {
    const all = made ?? fill(got.job());
    all.forEach((q, i) => {
      const p = parts[i];
      if (q.cabin && p.skin) p.skin.cabin = true;
      p.geo = vehicleGeometry(q.buf, q.idx, q.bounds);
    });
    if (later && all[0]?.measured) later.finish(parts, all[0].measured);
    got.drop();
    pending.delete(parts);
  }));
  return parts;
}

export const settled = (parts: Part[]) => pending.get(parts);
