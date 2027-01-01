
import type { SoundDef } from '../catalog.ts';
import type { Answer, Ask, Opened } from './stpeak-deck.ts';
import { canPrepare } from './fzarrive-early.ts';
import { gainFor } from './fzarrive-meter.ts';

const LONG = 25;
const SPAN = 2, AHEAD = 6, TICK = 0.5;
const OPENING = 1;
const LEAD = 0.05, RISE = 0.04;

export type Send = (ask: Ask) => Promise<Answer>;
type Samples = Float32Array<ArrayBuffer>;

export function streams(def: SoundDef | undefined, path: string, seconds: number | undefined) {
  return !!def?.loop && def.bus === 'ambience' && def.name.startsWith('amb_') && /\.ogg$/i.test(path) && (seconds ?? 0) >= LONG;
}

function threaded(): Send | null {
  let w: Worker;
  try { w = new Worker(new URL('./stpeak-deck-worker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
  const waiting = new Map<number, (a: Answer) => void>();
  let next = 0, dead = false;
  w.onmessage = (e: MessageEvent<{ id: number; out: Answer }>) => { waiting.get(e.data.id)?.(e.data.out); waiting.delete(e.data.id); };
  w.onerror = (e) => {
    e.preventDefault?.();
    dead = true; w.terminate();
    for (const f of waiting.values()) f(null);
    waiting.clear();
  };
  return (ask) => new Promise((ok) => {
    if (dead) return ok(null);
    waiting.set(++next, ok);
    w.postMessage({ id: next, ask });
  });
}

const beds = new WeakMap<AudioBuffer, Bed>();
const shared = new WeakMap<BaseAudioContext, Beds | null>();
export const bedOf = (b: AudioBuffer): Bed | undefined => beds.get(b);

interface Stretch { at: number; buffer: AudioBuffer }

export class Beds {
  private ac: BaseAudioContext;
  private send: Send;
  private files = new Map<string, Promise<Bed | null>>();
  private serial = 0;
  private opening: Promise<unknown> = Promise.resolve();
  private playing = new Set<BedPlayer>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(ac: BaseAudioContext, send: Send) { this.ac = ac; this.send = send; }

  static open(ac: BaseAudioContext): Beds | null {
    if (shared.has(ac)) return shared.get(ac)!;
    if (typeof Worker === 'undefined' || typeof AudioContext === 'undefined' || !(ac instanceof AudioContext) || !canPrepare()) return null;
    const send = threaded(), b = send && new Beds(ac, send);
    shared.set(ac, b);
    return b;
  }
  static share(ac: BaseAudioContext, b: Beds) { shared.set(ac, b); }

  async hold(bytes: ArrayBuffer): Promise<(Opened & { file: number }) | null> {
    const file = ++this.serial, o = (await this.send({ kind: 'open', file, bytes, rate: this.ac.sampleRate, bare: true })) as Opened | null;
    return o && { ...o, file };
  }
  drop(file: number) { void this.send({ kind: 'drop', file }); }

  async load(path: string, data: ArrayBuffer, level: number, refetch: () => Promise<ArrayBuffer>): Promise<{ buffer: AudioBuffer; gain: number } | null> {
    let p = this.files.get(path);
    if (!p) this.files.set(path, (p = this.add(data, refetch)));
    const bed = await p;
    if (!bed) { this.files.delete(path); return null; }
    return { buffer: bed.buffer, gain: gainFor(bed.level, level) };
  }

  private async add(data: ArrayBuffer, refetch: () => Promise<ArrayBuffer>) {
    const file = ++this.serial;
    const job = this.opening.then(() => this.send({ kind: 'open', file, bytes: data, rate: this.ac.sampleRate }));
    this.opening = job;
    const o = (await job) as Opened | null;
    if (!o) return null;
    const bed = new Bed(this, this.ac, file, o, refetch);
    await bed.prepare();
    if (!bed.ready) { void this.send({ kind: 'drop', file }); return null; }
    beds.set(bed.buffer, bed);
    return bed;
  }

  id() { return ++this.serial; }

  async read(file: number, reader: number, at: number, n: number, into?: AudioBuffer): Promise<AudioBuffer | null> {
    const ch = (await this.send({ kind: 'read', file, reader, at, n })) as Samples[] | null;
    if (!ch) return null;
    const b = into ?? this.ac.createBuffer(ch.length, n, this.ac.sampleRate);
    ch.forEach((c, i) => { b.copyToChannel(c, i); (c.buffer as ArrayBuffer & { transfer?(n: number): ArrayBuffer }).transfer?.(0); });
    return b;
  }
  close(reader: number) { void this.send({ kind: 'close', reader }); }

  join(p: BedPlayer) {
    this.playing.add(p);
    this.timer ??= setInterval(() => { for (const q of this.playing) q.fill(); }, TICK * 1000);
  }
  leave(p: BedPlayer) {
    this.playing.delete(p);
    if (!this.playing.size) { clearInterval(this.timer); this.timer = undefined; }
  }
}

export class Bed {
  readonly buffer: AudioBuffer;
  readonly level: Opened;
  readonly span: number;
  ready: Stretch | null = null;
  private whole: Promise<AudioBuffer | null> | null = null;
  private all: Beds;
  private ac: BaseAudioContext;
  private file: number;
  private refetch: () => Promise<ArrayBuffer>;

  constructor(all: Beds, ac: BaseAudioContext, file: number, o: Opened, refetch: () => Promise<ArrayBuffer>) {
    this.refetch = refetch; this.all = all; this.ac = ac; this.file = file; this.level = o;
    this.buffer = ac.createBuffer(o.channels, 1, ac.sampleRate);
    this.span = Math.round(SPAN * ac.sampleRate);
  }

  async prepare() {
    const at = Math.floor(Math.random() * this.level.length * 0.95), reader = this.all.id();
    const buffer = await this.read(reader, at, Math.round(OPENING * this.ac.sampleRate));
    this.all.close(reader);
    if (buffer) this.ready = { at, buffer };
  }

  read(reader: number, at: number, n = this.span, into?: AudioBuffer) { return this.all.read(this.file, reader, at % this.level.length, n, into); }

  entire() {
    return (this.whole ??= (async () => {
      const reader = this.all.id(), b = await this.read(reader, 0, this.level.length);
      this.all.close(reader);
      if (b) return b;
      return this.refetch().then((d) => this.ac.decodeAudioData(d)).catch(() => { this.whole = null; return null; });
    })());
  }

  play(dest: AudioNode, start: number, loop: boolean, pitch: number, ended: () => void) {
    return new BedPlayer(this.all, this.ac, this, dest, start, loop, pitch, ended);
  }
}

export class BedPlayer {
  private all: Beds;
  private ac: BaseAudioContext;
  private bed: Bed;
  private out: GainNode;
  private reader: number;
  private loop: boolean;
  private ended: () => void;
  private srcs = new Map<AudioBufferSourceNode, number>();
  private spare: AudioBuffer[] = [];
  private zero = 0;
  private next = 0;
  private begun = false;
  private busy = false;
  private until = Infinity;
  private done = false;
  private pitch: number;
  private whole: AudioBufferSourceNode | null = null;
  private turning = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(all: Beds, ac: BaseAudioContext, bed: Bed, dest: AudioNode, start: number, loop: boolean, pitch: number, ended: () => void) {
    this.all = all; this.ac = ac; this.bed = bed; this.loop = loop; this.pitch = pitch; this.ended = ended;
    this.reader = all.id();
    this.out = ac.createGain(); this.out.connect(dest);
    this.zero = Math.round(start * ac.sampleRate);
    all.join(this);
    const first = bed.ready;
    this.next = first?.at ?? Math.floor(Math.random() * bed.level.length * 0.95);
    if (!loop || pitch !== 1) { this.next = loop ? this.next : 0; this.turn(); return; }
    if (first) {
      bed.ready = null;
      void bed.prepare();
      this.begun = true;
      this.place(first.buffer);
    }
    this.fill();
  }

  private get now() { return Math.round(this.ac.currentTime * this.ac.sampleRate); }
  private time(frame: number) { return frame / this.ac.sampleRate; }

  fill() {
    if (this.done || this.busy || this.turning) return;
    const rate = this.ac.sampleRate, due = this.time(this.zero);
    if (due >= this.until || (this.begun && due - this.ac.currentTime > AHEAD)) return;
    this.busy = true;
    void this.bed.read(this.reader, this.next, this.bed.span, this.spare.pop()).then((b) => {
      this.busy = false;
      if (this.done || this.turning) return;
      if (!b) { this.turn(); return; }
      const now = this.now;
      if (this.zero < now || (!this.begun && this.zero < now + LEAD * rate)) {
        this.zero = now + Math.round(LEAD * rate);
        const t = this.time(this.zero);
        this.out.gain.setValueAtTime(0, t); this.out.gain.linearRampToValueAtTime(1, t + RISE);
      }
      this.begun = true;
      if (this.time(this.zero) < this.until) this.place(b);
      this.fill();
    });
  }

  private place(b: AudioBuffer) {
    const src = this.source(b), at = this.zero;
    this.zero += b.length; this.next = (this.next + b.length) % this.bed.level.length;
    src.onended = () => {
      this.srcs.delete(src); src.disconnect(); src.buffer = null;
      if (b.length === this.bed.span) this.spare.push(b);
      this.fill();
    };
    src.start(this.time(at));
    if (this.until < Infinity) src.stop(this.until);
  }

  private source(b: AudioBuffer) {
    const src = this.ac.createBufferSource();
    src.buffer = b; src.connect(this.out);
    this.srcs.set(src, this.zero);
    return src;
  }

  setPitch(p: number) {
    this.pitch = p;
    if (this.whole) this.whole.playbackRate.setTargetAtTime(p, this.ac.currentTime, 0.04);
    else this.turn();
  }

  private turn() {
    if (this.turning || this.done) return;
    this.turning = true;
    void this.bed.entire().then((b) => {
      if (this.done) return;
      if (!b) { this.end(); return; }
      const rate = this.ac.sampleRate, len = b.length;
      let at = this.zero, from = this.next;
      if (!this.begun) at = Math.max(at, this.now + Math.round(LEAD * rate));
      else if (this.pitch !== 1 || at < this.now) {
        at = this.now + Math.round(LEAD * rate);
        from = (((this.next - (this.zero - at)) % len) + len) % len;
        for (const [s, f] of this.srcs) { if (f >= at) { s.onended = null; s.disconnect(); this.srcs.delete(s); } else s.stop(this.time(at)); }
      }
      if (this.time(at) >= this.until) return;
      this.zero = at;
      const src = (this.whole = this.source(b));
      src.loop = this.loop; src.playbackRate.value = this.pitch;
      src.onended = () => { if (!this.loop) this.end(); };
      src.start(this.time(at), from / rate);
      if (this.until < Infinity) src.stop(this.until);
    });
  }

  stop(t: number) {
    if (this.done) return;
    this.until = t;
    for (const [s, f] of this.srcs) {
      if (this.time(f) >= t) { s.onended = null; s.disconnect(); this.srcs.delete(s); } else s.stop(t);
    }
    this.waitFor(t);
  }

  private waitFor(t: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (this.ac.currentTime < t) this.waitFor(t); else this.end(); }, Math.max(0, t - this.ac.currentTime) * 1000 + 50);
  }

  private end() {
    if (this.done) return;
    this.dispose();
    this.ended();
  }

  dispose() {
    if (this.done) return;
    this.done = true;
    clearTimeout(this.timer);
    for (const s of this.srcs.keys()) { s.onended = null; try { s.stop(); } catch {   } s.disconnect(); s.buffer = null; }
    this.srcs.clear(); this.spare = [];
    this.out.disconnect();
    this.all.close(this.reader);
    this.all.leave(this);
  }
}
