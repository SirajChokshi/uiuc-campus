
import type { SoundDef } from '../catalog.ts';

type Samples = Float32Array<ArrayBuffer>;

const LEAST = 2048, MOST = 250000;
const WARM = 2e6, SLICE = 2, REST = 20;

const live = new WeakSet<BaseAudioContext>();
export function packOn(ac: BaseAudioContext, force = false) {
  if (force || (typeof AudioContext !== 'undefined' && ac instanceof AudioContext)) live.add(ac);
}

let scratch: Samples = new Float32Array(0);
const room = (n: number) => (scratch.length < n ? (scratch = new Float32Array(n)) : scratch).subarray(0, n);

const warm = new Set<Packed>();
let warmBytes = 0;

export class Packed {
  readonly length: number;
  readonly sampleRate: number;
  readonly numberOfChannels: number;
  readonly duration: number;
  private ac: BaseAudioContext;
  private raw: AudioBuffer | null;
  private q: Int16Array[] = [];
  private step = 0;
  open: AudioBuffer | null = null;
  reading = 0;

  constructor(ac: BaseAudioContext, b: AudioBuffer) {
    this.ac = ac; this.raw = b;
    this.length = b.length; this.sampleRate = b.sampleRate; this.numberOfChannels = b.numberOfChannels; this.duration = b.duration;
  }

  get bytes() { return this.length * this.numberOfChannels * 4; }

  pack() {
    const b = this.raw, n = this.length;
    if (!b) return;
    if (this.reading) { wait(this); return; }
    const x = room(n);
    let peak = 0;
    for (let c = 0; c < this.numberOfChannels; c++) {
      b.copyFromChannel(x, c);
      let lo = 0, hi = 0;
      for (let i = 0; i < n; i++) { const v = x[i]; if (v > hi) hi = v; else if (v < lo) lo = v; }
      peak = Math.max(peak, hi, -lo);
    }
    if (!(peak > 0) || !Number.isFinite(peak)) return;
    this.step = peak / 32767;
    const k = 1 / this.step;
    for (let c = 0; c < this.numberOfChannels; c++) {
      if (this.numberOfChannels > 1) b.copyFromChannel(x, c);
      const q = new Int16Array(n);
      for (let i = 0; i < n; i++) { const v = x[i] * k; q[i] = (v + (v < 0 ? -0.5 : 0.5)) | 0; }
      this.q.push(q);
    }
    this.raw = null;
  }

  copyFromChannel(out: Float32Array<ArrayBuffer>, c: number, at = 0) {
    if (this.raw) { this.raw.copyFromChannel(out, c, at); return; }
    const q = this.q[c], s = this.step, n = Math.min(out.length, this.length - at);
    for (let i = 0; i < n; i++) out[i] = q[at + i] * s;
  }

  expand(): AudioBuffer {
    if (this.raw) return this.raw;
    if (this.open) warm.delete(this);
    else {
      const b = (this.open = this.ac.createBuffer(this.numberOfChannels, this.length, this.sampleRate)), x = room(this.length);
      const s = this.step, n = this.length;
      for (let c = 0; c < this.numberOfChannels; c++) {
        const q = this.q[c];
        for (let i = 0; i < n; i++) x[i] = q[i] * s;
        b.copyToChannel(x, c);
      }
      warmBytes += this.bytes;
    }
    warm.add(this);
    for (const w of warm) {
      if (warmBytes <= WARM || w === this) break;
      warm.delete(w); warmBytes -= w.bytes; w.open = null;
    }
    return this.open!;
  }
}

const queue: WeakRef<Packed>[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

export function packSome(ms = SLICE) {
  timer = undefined;
  const t0 = performance.now();
  while (queue.length && performance.now() - t0 < ms) queue.pop()!.deref()?.pack();
  if (queue.length) later();
  else if (scratch.length > 1 << 18) scratch = new Float32Array(0);
}
function wait(p: Packed) { queue.push(new WeakRef(p)); later(); }
function later() { timer ??= setTimeout(packSome, REST); (timer as { unref?(): void }).unref?.(); }

export const READ: ReadonlySet<string> = new Set(['cheer', 'notify', 'select', 'ooh', 'back', 'cash', 'buy']);

export const packable = (ac: BaseAudioContext, def: SoundDef | undefined) => live.has(ac) && !!def && !def.loop && !READ.has(def.name);

export function packed(ac: BaseAudioContext | null | undefined, b: AudioBuffer, def?: SoundDef): AudioBuffer {
  if (!ac || !live.has(ac) || def?.loop || (def && READ.has(def.name)) || b.length < LEAST || b.length * b.numberOfChannels > MOST || (b as unknown) instanceof Packed) return b;
  const p = new Packed(ac, b);
  wait(p);
  return p as unknown as AudioBuffer;
}

export const playable = (b: AudioBuffer): AudioBuffer => ((b as unknown) instanceof Packed ? (b as unknown as Packed).expand() : b);

export async function measured<T>(b: AudioBuffer, measure: (b: AudioBuffer) => T | Promise<T>): Promise<T> {
  if (!((b as unknown) instanceof Packed)) return measure(b);
  const p = b as unknown as Packed;
  p.reading++;
  try { return await measure(p.expand()); } finally { p.reading--; }
}
