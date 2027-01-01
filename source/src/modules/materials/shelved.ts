
import type * as THREE from 'three/webgpu';
import { isUnfilled } from './hillclimb/ldmods-unfilled.ts';
import { unpackTexels, type UnpackJob } from './texel-pack.ts';

interface Img { data: Uint8Array; width: number; height: number }
interface Shelf {
  img: Img; packed: Uint8Array; size: number; open: boolean;
  ready?: Uint8Array; readers: number;
  soon?: Soon;
}
interface Soon { s: Shelf; done: Promise<void>; end: () => void; draw?: THREE.Texture }
type Any = any;

export const shelfStats = { bytes: 0, packed: 0, unpacked: 0, ms: 0, ahead: 0 };

const MOST = 4;
const AHEAD = 16 << 20, PATIENCE = 3000;

const shelves = new WeakMap<object, Shelf>();
let uploading: object | null = null;

const plain = (img: Img, value: Uint8Array) => Object.defineProperty(img, 'data', { value, writable: true, enumerable: true, configurable: true });

function leave(s: Shelf, value: Uint8Array) {
  plain(s.img, value);
  s.ready = undefined;
  shelves.delete(s.img);
  shelfStats.bytes -= s.size; shelfStats.packed -= s.packed.length;
}

export function shelve(img: Img, packed: Uint8Array) {
  const s: Shelf = { img, packed, size: img.data.length, open: false, readers: 0 };
  close(s);
  shelves.set(img, s);
  shelfStats.bytes += s.size; shelfStats.packed += packed.length;
}

export const isShelved = (img: object) => shelves.has(img);

function close(s: Shelf) {
  s.open = false;
  Object.defineProperty(s.img, 'data', {
    enumerable: true, configurable: true,
    get() {
      let d = s.ready;
      if (!d) {
        const t = performance.now();
        d = unpackTexels(s.packed, s.size);
        shelfStats.unpacked++; shelfStats.ms += performance.now() - t;
      }
      if (uploading !== s.img) leave(s, d);
      else if (!s.ready) { plain(s.img, d); s.open = true; }
      return d;
    },
    set(v: Uint8Array) { leave(s, v); },
  });
}

export function shelveUploads(renderer: THREE.WebGPURenderer) {
  const b: Any = (renderer as Any).backend;
  if (typeof b?.updateTexture !== 'function') return;
  const update = b.updateTexture;
  b.updateTexture = function (t: Any, o: Any) {
    const s = o?.image ? shelves.get(o.image) : undefined;
    if (!s) return update.call(this, t, o);
    uploading = s.img;
    try { return update.call(this, t, o); } finally {
      uploading = null;
      if (s.open) close(s);
    }
  };
}

const spawn = () => new Worker(new URL('./texel-pack-worker.ts', import.meta.url), { type: 'module' });


let gpu: Any = null, state: 'waiting' | 'on' | 'off' = 'waiting';
interface Hand { w: Worker; jobs: Soon[]; load: number }
const crew: Hand[] = [], queue: Soon[] = [], under = new Set<Promise<void>>();
let flushing = false;
const mine = new WeakSet<THREE.Texture>(), drawn = new WeakSet<THREE.Texture>(), early = new Set<THREE.Texture>();

function resident(t: THREE.Texture) {
  const T = gpu._textures, d = T.has(t) ? T.get(t) : null;
  return d?.initialized === true && d.version === t.version;
}
function upload(t: THREE.Texture) {
  try { gpu.initTexture(t); } catch (err) { console.warn('[materials] early upload', err); }
}

function finish(j: Soon, d: Uint8Array | null) {
  const s = j.s;
  s.soon = undefined;
  under.delete(j.done);
  if (d && shelves.get(s.img) === s) {
    shelfStats.ahead++;
    s.ready = d;
    if (j.draw && j.draw.image === s.img) upload(j.draw);
    if (!s.readers) s.ready = undefined;
  }
  j.end();
}

function fail() {
  state = 'off'; early.clear();
  const lost = [...crew.splice(0).flatMap((c) => { c.w.terminate(); return c.jobs; }), ...queue.splice(0)];
  for (const j of lost) finish(j, null);
}

function hire(w: Worker) {
  const c: Hand = { w, jobs: [], load: 0 };
  w.onmessage = (e: MessageEvent<Uint8Array>) => { const j = c.jobs.shift()!; c.load -= j.s.size; finish(j, e.data); pump(); };
  w.onerror = (e) => { e.preventDefault(); fail(); };
  crew.push(c);
  return c;
}

