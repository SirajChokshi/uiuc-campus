import type { MenuItem } from '../../hud/api.ts';
import type { OfferView } from '../missions/cards.ts';
import type { Bridge, LiveRun, Result } from '../missions/flow.ts';
import type { Mood, Pick as Choice } from '../missions/recommend.ts';
import { missionOpen } from '../peaceful-missions/guard.ts';
import { definePack, type Pack, type PackHost } from '../packs.ts';
import type { Activity } from '../plan.ts';
import { answered, deskOf, offerWay } from '../keys-offers/desk.ts';
import { ask } from '../keys-offers/hints.ts';

const MORE: Record<string, [string, string]> = {
  delivery: ['Another delivery', 'Dispatch has one more order nearby.'],
  taxi: ['Another shift', 'More riders are waiting. Stay online a while longer.'],
  dash: ['Another dash', 'Turns out there’s somewhere else to be.'],
  car_errand: ['Another pickup', 'Dez has another car that needs moving.'],
};
const KEY = 'K';
export const WINDOW = 180;
export const chains = (a: Pick<Activity, 'id' | 'kind' | 'dynamic' | 'pack'>) => a.dynamic && Object.hasOwn(MORE, a.kind) && (!a.pack || a.id === 'garage-pickup') && !(a as { unchained?: boolean }).unchained && missionOpen(a);
export const rollShare = (n: number) => Math.min(0.5, Math.max(0, n - 1) * 0.1);
export const milestone = (n: number) => (n >= 3 && n % 3 === 0 ? 25 * Math.min(4, n / 3) + 25 : 0);
const pct = (n: number) => `+${Math.round(rollShare(n) * 100)}%`;

interface Try { a: Activity; retried: boolean }
interface Lead { a: Activity; view: OfferView; age: number; travel: boolean }
interface Loop {
  b: Bridge; guided: boolean; attempt?: Try; lead?: Lead; cause?: [string, string]; failed?: unknown; going: boolean;
  launched(t: Try): void;
  score(r: LiveRun, pay: number): Result;
  ended(r: LiveRun, success: boolean): unknown;
  mood(): Mood;
  next(): Choice<{ a: Activity }> | null;
  offerNext(): void;
  take(): void;
  update(dt: number): void;
  menuItems(a?: Activity): MenuItem[];
  show(): void;
  cards: { offer(v: OfferView | null, left?: number): void };
}

export class Roll {
  private h: PackHost;
  private f: Loop;
  n = 0;
  private a?: Activity;
  private at = 0;
  private held?: { a: Activity; n: number };
  private owed = 0;
  private frame: (dt: number) => void;
  private side?: { lead: Lead; other: boolean };
  private plain = false;

