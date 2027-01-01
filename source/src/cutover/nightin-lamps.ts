import type { Any } from './api.ts';





export const FADE = { up: 0.8, down: 1.5 };
export const PAUSE = 0.6;

export const ofBuilding = (key: string) => key.startsWith('b:') || key.startsWith('h:') || key.startsWith('o:');

export interface Going {
  inside: boolean;
  street: number;
  bound: boolean;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);

export function streetShare(v: Any) {
  if (!v?.live) return 0;
  const s = v.spec ?? {};
  if (s.insideFade !== undefined || s.sharedFade !== undefined) return 1 - num(s.fade, 1);
  return v.eye === 'inside' ? 1 - num(s.fade, 1) : 1;
}

export class EasedLamps {
  readonly stats = { keys: 0, level: 1 };
  t = 1;
  hold: number | null = null;
  private H: Any;
  private keys = new Set<string>();
  private sent = -1;
  private idle = Infinity;
  private cut = 0;

  static of(app: Any): EasedLamps | null {
    const H = app?.hiding;
    return typeof H?.dim === 'function' && typeof H.onChange === 'function' && typeof H.goneKeys === 'function' ? new EasedLamps(H) : null;
  }

  private constructor(H: Any) {
    this.H = H;
    for (const k of H.goneKeys()) if (ofBuilding(k)) this.keys.add(k);
    if (this.keys.size) { this.t = 0; this.send(); }
    H.onChange((k: string, state: string) => {
      if (!ofBuilding(k)) return;
      if (state === 'hidden') { this.keys.add(k); H.dim(k, this.level); }
      else if (this.keys.has(k)) {
        if (this.t >= 1) { this.keys.delete(k); H.dim(k, null); } else H.dim(k, this.level);
      }
      this.stats.keys = this.keys.size;
    });
  }

  get level() { return this.t * this.t * (3 - 2 * this.t); }

  jump() { this.cut = 3; }

  private hidden() { for (const k of this.keys) if (this.H.isHidden?.(k) ?? this.H.gone(k)) return true; return false; }

  step(dt: number, g: Going) {
    const d = Math.max(0, dt);
    this.idle = g.bound ? 0 : this.idle + d;
    const want = this.hold ?? (!this.hidden() || !g.inside ? 1 : this.idle < PAUSE ? num(g.street, 0) : 0);
    if (this.hold !== null || (this.cut > 0 && want !== this.t)) { this.t = want; this.cut = 0; }
    else this.t = want > this.t ? Math.min(want, this.t + d / FADE.up) : Math.max(want, this.t - d / FADE.down);
    this.cut = Math.max(0, this.cut - d);
    this.send();
  }

  private send() {
    const v = this.level;
    if (v === this.sent) return;
    this.sent = v; this.stats.level = +v.toFixed(2);
    for (const k of this.keys) {
      if (v >= 1 && !(this.H.isHidden?.(k) ?? this.H.gone(k))) { this.keys.delete(k); this.H.dim(k, null); } else this.H.dim(k, v);
    }
    this.stats.keys = this.keys.size;
  }
}
