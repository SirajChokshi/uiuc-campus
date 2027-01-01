
import type * as THREE from 'three';
import { compressor } from '../../../core/slim/compress.ts';
import type { Skin } from '../material.ts';
import type { Part } from '../model.ts';
import { isPadded, padLevel, padOn, straight } from './pad.ts';
import { naming, printOfSource, ragged, whole } from './prints.ts';

type Any = any;
export type Pixels = { width: number; height: number; close?: () => void };
const SLOTS = ['map', 'orm', 'normal'] as const;
type Slot = (typeof SLOTS)[number];

interface Lent { t: THREE.Texture; key: string; users: number }

let host: object | null = null;
const pool = new Map<string, Lent>(), lent = new WeakMap<THREE.Texture, Lent>();
const waiting = new WeakMap<THREE.Texture, string>();
export const shareStats = { joined: 0, padded: 0, texels: 0 };

function on() {
  const c = compressor();
  if (!c) return false;
  if (host !== c) {
    const r = c.shared().r as Any;
    if (typeof r?.initTexture !== 'function' || !padOn(r)) return false;
    host = c; pool.clear();
  }
  return true;
}

export const skinPlanner = (inner: Parameters<typeof naming>[0]) => naming(inner, () => (on() ? true : null));

export function shrunkSize(w: number, h: number, most: number): [number, number] {
  return ragged(w, h) && on() ? [whole(w, most), whole(h, most)] : [w, h];
}

const live = (p: Pixels | null | undefined): p is Pixels => !!p && typeof p.close === 'function' && p.width > 0;

const keyOf = (t: THREE.Texture, print: string, p: Pixels, fine: boolean) =>
  [print, p.width, p.height, +isPadded(t.source), +fine, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.format, t.type, t.mapping, +t.generateMipmaps, +t.premultiplyAlpha].join('|');

export function shareLevel(parts: Part[]) {
  if (!on()) return;
  shareStats.padded += padLevel(parts);
  const fine = new Map<THREE.Texture, boolean>(), over = new Map<object, number>();
  for (const { skin: s } of parts) if (s) for (const k of SLOTS) { const t = s[k]; if (t) fine.set(t, !!fine.get(t) || !!s.finish); }
  for (const t of fine.keys()) over.set(t.source, (over.get(t.source) ?? 0) + 1);
  for (const [t, f] of fine) {
    const x = t as Any, p = t.image as Pixels, print = printOfSource(t.source);
    if (!print || over.get(t.source)! > 1 || !live(p) || t.flipY || !straight(t) || !(t.version > 0) || x.isCompressedTexture || x.isDataTexture || t.mipmaps.length || t.onUpdate) continue;
    waiting.set(t, keyOf(t, print, p, f));
  }
}

export function joinSkins(parts: Part[], maps: Iterable<THREE.Texture>, join: (held: THREE.Texture, spare: Pixels) => boolean | 'kept', can: (t: THREE.Texture) => boolean) {
  const keys = new Map<THREE.Texture, string>();
  for (const t of maps) { const k = waiting.get(t); if (k !== undefined) { keys.set(t, k); waiting.delete(t); } }
  if (!keys.size) return false;
  const mine = new Set<Lent>(), swap = new Map<THREE.Texture, THREE.Texture>();
  for (const [t, key] of keys) {
    const p = t.image as Pixels;
    if (!live(p) || !can(t)) continue;
    const l = pool.get(key);
    if (!l) { const made = { t, key, users: 1 }; pool.set(key, made); lent.set(t, made); mine.add(made); continue; }
    const n = p.width * p.height;
    if (mine.has(l)) p.close!();
    else {
      const got = join(l.t, p);
      if (!got) continue;
      if (got !== 'kept') p.close!();
      l.users++; mine.add(l);
    }
    shareStats.joined++; shareStats.texels += n;
    swap.set(t, l.t);
    t.dispose();
  }
  if (swap.size) for (const { skin: s } of parts) if (s) for (const k of SLOTS) { const t = s[k], to = t && swap.get(t); if (to) (s as Pick<Skin, Slot>)[k] = to; }
  return swap.size > 0;
}

export function stillLent(t: THREE.Texture) {
  const l = lent.get(t);
  if (!l) return false;
  if (--l.users > 0) return true;
  lent.delete(t);
  if (pool.get(l.key) === l) pool.delete(l.key);
  return false;
}
