

import * as THREE from 'three/webgpu';
import type { Host } from '../features.ts';
import { meterPlace } from '../features/grade/authored.ts';
import type { Place } from '../features/herolight/place.ts';
import { T, max, min, type N } from '../tsl.ts';
import { smooth } from '../weather.ts';
import { clamp01, lerp } from './walkin-light-ease.ts';

export const VIEW_IN = {
  day: -0.9, dull: -0.6, night: -0.25,
  near: 0.45,
  from: 3.5, to: 0.3,
  most: 0.8,
};

type Tune = typeof VIEW_IN;
export const offsetAt = (sunY: number, deck: number, t: Tune = VIEW_IN) => lerp(t.night, lerp(t.day, t.dull, clamp01(deck)), smooth(-0.1, 0.25, sunY));

export function adaptedAt(k: number, depth: number, t: Tune = VIEW_IN) {
  const n = t.near * smooth(t.from, t.to, depth);
  return n + (1 - n) * clamp01(k);
}

export const holdAt = (k: number) => 1 - smooth(0.35, 1, k);

export const dimOf = (want: number, live: number, weight: number, t: Tune = VIEW_IN) => Math.min(t.most, Math.max(0, 1 - want / Math.max(live, 1e-4))) * weight;

export class DoorView {
  private held = 0;
  carrier: (() => { readonly dims: boolean; readonly past: N; dim(): N } | undefined) | null = null;
  carried = false;
  get weight() { return this.carried ? +(this.carrier?.()?.dims ?? false) : this.held; }
  ev = 0;
  tune = { ...VIEW_IN };
  private live: N;
  private u: N = T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);

  constructor(live: N = null) { this.live = live; }

  dim(): N {
    if (!this.live) return T.float(0);
    const u = this.u, own = min(max(u.y.div(max(this.live, 1e-4)).oneMinus(), 0), VIEW_IN.most).mul(u.x);
    const c = this.carrier?.();
    return c?.past ? T.select(u.z.greaterThan(0.5), c.dim(), own) : own;
  }

  set(p: Place | null, k: number, depth: number, sunY: number, deck: number) {
    this.held = p ? holdAt(k) : 0;
    if (p && this.held > 0) this.ev = meterPlace(p).base + offsetAt(sunY, deck, this.tune) * (1 - adaptedAt(k, depth, this.tune));
    this.u.value.set(this.held, 2 ** this.ev, this.carried ? 1 : 0, 0);
  }

  carry(on: boolean) { this.carried = on; this.u.value.z = this.carried ? 1 : 0; }

  off(depth: number, sunY: number, deck: number) { return offsetAt(sunY, deck, this.tune) * (1 - adaptedAt(0, depth, this.tune)); }
}

export function doorView(h: Host | undefined): DoorView | null {
  const X = h?.shared?.exposure;
  if (!h || h.capture || !X?.previous) return null;
  if (!h.shared.walkinView) { const v = (h.shared.walkinView = new DoorView(X.previous)); v.carrier = () => h.shared.walkinCarry; }
  return h.shared.walkinView;
}
