import type * as THREE from 'three';
import type { Answer, Ask } from './sccars-code.ts';

interface Job { b: THREE.InterleavedBuffer; due: number; src?: Float32Array; blocks: Uint8Array[]; at: number; bytes: number; version: number }
interface Port { postMessage(m: Ask, moved: Transferable[]): void; terminate(): void; onmessage: ((e: MessageEvent<Answer>) => void) | null; onerror: ((e: ErrorEvent) => void) | null }

const PIECE = 2 << 20, IDLE = 15000, PATIENCE = 20000;

let make: () => Port = () => new Worker(new URL('./sccars-worker.ts', import.meta.url), { type: 'module' }) as unknown as Port;
let port: Port | null = null, broken = false, busy = false;
let spare: Uint8Array | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export function packThrough(f: () => Port) { stop(); make = f; broken = false; }

function later(f: () => void, ms: number) {
  clearTimeout(timer);
  timer = setTimeout(f, ms);
  (timer as { unref?: () => void }).unref?.();
}
function stop() { clearTimeout(timer); port?.terminate(); port = null; spare = null; busy = false; }

export function packAway(queue: Job[], block: number, worth: number, install: (b: THREE.InterleavedBuffer, blocks: Uint8Array[], bytes: number) => void, wake: (ms?: number) => void): boolean {
  if (busy) return true;
  const now = performance.now();
  if (broken || typeof Worker === 'undefined' || !queue.length || queue[0].due > now || queue[0].at) return false;
  const j = queue.shift()!, b = j.b, size = b.stride * 4, src = (j.src ??= b.array as Float32Array);
  const same = () => b.version === j.version && b.array === src;
  const done = () => {
    busy = false;
    if (port) port.onmessage = null;
    if (packAway(queue, block, worth, install, wake)) return;
    later(stop, IDLE); wake();
  };
  if (!same()) { done(); return true; }
  const fail = () => {
    stop(); broken = true;
    j.blocks = []; j.at = 0; j.bytes = 0;
    queue.unshift(j); wake();
  };
  try { port ??= make(); } catch { fail(); return true; }
  const w = port, step = block * Math.max(1, Math.floor(PIECE / (block * size)));
  busy = true;
  const next = () => {
    if (!same()) { done(); return; }
    if (j.at >= b.count) {
      if (j.bytes < src.byteLength * worth) install(b, j.blocks, src.byteLength);
      done(); return;
    }
    const count = Math.min(step, b.count - j.at), n = count * size;
    const bytes = spare && spare.byteLength >= n ? spare : new Uint8Array(Math.max(n, step * size));
    spare = null;
    bytes.set(new Uint8Array(src.buffer, src.byteOffset + j.at * size, n));
    j.at += count;
    later(fail, PATIENCE);
    try { w.postMessage({ bytes, count, size, block }, [bytes.buffer as ArrayBuffer]); } catch { fail(); }
  };
  w.onerror = (e) => { e.preventDefault(); if (busy) fail(); else { stop(); broken = true; } };
  w.onmessage = ({ data }) => {
    if (!data) { fail(); return; }
    spare = data.back;
    for (let i = 0, from = 0; i < data.ends.length; from = data.ends[i++]) j.blocks.push(data.bytes.subarray(from, data.ends[i]));
    j.bytes += data.bytes.byteLength;
    next();
  };
  next();
  return true;
}
