
import type { XZ } from '../../../core/data.ts';
import { edgeDist, inPoly, inRect, nearestEdge, segDist } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { HeroStair } from '../hero-stairs.ts';
import { aheadOf, stairGap, type WalkStair } from './walkstair-spec.ts';
import { treadsOf, type Tread } from './walkstair-treads.ts';

type P = { x: number; y: number; z: number };
type Soup = { v: ArrayLike<number>; i: ArrayLike<number> };

const TAKEN = 0.15, OFF = 0.06;
const EDGE = 0.3, HELD = 0.6;
const JUMP = 1.4, UNDER = 0.5;

interface Traced { n: number; own: Map<WalkStair, Tread[]>; other: Map<HeroStair, Tread[]> }
const traced = new WeakMap<HeroSpec, Traced>();

const offWell = (w: WalkStair, x: number, z: number) => (inPoly([w.well], x, z) ? 0 : edgeDist([w.well], x, z));
const onTread = (list: readonly Tread[], p: P, pad: number) => list.some((t) => inRect(t.box, p.x, p.z, pad) && p.y > t.lo - UNDER && p.y < t.hi + JUMP);

function treads(spec: HeroSpec, w: WalkStair, soup: Soup | null | undefined) {
  if (!soup?.i.length) return null;
  let t = traced.get(spec);
  if (t?.n !== soup.i.length) traced.set(spec, (t = { n: soup.i.length, own: new Map(), other: new Map() }));
  let own = t.own.get(w);
  if (!own) {
    const k: HeroStair = { at: w.hop.at, to: { ...w.hop.to, at: w.at, y: w.y }, well: [w.well] };
    own = treadsOf(spec, k, soup.v, soup.i);
    if (offWell(w, ...w.hop.at.at) > EDGE) own = [...own, ...treadsOf(spec, { at: k.at, to: k.to }, soup.v, soup.i)];
    t.own.set(w, own);
  }
  return { t, own, soup };
}

function elsewhere(spec: HeroSpec, w: WalkStair, p: P, soup: Soup | null | undefined) {
  const q = treads(spec, w, soup);
  if (!q?.own.length || onTread(q.own, p, EDGE)) return false;
  return spec.stairs.some((k) => {
    const lo = Math.min(k.at.y, k.to.y), hi = Math.max(k.at.y, k.to.y);
    if (k.at.level === k.to.level || p.y <= lo + TAKEN || p.y >= hi - TAKEN) return false;
    let list = q.t.other.get(k);
    if (!list) q.t.other.set(k, (list = treadsOf(spec, k, q.soup.v, q.soup.i)));
    return onTread(list, p, 0);
  });
}

export function onFlight(spec: HeroSpec, w: WalkStair, p: P, held = false, soup?: Soup | null) {
  if (w.level) return false;
  const foot = w.hop.at, rise = Math.abs(w.y - foot.y), up = (p.y - foot.y) * (w.up ? 1 : -1);
  if (up < (held ? OFF : TAKEN) || up > rise + (w.up ? JUMP : UNDER)) return false;
  const pad = held ? HELD : EDGE, off = offWell(w, p.x, p.z);
  let over = off <= pad;
  if (!over && offWell(w, ...foot.at) > EDGE) {
    const e = nearestEdge([w.well], ...foot.at), to: XZ = [e.x, e.z];
    over = segDist(p.x, p.z, foot.at, to).d <= w.width / 2 + pad;
  }
  if (!over && aheadOf(w, p.x, p.z) <= pad) {
    const q = treads(spec, w, soup);
    over = !!q && onTread(q.own, p, pad);
  }
  return over && (held || !elsewhere(spec, w, p, soup));
}

export class OnStair {
  private on: WalkStair | null = null;

  take(w: WalkStair) { this.on = w.level ? null : w; }
  reset() { this.on = null; }
  get now() { return this.on; }

  follow(spec: HeroSpec, list: readonly WalkStair[], p: P, soup?: Soup | null, level?: number): WalkStair | null {
    if (this.on && list.includes(this.on) && onFlight(spec, this.on, p, true, soup)) return this.on;
    const on = list.filter((w) => onFlight(spec, w, p, false, soup));
    this.on = on.find((w) => w.hop.to.level === level) ?? on.sort((a, b) => stairGap(a, p) - stairGap(b, p))[0] ?? null;
    return this.on;
  }
}
