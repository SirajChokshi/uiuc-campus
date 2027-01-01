import { Beds } from './stpeak-beds.ts';

const SPAN = 2, AHEAD = 6, TICK = 500;

const tracks = new WeakMap<AudioBuffer, Track>();
export const trackOf = (b: AudioBuffer | null | undefined) => (b ? tracks.get(b) : undefined);
const gone = typeof FinalizationRegistry === 'undefined' ? null : new FinalizationRegistry<{ beds: Beds; file: number }>(({ beds, file }) => beds.drop(file));

export async function openTrack(ac: BaseAudioContext | undefined, path: string, data: ArrayBuffer, refetch: () => Promise<ArrayBuffer>): Promise<AudioBuffer | null> {
  const beds = ac && /\.ogg$/i.test(path) ? Beds.open(ac) : null;
  if (!ac || !beds) return null;
  const size = data.byteLength, o = await beds.hold(data);
  if (!o) return null;
  const t = new Track(ac, beds, o.file, o.length, o.channels, size, refetch);
  const b = { length: o.length, sampleRate: ac.sampleRate, numberOfChannels: o.channels, duration: o.length / ac.sampleRate } as AudioBuffer;
  tracks.set(b, t);
  gone?.register(t, { beds, file: o.file });
  return b;
}

class Track {
  readonly ac: BaseAudioContext; readonly beds: Beds; readonly file: number; readonly length: number; readonly channels: number; readonly size: number;
  private refetch: () => Promise<ArrayBuffer>;
  constructor(ac: BaseAudioContext, beds: Beds, file: number, length: number, channels: number, size: number, refetch: () => Promise<ArrayBuffer>) {
    this.ac = ac; this.beds = beds; this.file = file; this.length = length; this.channels = channels; this.size = size; this.refetch = refetch;
  }
  whole() { return this.refetch().then((d) => this.ac.decodeAudioData(d)).catch(() => null); }
}

export class TrackSource {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  private t: Track;
  private dest: AudioNode | null = null;
  private reader: number;
  private srcs = new Map<AudioBufferSourceNode, number>();
  private spare: AudioBuffer[] = [];
  private zero = 0; private from = 0; private next = 0;
  private until = Infinity;
  private busy = false; private done = false;
  private timer: ReturnType<typeof setInterval> | undefined;
  private ender: ReturnType<typeof setTimeout> | undefined;

  constructor(t: Track) { this.t = t; this.reader = t.beds.id(); }

  private get rate() { return this.t.ac.sampleRate; }
  private get now() { return Math.round(this.t.ac.currentTime * this.rate); }
  private get left() { return this.t.length - this.from; }
  get held() { return (this.srcs.size + this.spare.length) * SPAN * this.rate * this.t.channels * 4; }

  connect(to: AudioNode) { this.dest = to; return to; }
  disconnect() { this.dispose(); }

  start(at: number, offset = 0) {
    this.zero = Math.max(this.now, Math.round(at * this.rate));
    this.from = Math.min(this.left - 1, Math.max(0, Math.round(offset * this.rate)));
    this.timer = setInterval(() => this.fill(), TICK);
    (this.timer as { unref?(): void }).unref?.();
    this.fill();
  }

  stop(at: number) {
    if (this.done || at >= this.until) return;
    this.until = at;
    for (const [s, f] of this.srcs) {
      if (f / this.rate >= at) { s.onended = null; s.disconnect(); s.buffer = null; this.srcs.delete(s); } else s.stop(at);
    }
    this.endAt(at);
  }

  private endAt(at: number) {
    clearTimeout(this.ender);
    this.ender = setTimeout(() => { if (this.t.ac.currentTime < at) this.endAt(at); else this.end(); }, Math.max(0, at - this.t.ac.currentTime) * 1000 + 50);
    (this.ender as { unref?(): void }).unref?.();
  }

  fill() {
    if (this.done || this.busy) return;
    const rate = this.rate, now = this.now;
    if ((this.zero + this.next - now) / rate > AHEAD) return;
    if (this.next > 0 && this.zero + this.next < now) this.next = now + Math.round(0.05 * rate) - this.zero;
    const at = this.next, n = Math.min(Math.round(SPAN * rate), this.left - at);
    if (n <= 0) { if (now >= this.zero + this.left && !this.srcs.size) this.end(); return; }
    if ((this.zero + at) / rate >= this.until) return;
    this.busy = true; this.next = at + n;
    void this.t.beds.read(this.t.file, this.reader, this.from + at, n, n === Math.round(SPAN * rate) ? this.spare.pop() : undefined).then((b) => {
      if (this.done) { this.t.beds.close(this.reader); return; }
      if (!b) { this.fallBack(at); return; }
      this.busy = false;
      let f = this.zero + at, skip = 0;
      if (f < this.now) { skip = this.now - f + Math.round(0.02 * rate); f += skip; }
      if (skip < n && f / rate < this.until) this.place(b, f, skip / rate, at + n >= this.left);
      this.fill();
    });
  }

  private place(b: AudioBuffer, f: number, skip: number, last: boolean) {
    const src = this.t.ac.createBufferSource();
    src.buffer = b; src.connect(this.dest!);
    this.srcs.set(src, f);
    src.onended = () => {
      this.srcs.delete(src); src.disconnect(); src.buffer = null;
      if (last) { this.end(); return; }
      this.spare.push(b);
      this.fill();
    };
    src.start(f / this.rate, skip);
    if (this.until < Infinity) src.stop(this.until);
  }

  private fallBack(at: number) {
    clearInterval(this.timer);
    void this.t.whole().then((b) => {
      if (this.done) return;
      if (!b) { this.end(); return; }
      const f = Math.max(this.zero + at, this.now + Math.round(0.05 * this.rate)), pos = (this.from + f - this.zero) / this.rate;
      if (pos >= b.duration || f / this.rate >= this.until) { this.endAt(Math.min(this.until, f / this.rate)); return; }
      this.place(b, f, pos, true);
    });
  }

  private end() { if (this.done) return; this.dispose(); this.onended?.(); }

  private dispose() {
    if (this.done) return;
    this.done = true;
    clearInterval(this.timer); clearTimeout(this.ender);
    for (const s of this.srcs.keys()) { s.onended = null; try { s.stop(); } catch {   } s.disconnect(); s.buffer = null; }
    this.srcs.clear(); this.spare = [];
    this.t.beds.close(this.reader);
  }
}

export function trackSource(ac: BaseAudioContext, b: AudioBuffer): AudioBufferSourceNode {
  const t = trackOf(b), src = t ? (new TrackSource(t) as unknown as AudioBufferSourceNode) : ac.createBufferSource();
  src.buffer = b;
  return src;
}

export const trackBytes = (b: AudioBuffer) => trackOf(b)?.size ?? b.length * b.numberOfChannels * 4;
export const sourceBytes = (s: AudioBufferSourceNode) => ((s as unknown) instanceof TrackSource ? (s as unknown as TrackSource).held : s.buffer ? trackBytes(s.buffer) : 0);
