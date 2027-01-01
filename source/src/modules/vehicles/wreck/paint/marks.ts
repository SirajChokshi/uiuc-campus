import type { Blow } from '../api.ts';
import { WIDEST } from '../dents/field.ts';
import { SLOT, type Wreck } from '../state.ts';
import { clamp, FACE, packHead, packHit, packRub, packRubColours, readHit, STUFF, type Head, type Hit, type Rub } from './code.ts';

const AT = SLOT.paint * 4;
const FACE_OF = [FACE.front, FACE.front, FACE.rear, FACE.rear, FACE.left, FACE.left, FACE.right, FACE.right];

export const faceOf = (nx: number, nz: number) => (Math.abs(nz) >= Math.abs(nx) ? (nz < 0 ? FACE.front : FACE.rear) : nx < 0 ? FACE.left : FACE.right);

export function rideOf(h: number, r = 0.34) { return clamp(0.6 + (h - 1.45) * 0.25 + (r - 0.34) * 0.5, 0.5, 0.9); }

export function trailOf(b: Pick<Blow, 'z' | 'nx' | 'nz' | 'amount' | 'spread'>) {
  if (Math.abs(b.nx) < 0.6 || b.amount < 0.08) return null;
  const glance = 1 - clamp((b.amount - 0.3) / 0.2, 0, 1);
  if (glance <= 0.1) return null;
  const half = Math.min(b.spread || 0.4, 0.6), len = 0.5 + glance * (0.8 + b.amount * 2.5);
  return { side: Math.sign(b.nx), from: b.z - half, to: b.z + len, way: 1, strength: clamp(0.3 + b.amount * 1.3, 0, 0.75) * (0.4 + 0.6 * glance) };
}

export class PaintMarks {
  readonly head: Head;
  readonly hl: number;
  readonly hw: number;
  readonly rubs: [Rub | null, Rub | null] = [null, null];
  private hits = new Map<Blow, number>();
  private loose = new Float32Array(8);
  private seen = new Float32Array(8);
  private rev = -1;
  private fade = -1;
  private dirty = true;
  immune = false;

  constructor(w: Wreck) {
    const s = w.car.spec, heavy = s.l > 7 || s.mass > 4000;
    this.hl = s.l / 2; this.hw = s.w / 2;
    const lamp = w.car.model?.head?.[1] || 0.72;
    this.head = { fade: 1, keep: 0, heavy, bumper: heavy ? 0.4 : clamp(lamp - 0.08, 0.52, 0.8), ride: rideOf(s.h, s.r) };
  }

  hit(w: Wreck, b: Blow, stuff: number, colour: number, share = 1, restored = false) {
    if (restored) this.loose.fill(0);
    const lift = Math.abs(b.y - 0.6) < 0.15 ? 0 : b.y - this.head.ride;
    const h: Hit = { stuff, colour, spread: b.spread, lift };
    for (const o of this.hits.keys()) if (!w.blows.includes(o)) this.hits.delete(o);
    this.hits.set(b, packHit(h));
    this.seen.set(w.zones);
    this.dirty = true;
    const t = trailOf(b);
    if (t && stuff !== STUFF.soft) this.rub(t.side, t.from, t.to, t.way, t.strength * share, stuff, colour);
  }

  worn(w: Wreck, k: number, restored = false) {
    if (k < 1) {
      for (let i = 0; i < 8; i++) this.loose[i] *= k;
      for (let i = 0; i < 2; i++) { const r = this.rubs[i]; if (r && (r.strength *= k) < 0.03) this.rubs[i] = null; }
    } else if (!restored) for (let i = 0; i < 8; i++) this.loose[i] = Math.min(1, this.loose[i] + Math.max(0, w.zones[i] - this.seen[i]));
    this.seen.set(w.zones);
    this.dirty = true;
  }

  rub(side: number, z0: number, z1: number, way: number, strength: number, stuff: number, colour: number, lift = 0) {
    const i = side < 0 ? 0 : 1, lim = this.hl - 0.1;
    const from = clamp(Math.min(z0, z1), -lim, lim), to = clamp(Math.max(z0, z1), -lim, lim);
    strength = clamp(strength, 0, 1);
    if (strength <= 0.02 || to - from < 0.05) return;
    const r = this.rubs[i];
    if (!r) this.rubs[i] = { from, to, way, strength, stuff, colour, lift };
    else if (from < r.to + 0.6 && to > r.from - 0.6) {
      if (strength >= r.strength * 0.8 && (stuff === STUFF.paint || r.stuff !== STUFF.paint || strength > r.strength)) { r.stuff = stuff; r.colour = colour; }
      if (strength > r.strength) r.way = way;
      r.from = Math.min(r.from, from); r.to = Math.max(r.to, to); r.strength = Math.max(r.strength, strength);
    } else if (strength * (to - from) > r.strength * (r.to - r.from)) {
      Object.assign(r, { from, to, way, strength, stuff, colour, lift });
    } else return;
    this.dirty = true;
  }

  pack(w: Wreck, fade = 1) {
    const f = Math.round(clamp(fade, 0, 1) * 15);
    if (!this.dirty && this.rev === w.rev && this.fade === f) return;
    this.dirty = false; this.rev = w.rev; this.fade = f;
    const d = w.data;
    if (this.immune || f === 0 || (!w.blows.length && !this.rubs[0] && !this.rubs[1])) { d.fill(0, AT, AT + 8); return; }
    let struck = 0, keep = 0;
    for (let i = 0; i < 4; i++) {
      const o = (SLOT.blows + i) * 4;
      d[AT + 1 + i] = 0;
      if (d[o + 2] <= 0) continue;
      let found: Blow | undefined, near = 1.5;
      for (const b of w.blows) {
        const off = Math.abs(b.x - d[o]) + Math.abs(b.z - d[o + 1]) + Math.min(0.4, Math.abs(b.amount - d[o + 2]) * 2);
        if (off < near) { near = off; found = b; }
      }
      const nx = Math.sin(d[o + 3]), nz = Math.cos(d[o + 3]);
      if (Math.abs(nz) > 0.35) struck |= 1 << (nz < 0 ? FACE.front : FACE.rear);
      if (Math.abs(nx) > 0.35) {
        struck |= 1 << (nx < 0 ? FACE.left : FACE.right);
        if (Math.abs(d[o + 1]) > this.hl * 0.45) struck |= 1 << (d[o + 1] < 0 ? FACE.front : FACE.rear);
      }
      const code = (found && this.hits.get(found)) ?? packHit({ stuff: STUFF.concrete, colour: 0, spread: found?.spread ?? 0.45, lift: 0 });
      const dent = d[SLOT.dents * 4 + 4] ? ((d[SLOT.dents * 4 + i] % 256) / 255) * WIDEST : 0;
      d[AT + 1 + i] = dent && Math.abs(dent - (found?.spread ?? 0.45)) > 0.02 ? packHit({ ...readHit(code), spread: dent }) : code;
    }
    for (const b of w.blows) struck |= 1 << faceOf(b.nx, b.nz);
    for (let i = 0; i < 8; i++) {
      const bit = 1 << FACE_OF[i];
      if (w.zones[i] > 0.02 && (!(struck & bit) || this.loose[i] > 0.08)) keep |= bit;
    }
    this.head.keep = keep; this.head.fade = f / 15;
    d[AT] = packHead(this.head);
    d[AT + 5] = packRub(this.rubs[0], this.hl); d[AT + 6] = packRub(this.rubs[1], this.hl);
    d[AT + 7] = packRubColours(this.rubs[0], this.rubs[1]);
  }
}
