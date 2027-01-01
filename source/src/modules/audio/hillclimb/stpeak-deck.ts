import { framesAt, readAt, type Source } from '../adaptive/source.ts';
import { meter, type Level } from './fzarrive-meter.ts';

export type Ask =
  | { kind: 'open'; file: number; bytes: ArrayBuffer; rate: number;   bare?: boolean }
  | { kind: 'read'; file: number; reader: number; at: number; n: number }
  | { kind: 'close'; reader: number }
  | { kind: 'drop'; file: number };
export interface Opened extends Level { length: number; channels: number }
export type Answer = Opened | Float32Array[] | null;

interface File { bytes: Uint8Array; rate: number; length: number; channels: number }

const MEASURED = 20;

export class Decks {
  private open: (b: Uint8Array) => Source | null;
  private files = new Map<number, File>();
  private readers = new Map<number, { file: number; src: Source }>();

  constructor(open: (b: Uint8Array) => Source | null) { this.open = open; }

  handle(a: Ask): Answer {
    switch (a.kind) {
      case 'open': return this.add(a.file, new Uint8Array(a.bytes), a.rate, a.bare);
      case 'read': return this.read(a.file, a.reader, a.at, a.n);
      case 'close': this.close(a.reader); return null;
      case 'drop':
        for (const [id, r] of this.readers) if (r.file === a.file) this.close(id);
        this.files.delete(a.file);
        return null;
      default: { const never: never = a; return never; }
    }
  }

  private add(id: number, bytes: Uint8Array, rate: number, bare = false): Opened | null {
    const src = this.open(bytes);
    if (!src) return null;
    try {
      const length = framesAt(src, rate), channels = Math.min(2, src.channels);
      if (!(length > 0)) return null;
      if (bare) { this.files.set(id, { bytes, rate, length, channels }); return { length, channels, l: 0, pk: 0 }; }
      const ch = cut(src, rate, length, channels, 0, Math.min(length, Math.trunc(rate * MEASURED)));
      this.files.set(id, { bytes, rate, length, channels });
      return { length, channels, ...meter(ch, rate, true) };
    } finally { src.close(); }
  }

  private read(file: number, reader: number, at: number, n: number) {
    const f = this.files.get(file);
    if (!f) return null;
    let r = this.readers.get(reader);
    if (!r) {
      const src = this.open(f.bytes);
      if (!src) return null;
      this.readers.set(reader, (r = { file, src }));
    }
    return cut(r.src, f.rate, f.length, f.channels, at % f.length, n);
  }

  private close(id: number) { this.readers.get(id)?.src.close(); this.readers.delete(id); }
}

function cut(src: Source, rate: number, length: number, channels: number, at: number, n: number) {
  const l = new Float32Array(n), r = new Float32Array(n);
  readAt(src, rate, at, n, l, r, length);
  return channels > 1 ? [l, r] : [l];
}
