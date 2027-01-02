


import { Lead } from '../modules/interiors/hillclimb/walkin-exit-cut-light.ts';
import { APPEAR, clamp01, CROSS, pace, dimming, ease, focusAt, HANDOVER, Progress, seenShare, toward, Trust } from './walkin-light-ease.ts';

type Any = any;

export interface DoorView {
  spec: Any;
  readonly eye?: 'outside' | 'inside';
  readonly state?: string;
  readonly live?: boolean;
  readonly cover?: ArrayLike<number> | null;
}
export interface Door {
  readonly usable: boolean;
  readonly view?: DoorView | null;
  onView?(fn: (v: DoorView | null) => void): () => void;
  show(spec: Any): DoorView;
}
export interface Meter { share?: number; offset?: number; bias?: number; insideBias?: number; hold?: boolean; rate?: number; focus?: number; snap?: boolean }
export interface Doorlight {
  readonly usable: boolean;
  ready?(): Promise<boolean>;
  readonly waiting?: boolean;
}

export interface Around {
  inside: boolean;
  depth: number;
  left: number;
  sunY: number;
  deck: number;
  leaving: boolean;
  bound: boolean;
  away?: boolean;
  over?: boolean;
}

const FIELDS = ['fade', 'insideFade', 'sharedFade', 'occupy', 'meter', 'keepEngineExposure'] as const;
export const WARM = 4;

export const ended = (v: DoorView) => v.state === 'failed' || v.state === 'replaced' || v.state === 'closed';
export const drawing = (v: DoorView) => (v.state === undefined ? v.live !== false : v.state === 'drawing');

export class Look {
  readonly progress = new Progress();
  readonly trust = new Trust();
  readonly lead = new Lead();
  readonly meter: Meter = { share: 0, bias: 0, hold: false, focus: 1 };
  apart: boolean;
  dims = true;
  alone = false;
  view: DoorView | null = null;
  occupy: Any = null;
  shown = 0;
  waits: () => boolean = () => false;
  private was: Record<string, Any> = {};
  private drew = false;
  private left = new WeakSet<object>();

  constructor(apart: boolean) { this.apart = apart; }

  get k() { return this.progress.k; }
  get easing() { return !!this.view && (!this.progress.settled || (this.progress.inside && this.lead.v > 0) || (this.apart && this.drew && this.progress.inside && this.trust.v < 1)); }
  get mixing() { return !!this.view && (this.progress.t < 1 || this.lead.v > 0); }
  get done() {
    if (!this.view || !this.drew) return true;
    if (!this.progress.settled || (this.progress.inside && this.lead.v > 0)) return false;
    return this.progress.inside ? !this.apart || this.trust.v >= 1 : this.shown <= 0 || this.owned;
  }
  get owned() { return this.apart && typeof this.view?.spec.openings?.[0]?.show === 'number'; }

  begin(inside: boolean) {
    this.progress.jump(inside); this.trust.jump(inside); this.lead.reset();
    this.shown = inside ? 1 : 0;
    this.drew = false;
  }

  attach(v: DoorView | null) {
    if (v === this.view) return;
    this.release();
    if (!v?.spec) return;
    this.view = v;
    this.was = {};
    if (this.left.has(v.spec)) return;
    for (const f of FIELDS) if (Object.hasOwn(v.spec, f)) this.was[f] = v.spec[f];
  }

  release(keep = false) {
    const v = this.view;
    if (!v) return;
    this.view = null; this.last = null;
    if (keep) this.left.add(v.spec);
    if (keep || ended(v)) return;
    for (const f of FIELDS) if (f in this.was) v.spec[f] = this.was[f]; else delete v.spec[f];
  }

  again() { if (this.view && this.last) this.step(0, this.last); }
  private last: Around | null = null;

  step(dt: number, a: Around) {
    const v = this.view;
    if (!v) return;
    const P = this.progress, s = v.spec;
    this.last = a;
    const on = drawing(v);
    if (!this.drew) { if (P.inside !== a.inside) this.begin(a.inside); this.drew = on; }
    P.inside = a.inside;
    const d = on ? Math.max(0, dt) : 0;
    if (!(this.apart && a.inside && P.t <= 0 && this.lead.v <= 0 && d > 0 && this.waits())) P.step(d, a.left);
    if (this.apart) {
      if (!a.inside && P.t <= 0) this.lead.reset();
      else this.lead.step(d, a.inside, a.depth, a.bound, !!a.away, a.leaving || !!a.over, pace(this.lead.v < 1 ? 1 - this.lead.v : 0, CROSS, a.left));
    }
    const eyeIn = v.eye ? v.eye === 'inside' : a.inside;
    const span = this.apart ? APPEAR : HANDOVER;
    const going = a.leaving || a.left < span + 0.3;
    const want = a.inside || !going || (this.apart && !P.settled) ? 1 : 0;
    const rate = want ? 1 / span : Math.max(1 / span, this.shown / Math.max(a.left, 0.1));
    this.shown = a.inside || (eyeIn && this.apart) || this.owned ? 1 : toward(this.shown, want, d * rate);
    const k = P.k, shown = ease(this.shown);
    if (!this.apart) { s.fade = a.over && !a.inside ? shown : Math.max(k, shown); return; }

    this.trust.step(a.inside, d, a.left, eyeIn ? 1 : seenShare(v.cover));
    const M = this.meter, o = this.occupy ?? this.was.occupy ?? true;
    M.share = this.trust.k;
    M.hold = this.trust.held;
    M.focus = focusAt(k, eyeIn);
    const dim = this.dims && o !== true && (o.grade ?? o.heroGrade) ? dimming(a.sunY, a.deck, k, a.depth) : 0;
    M.bias = this.alone ? 0 : dim;
    if (this.alone) M.insideBias = dim;
    s.fade = this.lead.v > 0 ? Math.min(k, ease(1 - this.lead.v)) : k;
    s.sharedFade = k;
    s.insideFade = clamp01(Math.max(k, shown));
    s.occupy = o;
    s.meter = M;
    s.keepEngineExposure = this.was.keepEngineExposure ?? (a.inside && P.settled && (a.bound || this.lead.v > 0) && a.depth > -WARM);
  }
}
