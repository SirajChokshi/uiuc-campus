import { named } from './keys-offers/words.ts';
import { wasted } from './njobs/waste.ts';
import { Sessions } from './nprompt/sessions.ts';
import type { Ctx } from '../../core/types.ts';
import { Meal } from './nstory/meal.ts';
import type { HudService, MenuItem } from '../hud/api.ts';
import { fitting, restock, tendFitting } from './nsave/fitting.ts';
import type { ActiveEffect, InventoryItem } from './api.ts';
import { ITEMS, PERKS, type Buff, type Item } from './goods.ts';
import { shopMenu } from './menu.ts';
import { tasteOf } from './nsound/tastes.ts';
import type { Shop } from './sites.ts';
import { rentalsFirst, tradeName } from './njobs/stock.ts';

const NULL_HUD: HudService = { toast() {}, banner() {}, subtitle() {}, addMarker: () => () => {}, menu() {}, fade: async () => {}, setVisible() {} };

export type Cue = 'checkpoint' | 'discover' | 'collect' | 'pickup' | 'countdown' | 'countdown_go' | 'shutter' | 'eat' | 'drink' | 'heal' | 'shop_bell' | 'no_money' | 'error' | 'unlock_reward';
const DRINKS = /drip|coldbrew|latte|boba|matcha|tea|soda|lemonade|smoothie|mocktail|slushie|drink|shake|water|energy/;

