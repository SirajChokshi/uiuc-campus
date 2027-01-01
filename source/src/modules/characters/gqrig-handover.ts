
import { between } from './crowds/poses.ts';
import { isAboard } from './lanes/swap/aboard.ts';
import type { Gender } from './gender/index.ts';
import type { Animator } from './motion.ts';

const MOST = 600, FORGET = 200;

export class Handovers {
  private lead = new Map<string, Animator>();
  private held = new Map<string, Animator[]>();
  private first = new Map<string, Gender>();

  of(key: string, gender: Gender) {
    const was = this.first.get(key);
    if (was) return was === gender ? key : `${key}:${gender}`;
    if (this.first.size > 8 * MOST) for (const k of [...this.first.keys()].slice(0, MOST)) this.first.delete(k);
    this.first.set(key, gender);
    return key;
  }

  get size() { return this.lead.size; }
  get(key: string) {
    if (this.next && this.next.key === key) { const a = this.next.a; this.next = null; return a; }
    return this.lead.get(key);
  }
  private next: { key: string; a: Animator | undefined } | null = null;
  once(key: string, a: Animator | undefined) { this.next = { key, a }; }
  has(key: string) { return this.lead.has(key); }
  set(key: string, a: Animator) {
    this.lead.delete(key); this.lead.set(key, a);
    const h = this.held.get(key);
    if (!h) { this.held.set(key, [a]); return; }
    const i = h.indexOf(a);
    if (i >= 0) h.splice(i, 1);
    h.push(a);
  }
  hand(key: string, a: Animator) {
    const h = this.held.get(key), i = h ? h.indexOf(a) : -1;
    if (h && i >= 0) { if (i === h.length - 1) this.set(key, a); return; }
    const l = this.lead.get(key);
    if (h?.length) return;
    this.lead.delete(key); this.lead.set(key, a);
  }
  holds(key: string, a: Animator) { return !!this.held.get(key)?.includes(a); }
  park(key: string | null, a: Animator) {
    if (this.lead.size > MOST) {
      let n = FORGET;
      for (const k of this.lead.keys()) {
        if (this.held.has(k)) continue;
        this.lead.delete(k);
        if (!--n) break;
      }
    }
    if (!key) return;
    const h = this.held.get(key), i = h ? h.indexOf(a) : -1;
    if (h && i >= 0) { h.splice(i, 1); if (!h.length) this.held.delete(key); }
    const l = this.lead.get(key);
    if (l && l !== a) return;
    this.lead.delete(key);
    this.lead.set(key, a);
  }
}

const blended = new WeakSet<object>();
export function blendGaits<M extends { anim: Animator }>(R: { mixLive(m: M, row: number, a?: { rowA: number; rowB: number; mix: number }): void }) {
  if (blended.has(R)) return;
  blended.add(R);
  const mix = R.mixLive as (m: M, row: number, ...x: unknown[]) => void;
  (R as { mixLive: typeof mix }).mixLive = function (m, row, ...x) {
    const a = x[0];
    return (a && a !== m.anim) || m.anim.hero || isAboard(m) ? mix.call(this, m, row, ...x) : mix.call(this, m, row, between(m.anim), ...x.slice(1));
  };
}
