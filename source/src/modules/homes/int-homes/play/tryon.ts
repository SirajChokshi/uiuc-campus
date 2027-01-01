import type { Ctx } from '../../../../core/types.ts';
import { hanging } from '../../../activities/nsave/closet.ts';
import type { Appearance, Character } from '../../../characters/api.ts';
import type { MenuItem, MenuOptions } from '../../../hud/api.ts';
import { dress, lookOf, OUTFITS, PANTS, SHIRTS, type Look } from '../../wardrobe.ts';

export interface TryOnHost {
  ctx: Ctx;
  looks: Look[];
  now(): number;
  body(): Character;
  yaw(): number;
  worn(): Appearance | null;
  wear(a: Appearance): void;
  menu(title: string, items: MenuItem[], opts: MenuOptions): void;
}

export const REST = 0.08;
const EASE = 14;

type Row = MenuItem & { show?: Appearance };
const same = (a: Appearance, b: Appearance) => a.model === b.model && a.shirt === b.shirt && a.pants === b.pants && !!a.backpack === !!b.backpack;

export class TryOn {
  private h: TryOnHost;
  private shown: Appearance;
  private want: Appearance;
  private due = 0;
  private angle = 0;
  private goal = 0;
  private last: number;
  private open = true;

  constructor(h: TryOnHost) {
    this.h = h; this.shown = this.want = this.cur(); this.last = h.now();
    this.main();
  }

  private cur() { return this.h.worn() ?? dress(this.h.looks, {}); }
  private show(a: Appearance) {
    this.want = a;
    if (same(a, this.shown)) return;
    this.shown = a; this.h.body().setAppearance(a);
  }
  private page(title: string, rows: Row[], sub: boolean) {
    if (!this.open) return;
    this.show(this.cur());
    this.h.menu(title, rows, {
      focus: (it) => { if (this.open) { this.want = (it as Row).show ?? this.cur(); this.due = this.h.now() + REST; } },
      turn: (by) => { if (this.open) this.goal += by; },
      back: sub ? () => this.main() : undefined,
    });
  }
  private choice(label: string, want: Partial<Appearance>, on: boolean, detail?: string, mark = 'Wearing'): Row {
    const show = dress(this.h.looks, want);
    return {
      label, show, detail: [on && mark, detail].filter(Boolean).join(' · ') || undefined,
      run: () => { if (!this.open) return; this.shown = show; this.h.wear(show); this.main(); },
    };
  }
  private sub(title: string, rows: Row[]) { this.page(title, [...rows, { label: 'Back', run: () => this.main() }], true); }

  private colors(key: 'shirt' | 'pants', title: string, list: [string, string][]) {
    const a = this.cur();
    this.sub(title, [
      ...list.map(([n, c]) => this.choice(n, { ...a, [key]: c }, a[key] === c)),
      this.choice('Original', { ...a, [key]: undefined }, !a[key]),
    ]);
  }
  private outfit(a: Appearance, l: Look) {
    return !a.shirt && !a.pants ? (l.model ? 'Original colors' : l.name) : hanging(this.h.ctx, OUTFITS).find((o) => a.shirt === o.shirt && a.pants === o.pants)?.name;
  }
  private outfits() {
    const a = this.cur(), l = lookOf(this.h.looks, a), on = this.outfit(a, l), plain = l.model ? 'Original colors' : l.name;
    this.sub('Outfits', [
      this.choice(plain, { model: a.model }, on === plain),
      ...hanging(this.h.ctx, OUTFITS).map((o) => this.choice(o.name, { model: a.model, shirt: o.shirt, pants: o.pants, backpack: o.backpack }, on === o.name)),
    ]);
  }
  private people() {
    const a = this.cur(), l = lookOf(this.h.looks, a);
    this.sub('Choose a character', this.h.looks.map((q) => this.choice(q.name, { ...a, model: q.model }, q === l, q.style, 'Current')));
  }

  private main() {
    const a = this.cur(), l = lookOf(this.h.looks, a), rows: Row[] = [];
    const top = `${l.top ?? 'Jacket'} color`;
    const tint = (key: 'shirt' | 'pants', title: string, list: [string, string][]): Row =>
      ({ label: `${title}…`, detail: a[key] ? list.find(([, c]) => c === a[key])?.[0] ?? 'From outfit' : 'Original', run: () => this.colors(key, title, list) });
    if (l.shirt && l.pants) rows.push({ label: 'Outfits…', detail: this.outfit(a, l) ?? 'Custom', run: () => this.outfits() });
    if (l.shirt) rows.push(tint('shirt', top, SHIRTS));
    if (l.pants) rows.push(tint('pants', 'Pants color', PANTS));
    if (!l.backpack) rows.push(this.choice(a.backpack ? 'Take off backpack' : 'Wear a backpack', { ...a, backpack: !a.backpack }, false));
    if (this.h.looks.length > 1) rows.push({ label: 'Change character…', detail: l.name, run: () => this.people() });
    rows.push({ label: 'Done', run: () => {} });
    this.page('Wardrobe', rows, false);
  }

  late() {
    const t = this.h.now(), dt = Math.max(0, t - this.last);
    this.last = t;
    if (t >= this.due) this.show(this.want);
    this.angle += (this.goal - this.angle) * (1 - Math.exp(-EASE * dt));
    if (Math.abs(this.goal - this.angle) < 1e-3) this.angle = this.goal;
    this.h.body().object.rotation.y = this.h.yaw() + this.angle;
  }

  close() {
    this.open = false;
    this.show(this.cur());
    this.h.body().object.rotation.y = this.h.yaw();
  }
}
