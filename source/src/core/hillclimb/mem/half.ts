import type { Encoder, Offer } from '../../slim/compress.ts';
import { bytesOf, type Encoded, type Pace, type Shape, type Use } from '../../slim/compress-gpu.ts';
import { KernelEncoder } from '../../slim/kernel-gpu.ts';
import { HalfEncoder, type Half } from './half-gpu.ts';

type Any = any;

export interface Halver { encode(kind: Half, src: Any, s: Shape, use: Use, pace?: Pace, label?: string): Promise<Encoded | false | null> }
export interface Halving extends Encoder { encode(src: Any, s: Shape, use: Use, pace?: Pace, label?: string, offer?: Offer): Promise<Encoded | null> }

export function halfFor(s: Shape, use: Use, offer: Offer): Half | null {
  if (offer.split || use.covered) return null;
  if (use.mask === 1) return s.srgb ? null : 'bc4';
  return use.apart >= s.layers && (use.mask & 7) !== 0 ? 'bc1' : null;
}

export function halving(e: Encoder & { half?: () => Promise<Halver> }, dev: Any): Halving {
  const make = e.half ?? (e instanceof KernelEncoder ? () => HalfEncoder.open(dev, e.budget) : null);
  if (!make) return e;
  let on = true;
  const off = (err: unknown) => { if (on) console.warn('[compress] half-size blocks off:', err); on = false; return null; };
  const ready = Promise.resolve().then(make).catch(off);
  return {
    get budget() { return e.budget; },
    async encode(src, s, use, pace, label, offer) {
      const kind = on && offer ? halfFor(s, use, offer) : null;
      const half = kind ? await ready : null;
      if (kind && half && on) {
        const got = await half.encode(kind, src, s, use, pace, label).catch(off);
        if (got || (got === null && on)) return got || null;
      }
      return e.encode(src, s, use, pace, label);
    },
  };
}

export const storedBytes = (s: Shape, texture: Any) => bytesOf(s, true) / (/^bc[14]-/.test(texture?.format) ? 2 : 1);
