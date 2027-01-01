
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { packAway } from './hillclimb/sccars-pack.ts';

const BLOCK = 2048;
const LEAST = 32 * 1024, WORTH = 0.7;
const SETTLE = 2000, SLICE = 1, TURN = 30;
const LINGER = 4000, ROOM = 16 * 1048576;
const OFTEN = 6;

type Held = { b: THREE.InterleavedBuffer; blocks: Uint8Array[]; bytes: number; size: number; version: number; ref: WeakRef<Float32Array> | null; live: Float32Array | null; used: number; times: number };

let ready = false;
export const packerReady: Promise<boolean> = MeshoptEncoder.supported && MeshoptDecoder.supported
  ? Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]).then(() => (ready = true), () => false)
  : Promise.resolve(false);

const seen = new WeakSet<object>(), coded = new WeakMap<object, Held>();
interface Job { b: THREE.InterleavedBuffer; due: number; src?: Float32Array; blocks: Uint8Array[]; at: number; bytes: number; version: number }
const queue: Job[] = [];
const warm = new Set<Held>();
let warmBytes = 0, timer: ReturnType<typeof setTimeout> | null = null;

const view = (a: Float32Array, from: number, n: number) => new Uint8Array(a.buffer, a.byteOffset + from, n);

function wake(ms = TURN) {
  if (timer) return;
  timer = setTimeout(() => { timer = null; work(packAway(queue, BLOCK, WORTH, install, wake) ? 0 : SLICE); }, ms);
  (timer as { unref?: () => void }).unref?.();
}

export function packLater(g: THREE.BufferGeometry, delay = SETTLE) {
  const b = (g.attributes.position as THREE.InterleavedBufferAttribute | undefined)?.data;
  if (!b || seen.has(b)) return;
  seen.add(b);
  if (!(b.array instanceof Float32Array) || b.array.byteLength < LEAST || b.stride * 4 > 256 || b.usage !== THREE.StaticDrawUsage) return;
  queue.push({ b, due: performance.now() + delay, blocks: [], at: 0, bytes: 0, version: b.version });
  if (ready) wake(); else void packerReady.then((ok) => { if (ok) wake(); else queue.length = 0; });
}

export function refit(g: THREE.BufferGeometry) {
  const b = (g.attributes.position as THREE.InterleavedBufferAttribute).data, h = coded.get(b);
  b.needsUpdate = true;
  if (!seen.has(b)) return;
  const waited = queue.findIndex((j) => j.b === b);
  if (!h && waited < 0) return;
  if (h) release(h, h.live ?? h.ref?.deref() ?? restore(h)); else queue.splice(waited, 1);
  seen.delete(b);
  packLater(g);
}

export function work(ms: number, now = performance.now()) {
  for (const h of warm) if (now - h.used > LINGER) cool(h);
  const t0 = performance.now();
  while (queue.length && queue[0].due <= now && performance.now() - t0 < ms) {
    const j = queue[0], b = j.b, size = b.stride * 4;
    j.src ??= b.array as Float32Array;
    if (b.version !== j.version || b.array !== j.src) { queue.shift(); continue; }
    const n = Math.min(BLOCK, b.count - j.at);
    const k = MeshoptEncoder.encodeVertexBufferLevel(view(j.src, j.at * size, n * size), n, size, 1, 1);
    j.blocks.push(k); j.bytes += k.byteLength; j.at += n;
    if (j.at < b.count) continue;
    queue.shift();
    if (j.bytes < j.src.byteLength * WORTH) install(b, j.blocks, j.src.byteLength);
  }
  if (queue.length || warm.size) wake(queue.length && queue[0].due <= now ? TURN : 500);
}

function install(b: THREE.InterleavedBuffer, blocks: Uint8Array[], bytes: number) {
  const h: Held = { b, blocks, bytes, size: b.stride * 4, version: b.version, ref: null, live: null, used: 0, times: 0 };
  coded.set(b, h);
  Object.defineProperty(b, 'array', {
    configurable: true, enumerable: true,
    get: () => read(h),
    set: (a: Float32Array) => { if (a !== (h.live ?? h.ref?.deref())) release(h, a); },
  });
}

export function codedOf(b: object | undefined) {
  const h = b && coded.get(b);
  return h && !h.live && !h.ref?.deref() && h.b.version === h.version ? { blocks: h.blocks, block: BLOCK, stride: h.b.stride, count: h.b.count } : null;
}

function read(h: Held) {
  if (h.live && h.b.version === h.version) return h.live;
  let a = h.live ?? h.ref?.deref() ?? null;
  if (!a) {
    a = restore(h);
    if (++h.times > OFTEN) { release(h, a); return a; }
    h.ref = new WeakRef(a);
  }
  if (h.b.version !== h.version || h.b.usage !== THREE.StaticDrawUsage) { release(h, a); return a; }
  h.used = performance.now();
  if (!h.live) {
    h.live = a; warm.add(h); warmBytes += h.bytes;
    for (const o of warm) { if (warmBytes <= ROOM || o === h) break; cool(o); }
    wake(500);
  }
  return a;
}

export function* restoreAhead(b: object) {
  const h = coded.get(b);
  if (!h || h.live || h.ref?.deref() || h.b.version !== h.version || h.times >= OFTEN) return;
  const a = new Float32Array(h.bytes / 4);
  for (let i = 0, o = 0; i < h.blocks.length; i++, o += BLOCK * h.size) {
    const n = Math.min(h.bytes - o, BLOCK * h.size);
    MeshoptDecoder.decodeVertexBuffer(view(a, o, n), n / h.size, h.size, h.blocks[i]);
    yield;
  }
  if (coded.get(b) !== h || h.live || h.ref?.deref()) return;
  h.times++; h.ref = new WeakRef(a);
  read(h);
}

function restore(h: Held) {
  const a = new Float32Array(h.bytes / 4);
  for (let i = 0, o = 0; i < h.blocks.length; i++, o += BLOCK * h.size) {
    const n = Math.min(h.bytes - o, BLOCK * h.size);
    MeshoptDecoder.decodeVertexBuffer(view(a, o, n), n / h.size, h.size, h.blocks[i]);
  }
  return a;
}

function cool(h: Held) { if (warm.delete(h)) warmBytes -= h.bytes; h.live = null; }

function release(h: Held, a: Float32Array) {
  cool(h); coded.delete(h.b);
  h.blocks = [];
  Object.defineProperty(h.b, 'array', { configurable: true, enumerable: true, writable: true, value: a });
}