function pump() {
  while (queue.length) {
    const j = queue[0];
    if (shelves.get(j.s.img) !== j.s || (!j.s.readers && (!j.draw || resident(j.draw)))) { queue.shift(); finish(j, null); continue; }
    let c = crew.reduce<Hand | undefined>((m, x) => (m && m.load <= x.load ? m : x), undefined);
    if ((!c || c.load) && crew.length < MOST) {
      try { c = hire(spawn()); } catch { fail(); return; }
    }
    if (c!.load >= AHEAD) return;
    queue.shift(); c!.jobs.push(j); c!.load += j.s.size;
    c!.w.postMessage({ packed: j.s.packed, size: j.s.size } satisfies UnpackJob);
  }
}

function soon(s: Shelf) {
  if (s.soon) return s.soon;
  let end!: () => void;
  const j: Soon = (s.soon = { s, done: new Promise<void>((ok) => { end = ok; }), end });
  queue.push(j); under.add(j.done);
  queueMicrotask(pump);
  return j;
}

const shelfOf = (t: THREE.Texture) => shelves.get(t.image as object);
function forgotten(e: { target: THREE.Texture }) { e.target.removeEventListener('dispose', forgotten); drawn.delete(e.target); }
function mark(t: THREE.Texture) { drawn.add(t); t.addEventListener('dispose', forgotten); }

export function drawSoon(t: THREE.Texture) {
  if (state === 'off' || drawn.has(t)) return;
  if (state === 'waiting') { early.add(t); return; }
  if (!mine.has(t)) return;
  mark(t);
  if (resident(t)) return;
  const s = shelfOf(t);
  if (!s) { early.add(t); queueMicrotask(flush); } else if (s.ready) upload(t); else soon(s).draw = t;
}

function flush() {
  if (flushing || state !== 'on') return;
  const t0 = performance.now();
  for (const t of early) {
    early.delete(t);
    if (!resident(t)) {
      const s = shelfOf(t);
      if (s) soon(s).draw = t; else upload(t);
    }
    if (early.size && performance.now() - t0 > 4) { flushing = true; setTimeout(() => { flushing = false; flush(); }, 16); return; }
  }
}

export function holdOpen(t: THREE.Texture): { done: Promise<void>; free: () => void } | undefined {
  const s = shelfOf(t);
  if (!s || state !== 'on') return;
  s.readers++;
  let held = true;
  return {
    done: s.ready ? Promise.resolve() : soon(s).done,
    free() { if (held && !--s.readers) s.ready = undefined; held = false; },
  };
}

export function unpackedAhead(only?: Promise<void>): Promise<void> | undefined {
  if (!only && !under.size) return;
  return new Promise((ok) => {
    let timer = setTimeout(() => { timer = setTimeout(ok, 50); }, PATIENCE);
    void (only ?? Promise.all(under)).then(() => { clearTimeout(timer); ok(); });
  });
}


export function shelveAll(list: readonly THREE.Texture[], renderer: THREE.WebGPURenderer, ahead = true) {
  const off = () => { state = 'off'; early.clear(); };
  if (typeof Worker === 'undefined') return off();
  let w: Worker;
  try { w = spawn(); } catch { return off(); }
  shelveUploads(renderer);
  if (ahead && typeof (renderer as Any)._textures?.has === 'function' && typeof renderer.initTexture === 'function') {
    gpu = renderer; state = 'on';
    for (const t of list) mine.add(t);
    for (const t of early) if (mine.has(t)) mark(t); else early.delete(t);
    flush();
  } else off();
  pack(list, w);
}

export function shelveLate(list: readonly THREE.Texture[]) {
  if (state !== 'on') return;
  try { pack(list, spawn()); } catch {   }
}

const packing = new WeakSet<object>();
const taken = (img: object) => isUnfilled(img) || shelves.has(img) || packing.has(img);

function pack(list: readonly THREE.Texture[], w: Worker) {
  let out: object | undefined;
  const todo = [...list];
  const next = () => {
    const t = todo.pop();
    if (!t) {
      if (state === 'on' && crew.length < MOST) hire(w); else w.terminate();
      return;
    }
    if (t.image && taken(t.image as object)) { next(); return; }
    const img = t.image as Img, d = img?.data, version = t.source.version;
    if (!(d instanceof Uint8Array) || d.length !== img.width * img.height * 4 || d.length < 1 << 16) { setTimeout(next); return; }
    w.onmessage = (e: MessageEvent<Uint8Array | null>) => {
      packing.delete(img); out = undefined;
      if (e.data && t.image === img && img.data === d && t.source.version === version) {
        if (state === 'on' && drawn.has(t) && !resident(t)) { early.delete(t); upload(t); }
        shelve(img, e.data);
      }
      next();
    };
    packing.add((out = img));
    w.postMessage(d);
  };
  w.onerror = (e) => { e.preventDefault(); if (out) packing.delete(out); w.terminate(); };
  next();
}
