import { named } from './keys-offers/words.ts';
import { distance as away } from './controls/units.ts';
import type { XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import type { MenuItem } from '../hud/api.ts';
import type { ActivityInfo, DiscoveryInfo } from './api.ts';
import { hushAfter } from './play-fix/story/hush.ts';
import { holdLore } from './play-story/bridge.ts';
import { dist } from './graph.ts';
import { groupNames, hourText, inHours, inSeason, type Almanac, type Lore } from './lore.ts';
import { Finds } from './nhome/finds.ts';
import { fitFor, told } from './nplay/trivia.ts';
import { allows } from '../../core/peaceful.ts';
import { stepAllowed } from './peaceful-missions/index.ts';
import { LUCK, type Ritual } from './plan.ts';
import type { Shop } from './sites.ts';
import type { Economy } from './store.ts';

const SEASON = [8, 9];

export interface JournalHost {
  here(): XZ;
  hour(): number;
  say(who: string, text: string): void;
  attentive(): boolean;
  indoors(): string | undefined;
}

export class Journal {
  private ctx: Ctx;
  private eco: Economy;
  private lore: Almanac;
  private host: JournalHost;
  private rites: Ritual[];
  private near = new Map<string, number>();
  private rest = 6;
  private done = new Map<string, number>();
  readonly entry: ActivityInfo | null;

  constructor(ctx: Ctx, eco: Economy, lore: Almanac, rites: Ritual[], host: JournalHost) {
    this.ctx = ctx; this.eco = eco; this.lore = lore; this.rites = allows('mission') ? rites : rites.filter((r) => stepAllowed('journal', r.act)); this.host = host;
    this.finds = new Finds(ctx, lore.placed, this.rites);
    this.entry = lore.all.length ? { id: 'journal', kind: 'discovery', name: 'Campus journal', description: '', at: ctx.data.manifest.spawn.at, reward: 0, done: false, dynamic: true, color: '#9aa7d9' } : null;
    this.refresh();
    ctx.events.on('activity:end', (e) => { if (e.success) this.fit = fitFor(e.activity); this.hold(hushAfter(e)); });
  }
  private fit = fitFor(null);
  private finds: Finds;

  known(id: string) { return this.eco.num(`seen.${id}`) > 0; }
  open(l: Lore) { return inHours(l.hours, this.host.hour()); }
  private get count() { return this.lore.all.reduce((n, l) => n + (this.known(l.id) ? 1 : 0), 0); }
  private where(l: Lore) { return this.finds.where(l); }

  refresh() {
    const e = this.entry;
    if (!e) return;
    const n = this.count, leads = this.leads(), soon = leads.length;
    e.name = `Campus journal (${n}/${this.lore.all.length})`;
    e.description = `Open your journal of local lore. ${n} of ${this.lore.all.length} found. ${soon} more can be found around campus right now, and others turn up only at certain hours. Pick up sayings and habits by doing activities.`;
    if (leads[0]) e.at = this.where(leads[0]);
  }

  get list(): DiscoveryInfo[] {
    return this.lore.all.map((l) => ({ id: l.id, name: l.name, group: l.group, description: told(l), found: this.known(l.id), at: l.site && (this.known(l.id) || !this.finds.told(l)) ? this.where(l) : undefined, hint: this.finds.hint(l), held: !!l.site && !this.finds.leads(l, this.host.here()), place: l.site?.name, time: l.time, available: this.open(l) }));
  }

  private pull(l: Lore) { return (l.hours ? 0 : 2) + (inSeason(l, SEASON) ? 0 : 1.5) + (l.group === 'Places' || l.group === 'Traditions' ? -1 : 0); }

  learn(id: string, quiet = false) {
    const l = this.lore.all.find((q) => q.id === id);
    if (!l || this.known(id)) return false;
    if (quiet && holdLore(id, () => this.learn(id, true))) return true;
    this.eco.set(`seen.${id}`, 1);
    const found = this.count, total = this.lore.all.length, cash = found === total ? 500 : found % 10 === 0 ? 100 : 10;
    this.eco.earn(cash, 'Discovery');
    this.eco.cue('discover', quiet ? 0.5 : 0.9);
    this.eco.hud.toast(found % 10 === 0 || found === total ? `${found} of ${total} discoveries found!` : `Discovered: ${l.name} (${found}/${total})`, 4);
    if (found === 1) this.eco.hud.toast(`Read it again in the campus journal on your phone (${named('phone', 'P')})`, 5);
    if (!quiet) this.host.say(l.name, told(l));
    this.rest = Math.max(this.rest, quiet ? 8 : 30);
    this.ctx.events.emit('activity:discovered', { id, name: l.name, found, total });
    return true;
  }

  overhear() {
    const pool = this.lore.all.filter((l) => this.finds.told(l) && !this.known(l.id) && this.open(l)), here = this.host.here();
    const rank = (l: Lore) => this.pull(l) + this.fit(l) + this.finds.local(l, here) - (l.group === 'Local talk' ? 0.5 : 0), best = pool.sort((a, b) => rank(a) - rank(b))[0];
    if (best) this.learn(best.id);
  }

  hold(seconds: number) { this.rest = Math.max(this.rest, seconds); }

  private inside(l: Lore) {
    const b = this.host.indoors();
    return b ? l.site!.buildingId === b : this.lore.near(l, this.host.here());
  }

  update(dt: number) {
    if (!this.entry) return;
    this.rest -= dt; this.finds.watch();
    if (this.rest > 0 || !this.host.attentive()) return;
    let top: Lore | undefined, score = Infinity;
    for (const l of this.lore.placed) {
      if (!this.finds.here(l, this.host.here(), this.host.indoors()) || this.known(l.id) || !this.open(l) || !this.finds.fresh(l, this.host.here(), this.host.indoors())) { this.near.delete(l.id); continue; }
      const t = (this.near.get(l.id) ?? 0) + dt;
      this.near.set(l.id, t);
      if (t >= 1.5 && this.pull(l) < score) { score = this.pull(l); top = l; }
    }
    if (top) { this.near.clear(); this.finds.note(top, this.host.here(), this.host.indoors()); this.learn(top.id); }
  }

  rite() {
    return this.rites.find((r) => (this.host.indoors() ? this.inside(r.lore) : dist(this.host.here(), r.lore.site!.at) < 14) && this.open(r.lore) && this.ctx.time > (this.done.get(r.lore.id) ?? -1));
  }
  perform(r: Ritual) {
    this.done.set(r.lore.id, this.ctx.time + 120);
    this.eco.grant(r.buff);
    this.eco.cue('unlock_reward', 0.7);
    this.eco.hud.toast(r.buff === LUCK ? 'Good luck! Your next dash to class gets 15 extra seconds' : `${r.buff.name}: stamina comes back faster`, 4);
    if (!this.learn(r.lore.id)) this.host.say(r.lore.name, told(r.lore));
  }

  visit(s: Shop, back: () => void): MenuItem[] {
    const here = this.lore.ofShop(s);
    for (const l of here) if (this.open(l)) this.learn(l.id, true);
    return here.filter((l) => this.known(l.id)).map((l) => ({ label: `Local lore: ${l.name}`, detail: told(l), run: () => this.page(l, back) }));
  }

  private dist(l: Lore) { return dist(this.host.here(), this.where(l)); }
  private leads() { return this.lore.placed.filter((l) => !this.known(l.id) && this.open(l) && this.finds.leads(l, this.host.here())).sort((a, b) => this.dist(a) - this.dist(b)); }
  private hours(l: Lore) { return l.hours ? `${l.time} (${hourText(l.hours[0])} to ${hourText(l.hours[1])})` : 'any time'; }

  show() {
    if (!this.entry) return;
    const home = () => this.show(), leads = this.leads(), items: MenuItem[] = [];
    const later = this.lore.placed.filter((l) => !this.finds.told(l) && !this.known(l.id) && !this.open(l)).sort((a, b) => this.dist(a) - this.dist(b));
    const few = (all: Lore[], n: number) => all.filter((l, i) => all.findIndex((o) => dist(this.where(o), this.where(l)) < 30) === i).slice(0, n);
    for (const l of few(leads, 3)) items.push(this.lead(l));
    if (later.length) items.push({ label: `Come back later (${later.length})`, detail: 'Nearby finds that need another time of day', run: () => this.eco.menu('Come back later', [...later.slice(0, 15).map((l) => this.lead(l)), { label: 'Back', run: home }]) });
    const unseen: string[] = [];
    for (const g of groupNames) {
      const all = this.lore.all.filter((l) => l.group === g), got = all.filter((l) => this.known(l.id));
      if (got.length) items.push({ label: `${g} · ${got.length}/${all.length}`, run: () => this.group(g, got) });
      else if (all.length) unseen.push(g);
    }
    if (unseen.length) items.push({ label: 'Still to find', detail: unseen.join(', '), run: home });
    const loose = this.lore.all.filter((l) => this.finds.told(l)).filter((l) => !this.known(l.id)).length;
    if (loose) items.push({ label: `${loose} more overheard around campus`, detail: 'Finish deliveries, races, tours and other activities to hear them', disabled: true, run() {} });
    this.eco.menu(`Campus journal · ${this.count}/${this.lore.all.length}`, items);
  }

  private lead(l: Lore): MenuItem {
    const at = this.where(l);
    return { label: `Look around ${l.site!.name}`, detail: `${l.group} · ${this.finds.hint(l) ? 'Inside · ' : ''}${away(this.dist(l))}${this.open(l) ? '' : ` · ${this.hours(l)}`} · Set waypoint`, run: () => {
      this.guide(at);
      this.eco.hud.toast(`Waypoint set: ${l.site!.name}${this.open(l) ? '' : `. Come back ${this.hours(l)}`}`, 4);
    } };
  }

  private guide(at: XZ) { this.ctx.state.waypoint = [at[0], at[1]]; this.ctx.state.save(); }

  private group(g: string, got: Lore[]) {
    this.eco.menu(g, [...got.map((l) => ({ label: l.name, detail: l.site?.name, run: () => this.page(l, () => this.group(g, got)) })), { label: 'Back', run: () => this.show() }]);
  }

  private page(l: Lore, back: () => void) {
    const items: MenuItem[] = [{ label: l.site?.name ?? l.group, detail: told(l), run: back }];
    const facts = [l.when && `Happens: ${l.when}`, l.site && l.hours && `Found ${this.hours(l)}`].filter(Boolean);
    if (facts.length) items.push({ label: 'When', detail: facts.join(' · '), run: back });
    if (l.site) { const at = this.where(l); items.push({ label: 'Set waypoint', run: () => this.guide(at) }); }
    items.push({ label: 'Back', run: back });
    this.eco.menu(l.name, items);
  }
}