function effectText(i: Item) {
  if (i.perk) return PERKS[i.perk];
  const p: string[] = [];
  if (i.health) p.push(`+${i.health} health`);
  if (i.stamina) p.push(`+${i.stamina} stamina`);
  if (i.buff) p.push(`${i.buff.name} (${i.buff.stamina && i.buff.health ? 'health and stamina' : i.buff.health ? 'health' : 'stamina'} regen, ${fmt(i.buff.seconds)})`);
  return p.join(', ');
}
const fmt = (s: number) => (s >= 90 ? `${Math.round(s / 60)} min` : `${s}s`);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Economy {
  private ctx: Ctx;
  visit?: (s: Shop, back: () => void) => MenuItem[];
  mustBuy = () => false;
  private buffs = new Map<string, { buff: Buff; left: number }>();
  private lastStamina = 100;
  private meal?: Meal;
  private sessions?: Sessions;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  get hud() { return this.ctx.services.hud ?? NULL_HUD; }
  cue(c: Cue, volume = 1) { this.ctx.services.audio?.play(c, { volume }); }

  num(k: string) { const v = this.ctx.state.flags[`activities.${k}`]; return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
  set(k: string, v: number | string | undefined) {
    if (v === undefined || v === 0) delete this.ctx.state.flags[`activities.${k}`]; else this.ctx.state.flags[`activities.${k}`] = v;
    this.ctx.state.save();
  }
  bump(k: string, by = 1) { const v = this.num(k) + by; this.set(k, v); return v; }

  private change(delta: number, reason: string) {
    const st = this.ctx.state;
    st.money = Math.round((st.money + delta) * 100) / 100;
    this.ctx.events.emit('money:change', { delta, total: st.money, reason });
    st.save();
  }
  pay(a: number, reason: string) {
    if (!(a >= 0) || this.ctx.state.money < a) return false;
    if (a > 0) this.change(-a, reason);
    return true;
  }
  earn(a: number, reason: string) {
    if (!(a > 0) || !Number.isFinite(a)) return;
    this.ctx.state.flags['activities.earned'] = this.num('earned') + a;
    this.change(a, reason);
  }

  menu(title: string, items: MenuItem[]) { this.hud.menu(title, items); }

  has(perk: string) { return this.num(`item.perk_${perk}`) > 0; }

  get inventory(): InventoryItem[] {
    const out: InventoryItem[] = [];
    for (const i of ITEMS.values()) {
      const count = (i.carry || i.perk) ? this.num(`item.${i.id}`) : 0;
      if (count > 0) out.push({ id: i.id, name: i.name, count, effect: effectText(i), usable: !!i.carry, idle: (i.carry && wasted(i, this.ctx.state)) || undefined });
    }
    return out;
  }
  get effects(): ActiveEffect[] { return [...this.buffs.values()].map(({ buff, left }) => ({ name: buff.name, timeLeft: left, duration: buff.seconds })); }

  apply(i: Item) {
    const { state, services } = this.ctx;
    if (i.health) services.player.heal(i.health);
    if (i.stamina) state.stamina = Math.min(100, state.stamina + i.stamina);
    if (i.buff) this.buffs.set(i.buff.name, { buff: i.buff, left: i.buff.seconds });
    this.lastStamina = state.stamina;
    (this.meal ??= new Meal(this.ctx)).start(i);
    if (i.id.startsWith('care')) return;
    const taste = tasteOf(i.id, DRINKS);
    if (taste) services.audio?.play(taste, { volume: 1 });
  }
  late() { this.sessions?.late(); }
  grant(buff: Buff) { this.buffs.set(buff.name, { buff, left: buff.seconds }); }
  spend(name: string) { return this.buffs.delete(name); }
  clearEffects() { this.buffs.clear(); }

  update(dt: number) { tendFitting(this.ctx);
    const { state, services } = this.ctx;
    this.meal?.update(dt); this.sessions?.update(dt);
    if (state.health <= 0) return;
    let hp = 0, sp = this.has('fitness') ? Math.max(0, this.lastStamina - state.stamina) * 0.25 : 0;
    for (const [k, b] of this.buffs) {
      hp += (b.buff.health ?? 0) * dt; sp += (b.buff.stamina ?? 0) * dt;
      if ((b.left -= dt) <= 0) { this.buffs.delete(k); this.hud.toast(`${k} wore off`, 2); }
    }
    if (hp > 0 && state.health < 100) services.player.heal(hp);
    if (sp > 0) state.stamina = Math.min(100, state.stamina + sp);
    this.lastStamina = state.stamina;
  }

  use(id: string) {
    const i = ITEMS.get(id);
    if (!i?.carry || this.num(`item.${id}`) < 1 || this.ctx.state.health <= 0) return false;
    if (this.refuse(i)) return false;
    this.bump(`item.${id}`, -1);
    this.apply(i);
    this.hud.toast(`Used ${i.name}: ${effectText(i)}`, 3);
    return true;
  }

  private refuse(i: Item) { const why = wasted(i, this.ctx.state); if (why) { this.cue('error'); this.hud.toast(why, 2); } return !!why; }

  backpack(back?: () => void) {
    const items: MenuItem[] = this.inventory.map((i) => ({
      label: i.usable ? `${i.name} ×${i.count}` : `${i.name} (equipped)`, detail: i.idle ? `${i.idle} · ${i.effect}` : i.effect, disabled: !i.usable || !!i.idle, run: () => { this.use(i.id); },
    }));
    for (const e of this.effects) items.push({ label: `${e.name}`, detail: `Active, ${clock(e.timeLeft)} left`, disabled: true, run() {} });
    if (!items.length) items.push({ label: 'Your backpack is empty', detail: 'Buy snacks and kits at shops around campus', disabled: true, run() {} });
    if (back) items.push({ label: 'Back', run: back });
    this.menu('Backpack', items);
  }

  buy(s: Shop, i: Item) {
    if ((i.perk && this.has(i.perk)) || this.num(`item.${i.id}`) >= 9) return false;
    if (!i.carry && !this.mustBuy() && this.refuse(i)) return false;
    const wait = this.mustBuy() ? '' : this.sessions?.busy ? 'One thing at a time' : this.sessions?.wait(s, i);
    if (wait) { this.cue('error'); this.hud.toast(wait, 2); return false; }
    if (!this.pay(i.price, i.name)) { this.cue('no_money'); this.hud.toast('Not enough money', 2); return false; }
    this.bump('purchases');
    if (i.carry || i.perk) {
      this.bump(`item.${i.id}`);
      this.hud.toast(i.perk ? `${i.name} equipped: ${PERKS[i.perk]}` : `${i.name} in your backpack (×${this.num(`item.${i.id}`)}). Use it from your phone (${named('phone', 'P')}).`, 3.5);
      this.cue(i.perk ? 'unlock_reward' : 'pickup');
    } else if (!this.mustBuy() && (this.sessions ??= new Sessions(this.ctx, this)).start(s, i, (got) => `${i.name}: ${effectText(got)}`)) {
    } else {
      this.apply(i);
      this.hud.toast(`${i.name}: ${effectText(i)}`, 3);
    }
    this.ctx.events.emit('shop:purchase', { businessId: s.business.id, item: i.id, price: i.price });
    return true;
  }

  open(shops: Shop[], extra: MenuItem[] = []) {
    this.directory(shops, extra);
    this.cue('shop_bell', 0.6);
  }

  private directory(shops: Shop[], extra: MenuItem[]) {
    if (shops.length > 1) {
      const title = shops[0].building?.name ? `Shops at ${shops[0].building.name}` : 'Shops';
      this.menu(title, [...shops.map((s) => ({ label: s.business.name, detail: [tradeName(s), this.stock(s).about].filter(Boolean).join(' · '), run: () => this.shopMenu(s, [{ label: 'Back', run: () => this.directory(shops, extra) }]) })), ...extra]);
    } else if (shops[0]) this.shopMenu(shops[0], extra);
  }

  stock(s: Shop) { return (s.menu ??= shopMenu(s.kind, s.business)); }

  private shopMenu(s: Shop, extra: MenuItem[]) {
    const money = this.ctx.state.money, { entries, notes, about } = restock(this.ctx, s, this.stock(s)), back = () => this.shopMenu(s, extra);
    const lore = this.visit?.(s, back) ?? [];
    const items: MenuItem[] = entries.map(({ item: i, local }) => {
      const n = this.num(`item.${i.id}`), owned = !!i.perk && n > 0, full = !!i.carry && n >= 9;
      const idle = i.carry || this.mustBuy() ? '' : wasted(i, this.ctx.state) || (this.sessions?.wait(s, i) ?? '');
      const tag = owned ? 'owned' : `$${i.price}`;
      return { label: `${i.name} — ${tag}${i.carry ? ' (to go)' : ''}`, detail: `${idle ? `${idle} · ` : ''}${local ? 'House pick · ' : ''}${effectText(i)}${i.carry && n ? ` · ${n} carried` : ''}`,
        disabled: owned || full || !!idle || money < i.price, run: () => { if (this.buy(s, i) && i.carry) this.shopMenu(s, extra); } };
    });
    if (about || notes.length) {
      const more = () => this.menu(s.business.name, [
        ...(about ? [{ label: tradeName(s), detail: about, run: back }] : []),
        ...notes.map((n) => ({ label: n, run: back })), { label: 'Back', run: back }]);
      const other = notes.slice(0, 4).join(' · ') + (notes.length > 4 ? ` · ${notes.length - 4} more` : '');
      const kept = entries.findIndex((e) => e.item.carry || e.item.perk);
      items.splice(kept > 0 ? kept : items.length, 0, { label: about ? `About ${s.business.name}` : 'Also here', detail: [about, other && (about ? `Also: ${other}` : other)].filter(Boolean).join(' '), run: more });
    }
    items.unshift(...fitting(this.ctx, this, s, back));
    items.push(...lore);
    if (this.inventory.some((i) => i.usable)) items.push({ label: 'Backpack', detail: 'Use something you carry', run: () => this.backpack(() => this.shopMenu(s, extra)) });
    this.menu(`${s.business.name} ($${Math.floor(money)})`, rentalsFirst([...items, ...extra]));
  }
}