  constructor(h: PackHost, f: Loop) {
    this.h = h; this.f = f; this.frame = f.update;
    const launched = f.launched.bind(f), score = f.score.bind(f), ended = f.ended.bind(f), next = f.next.bind(f), offerNext = f.offerNext.bind(f);
    const offer = f.cards.offer.bind(f.cards), menu = f.menuItems.bind(f), show = f.show.bind(f);
    offerWay(h.ctx.input, 'swap', {
      slice: () => {
        const s = this.side;
        if (s && f.lead === s.lead && this.live) return { label: s.other ? 'Something else' : `${MORE[this.a!.kind][0]} ${pct(this.n + 1)}`, detail: `Job chain: ${this.n} in a row` };
        return this.item().length ? { label: `${MORE[this.a!.kind][0]} ${pct(this.n + 1)}`, detail: `Job chain: ${this.n} in a row` } : null;
      },
      run: () => (this.side && f.lead === this.side.lead ? this.swap() : this.more()),
    });
    h.ctx.events.on('activity:result', () => { if (this.owed) { const v = this.owed; this.owed = 0; h.eco.earn(v, 'Job chain'); } });

    f.launched = (t) => {
      launched(t);
      if (t.retried && this.held?.a === t.a) { this.a = t.a; this.n = this.held.n; }
      else if (!this.live || this.a!.kind !== t.a.kind || !chains(t.a)) this.n = 0;
      this.held = undefined; this.side = undefined; f.update = this.frame;
    };
    f.score = (r, pay) => {
      const res = score(r, pay);
      this.owed = 0;
      if (!chains(r.a)) { this.n = 0; return res; }
      this.n++; this.a = r.a;
      const bonus = Math.round((pay + r.paid) * rollShare(this.n)), lump = milestone(this.n);
      if (bonus) res.rows.push([`Job chain ×${this.n} (${pct(this.n)})`, `+$${bonus}`]);
      if (lump) res.rows.push([`${this.n} in a row`, `+$${lump}`]);
      if (this.n >= 3 && this.n > h.eco.num(`roll.${r.a.kind}`)) {
        if (h.eco.num(`roll.${r.a.kind}`)) res.rows.push(['Longest chain yet', `${this.n}`]);
        h.eco.set(`roll.${r.a.kind}`, this.n);
      }
      this.owed = bonus + lump;
      return res;
    };
    f.ended = (r, success) => {
      const how = f.cause?.[0];
      const out = ended(r, success);
      this.at = h.ctx.time;
      if (!success) { if (this.n && f.failed && how !== 'quit') this.held = { a: r.a, n: this.n }; this.n = 0; }
      return out;
    };
    f.next = () => {
      const n = next();
      if (this.plain || this.n < 2 || !this.live || !n || (n as { fresh?: boolean }).fresh || f.mood().called) return n;
      return { pick: { a: this.a! }, pitch: MORE[this.a!.kind][1] };
    };
    f.offerNext = () => {
      offerNext();
      const l = f.lead;
      if (!l || !this.live || (l.view.eyebrow !== 'Up next' && l.view.eyebrow !== 'Challenge')) return;
      const mine = l.a.kind === this.a!.kind;
      if (mine) {
        l.view.eyebrow = 'Job chain'; l.view.aside = `${this.n} in a row`;
        l.view.meta = [`${pct(this.n + 1)} pay`, ...(milestone(this.n + 1) ? [`$${milestone(this.n + 1)} bonus`] : [])];
      }
      this.side = { lead: l, other: mine };
      f.update = (dt) => {
        if (f.lead !== l) { this.side = undefined; f.update = this.frame; }
        else if (deskOf(h.ctx.input)) {
          if (l.age < 16 && f.b.free() && !h.indoors && answered(h.ctx.input, 'swap')) { this.swap(); return; }
        }
        else if (l.age > 1.2 && l.age < 16 && f.b.free() && !h.indoors) {
          const i = h.ctx.input;
          if (!i.blocked && !i.usingPad && i.keyPressed(`Key${KEY}`)) { this.swap(); return; }
        }
        this.frame.call(f, dt);
      };
    };
    f.cards.offer = (v, left) => {
      const s = this.side;
      if (deskOf(h.ctx.input)) {
        if (v && s && left !== undefined && f.lead === s.lead && v.title === s.lead.view.title && this.live) {
          const hints = [...v.hints], i = hints.findIndex((q) => q.key === '{key:dismiss}');
          hints.splice(i < 0 ? hints.length : i, 0, s.other ? ask('swap', 'Something else', { dim: true }) : ask('swap', `${MORE[this.a!.kind][0]} ${pct(this.n + 1)}`, { phone: 'Keep your chain on your phone' }));
          v = { ...v, hints };
        }
        offer(v, left); return;
      }
      if (v && s && left !== undefined && f.lead === s.lead && v.title === s.lead.view.title && !h.ctx.input.usingPad) {
        const hints = [...v.hints], i = hints.findIndex((q) => q.key === 'N');
        hints.splice(i < 0 ? hints.length : i, 0, { key: KEY, text: s.other ? 'Something else' : `${MORE[this.a!.kind][0]} ${pct(this.n + 1)}`, dim: s.other });
        v = { ...v, hints };
      }
      offer(v, left);
    };
    f.menuItems = (a) => (a ? menu(a) : [...this.item(), ...menu(a)]);
    f.show = () => {
      const extra = this.item();
      if (!extra.length) return show();
      const eco = h.eco, open = eco.menu;
      eco.menu = (title, items) => { eco.menu = open; const i = /^(Start|Suggested)/.test(items[0]?.label ?? '') ? 1 : 0; open.call(eco, title, [...items.slice(0, i), ...extra, ...items.slice(i)]); };
      try { show(); } finally { eco.menu = open; }
    };
  }

  get live() { return this.n > 0 && !!this.a && this.h.ctx.time - this.at < WINDOW && this.f.b.unlocked(this.a); }

  private more() {
    const f = this.f;
    if (!this.live || f.going || f.b.run() || !f.b.mayStart()) return;
    f.lead = undefined;
    f.b.launch(this.a!, false);
  }

  private swap() {
    const s = this.side;
    if (!s) return;
    if (!s.other) return this.more();
    this.plain = true; this.f.lead = undefined;
    try { this.f.offerNext(); } finally { this.plain = false; }
  }

  private item(): MenuItem[] {
    if (!this.live || this.f.b.run() || this.f.lead?.a.kind === this.a!.kind) return [];
    return [{ label: `${MORE[this.a!.kind][0]} (${pct(this.n + 1)} pay)`, detail: `Keep your chain going: ${this.n} in a row`, run: () => this.more() }];
  }
}

export const pack: Pack & { roll?: Roll } = definePack({
  setup(h) {
    const f = (h.ctx.services.activities as { flow?: Loop } | undefined)?.flow;
    pack.roll = f?.guided ? new Roll(h, f) : undefined;
  },
});
