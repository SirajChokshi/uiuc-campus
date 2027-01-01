import { peaceful } from '../../../core/peaceful.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { Hint, MeterView, OfferView, ResultView } from '../missions/cards.ts';
import { draft, MAX_RANK, TALENTS, talent, type Talent, type TalentId } from '../nhome/talents.ts';
import { calm, fieldOf, friendly, roughOf } from './words.ts';
import { judgedBy, knownFriendly, lawful, marked, missionOk, pickupOpen, roughName, setHere, talentOk, verdict, here, type Marked, type Mission } from './rules.ts';

interface Lead { a: Mission; view: OfferView }
interface Flow {
  lead?: Lead; failed?: { t: { a: Mission }; why: string }; attempt?: { a: Mission }; gap: number; idle: number;
  b: { offered(): Mission[]; unlocked(a: Mission): boolean; launch(a: Mission, ...r: unknown[]): void; run(): { a: Mission } | null | undefined; apps?(): { label: unknown; detail?: unknown }[] };
  d: { eco: { menu(t: string, i: MenuItem[]): void }; list(): readonly Mission[] };
  update(dt: number): void;
  take(): void;
  retry(): boolean;
  bind(label: string, fn?: () => void, p?: number): void;
  offerNext(): void;
  next(): { pick: { a: Mission }; pitch: string } | null;
  menuItems(a?: Mission): MenuItem[];
  restartItems(): MenuItem[];
  talents?: TalentDesk;
}
interface TalentDesk { talents: { take(id: TalentId, l: number): boolean; held: Talent[]; left(l: number): number; rank(id: TalentId): number; spent: number }; offer(): Talent[]; take(t: Talent, b?: () => void): void; sync(): number }
interface Roll { n: number; a?: Mission; held?: { a: Mission }; live: boolean; swap(): void; more(): void; side?: { lead: Lead; other: boolean }; item(): MenuItem[] }
interface Game {
  flow?: Flow; acts?: Mission[]; packs?: { roll?: Roll }[]; eco?: { menu(t: string, i: MenuItem[]): void };
  objective?: { text: string; progress?: string } | null;
  active?: Mission | null;
  offered?(a: Mission): boolean;
  offer?(a: Mission): void;
  refreshObjective?(): void;
}

let game: Game | undefined;
let flow: Flow | undefined;
let roll: Roll | undefined;
let hidden = false;
let noSwap = false;
let hiddenOf: unknown;

const leadOk = (l: Lead | undefined) => !l || verdict(l.a, l.view?.title ?? '', l.view?.text ?? '', l.view as Marked) !== 'rough';
const chainOk = () => !roll?.a || missionOk(roll.a);

function sweep() {
  const f = flow;
  if (!f) return;
  if (f.lead && !leadOk(f.lead)) { f.lead = undefined; f.gap = 0; f.idle = 0; }
  if (f.failed && !missionOk(f.failed.t.a)) f.failed = undefined;
  if (roll) {
    if (roll.n && !chainOk()) roll.n = 0;
    if (roll.held && !missionOk(roll.held.a)) roll.held = undefined;
  }
}

export function answerOk(a: string) {
  if (!peaceful()) return true;
  if (hidden) return false;
  if (a === 'swap') return !noSwap && chainOk() && leadOk(flow?.lead);
  if (a === 'talent') return TALENTS.some(talentOk);
  return true;
}
export const sliceOk = (a: string, s: { label: string; detail?: string }) =>
  !peaceful() || ((a !== 'swap' || (chainOk() && leadOk(flow?.lead))) && friendly(s.label) && friendly(s.detail));

const hints = (list: readonly Hint[] | undefined, field = here()) => {
  const out: Hint[] = [];
  for (const h of list ?? []) {
    const mark = marked(h as Marked);
    if (mark === false) continue;
    const text = mark ? h.text : calm(h.text, field);
    if (text) out.push(text === h.text ? h : { ...h, text });
  }
  return out;
};

export function offerCard(v: OfferView | null): OfferView | null {
  if (!peaceful()) return v;
  hidden = noSwap = false; hiddenOf = undefined;
  if (!v) return v;
  const f = flow, lead = f?.lead, failed = f?.failed?.t.a;
  const a = (v as { a?: Mission }).a ?? (lead && (lead.view.title === v.title || lead.a.name === v.title) ? lead.a : failed && failed.name === v.title ? failed : lead?.a ?? failed);
  const how = verdict(a, v.title ?? '', v.text ?? '', v as Marked);
  if (how === 'rough') { hidden = true; hiddenOf = f?.failed ?? lead; f?.bind(''); return null; }
  const field = fieldOf(a), own = marked(v as Marked) === true;
  const say = (t: string) => (own ? t : calm(t, field));
  let list = hints(v.hints, field);
  if (!chainOk()) { noSwap = true; list = list.filter((h) => !/\{key:swap|^K$/.test(h.key)); }
  if (list.length < v.hints.length && v.hints.some((h) => /\{key:swap|^K$/.test(h.key)) && !list.some((h) => /\{key:swap|^K$/.test(h.key))) noSwap = true;
  return {
    ...v, eyebrow: say(v.eyebrow) || 'Up next', aside: v.aside && say(v.aside), title: say(v.title) || say(a?.name ?? '') || 'Something to do',
    text: say(v.text), meta: v.meta?.map(say).filter(Boolean), hints: list,
  };
}

export function resultCard(v: ResultView): ResultView {
  if (!peaceful()) return v;
  const field = here();
  return {
    ...v, eyebrow: calm(v.eyebrow, field) || 'Complete', title: calm(v.title, field) || 'Activity', note: calm(v.note, field),
    rows: v.rows.map(([a, b]): [string, string] => [calm(a, field), calm(b, field)]).filter(([a]) => !!a),
    hints: v.hints && hints(v.hints, field),
  };
}

export function meterCard(v: MeterView | null): MeterView | null {
  if (!peaceful() || !v) return v;
  const field = here();
  return {
    ...v, eyebrow: calm(v.eyebrow, field), stars: calm(v.stars, field), tip: calm(v.tip, field), note: calm(v.note, field),
    gauges: v.gauges.filter((g) => friendly(g.name, field)),
  };
}

export function popCard(title: string, parts: (string | { good: string })[] | null): [string, typeof parts] {
  if (!peaceful() || !parts) return [title, parts];
  const t = calm(title, here());
  if (!t) return ['', null];
  return [t, parts.map((p) => (typeof p === 'string' ? calm(p, here()) : { good: calm(p.good, here()) })).filter((p) => (typeof p === 'string' ? !!p : !!p.good))];
}


const KNOWN_ROUGH = /\b(?:patrol pursuit|stop that thief|stolen wheels|joyrider|sparring|prankster on the loose|another pickup|repo|getaway)\b/i;
const knownRough = (t: string) => KNOWN_ROUGH.test(pickupOpen() ? t.replace(/\banother pickup\b/gi, ' ') : t);
const SAFE_ROW = /^(?:back|close|not now|keep going|abandon activity|later|cancel|keep my talents|your talents|leave|no|yes)$/i;

function named(label: string): Mission | undefined {
  let best: Mission | undefined;
  for (const a of game?.acts ?? flow?.d.list() ?? []) {
    if (a.name && a.name.length > 3 && label.includes(a.name) && (!best || a.name.length > (best.name?.length ?? 0))) best = a;
  }
  return best;
}

export function menuRows(items: MenuItem[], about?: Mission): MenuItem[] {
  if (!peaceful() || !Array.isArray(items)) return items;
  const out: MenuItem[] = [];
  for (const it of items) {
    const label = String(it.label ?? ''), detail = it.detail === undefined ? undefined : String(it.detail);
    const mark = marked(it as Marked);
    if (mark === false) continue;
    const a = (it as { activity?: Mission }).activity ?? named(label) ?? (/^(?:start|replay|retry|restart activity|skip this section)\b/i.test(label) ? about : undefined);
    if (a && !missionOk(a)) continue;
    if (!mark && !a) {
      const ok = (t: string) => { const r = roughOf(t, here()); return !r || (r === 'theft' && lawful(it as Marked)); };
      if (knownRough(label) || !ok(label)) continue;
      if (detail && !ok(detail) && !calm(detail, here())) continue;
    }
    const field = a ? fieldOf(a) : here();
    const say = (t: string) => (mark || SAFE_ROW.test(t) || (roughOf(t, field) === 'theft' && lawful(it as Marked)) ? t : calm(t, field));
    const l = say(label);
    if (!l) continue;
    const run = it.run;
    const row = { ...it, label: l, detail: detail === undefined ? detail : say(detail), run: () => { if (a && !missionOk(a)) return; run?.call(it); } };
    if (a && mark === undefined) (row as Marked).rough = false;
    out.push(row);
  }
  return out;
}

const menus = new WeakSet<object>();
function guardMenus(eco: { menu(t: string, i: MenuItem[]): void } | undefined) {
  if (!eco) return;
  const proto = Object.getPrototypeOf(eco) as typeof eco | null;
  const on = proto && Object.hasOwn(proto, 'menu') ? proto : eco;
  if (menus.has(on)) return;
  menus.add(on);
  const open = on.menu;
  on.menu = function (title, items) {
    const a = named(String(title ?? '')) ?? flow?.b.run()?.a;
    if (a && !missionOk(a) && !flow?.b.run()) return;
    if (!a && peaceful() && knownRough(String(title))) return;
    open.call(this, calm(String(title ?? ''), a ? fieldOf(a) : here()) || 'Activities', menuRows(items, a));
  };
}


function guardTalents(t: TalentDesk | undefined) {
  if (!t?.talents) return;
  const T = t.talents, take = T.take.bind(T), left = T.left.bind(T), offer = t.offer.bind(t), pick = t.take.bind(t);
  T.take = (id, l) => talentOk(talent(id)) && take(id, l);
  T.left = (l) => Math.min(left(l), TALENTS.reduce((n, k) => n + (talentOk(k) ? MAX_RANK - T.rank(k.id) : 0), 0));
  Object.defineProperty(T, 'held', { configurable: true, get: () => TALENTS.filter((k) => T.rank(k.id) > 0 && talentOk(k)) });
  t.offer = () => {
    const o = offer(), ok = o.filter(talentOk);
    if (ok.length === o.length) return o;
    const world = new Set((flow?.b.offered() ?? []).map((a) => a.kind ?? ''));
    for (const k of [...draft(T as never, { played: new Map(), world }), ...TALENTS]) {
      if (ok.length >= o.length) break;
      if (talentOk(k) && T.rank(k.id) < MAX_RANK && !ok.includes(k)) ok.push(k);
    }
    return ok;
  };
  t.take = (k, b) => { if (talentOk(k)) pick(k, b); };
  t.sync();
}


export function guardOffers(g: object): () => void {
  game = g as Game; flow = game.flow; hidden = noSwap = false;
  judgedBy(g);
  if (!peaceful() || !flow) return () => {};
  const f = flow, b = f.b;
  roll = game.packs?.find((p) => p?.roll)?.roll;

  const offered = b.offered.bind(b), unlocked = b.unlocked.bind(b), launch = b.launch.bind(b);
  b.offered = () => offered().filter((a) => missionOk(a));
  b.unlocked = (a) => missionOk(a) && unlocked(a);
  b.launch = (a, ...r) => { if (missionOk(a)) launch(a, ...r); };
  if (b.apps) {
    const apps = b.apps.bind(b);
    b.apps = () => apps().filter((p) => {
      const mark = marked(p as Marked);
      if (mark !== undefined) return mark;
      return !(typeof p.label === 'string' && (knownRough(p.label) || roughOf(p.label))) && !roughName((p as { id?: string }).id);
    });
  }

  const update = f.update.bind(f), take = f.take.bind(f), retry = f.retry.bind(f), bind = f.bind.bind(f), offerNext = f.offerNext.bind(f), next = f.next.bind(f);
  const menuItems = f.menuItems.bind(f), restartItems = f.restartItems.bind(f);
  f.update = (dt) => { sweep(); update(dt); sweep(); };
  f.offerNext = () => {
    for (let i = 0; i < 4; i++) {
      offerNext();
      if (leadOk(f.lead)) return;
      const a = f.lead!.a, passed = (f as { passed?: Set<string> }).passed;
      passed?.add(a.id); f.lead = undefined;
    }
    f.gap = 5;
  };
  f.next = () => {
    const n = next();
    if (!n || verdict(n.pick.a, n.pick.a.name ?? '', n.pitch ?? '') !== 'rough') return n;
    const a = b.offered().find((q) => verdict(q, q.name ?? '', q.description ?? '') !== 'rough');
    return a ? { ...n, pick: { ...n.pick, a }, pitch: '' } : null;
  };
  f.take = () => { if (hidden || !leadOk(f.lead)) { sweep(); return; } take(); };
  f.retry = () => {
    const a = b.run() ? f.attempt?.a ?? b.run()!.a : f.failed?.t.a;
    if (a && !missionOk(a)) { sweep(); return false; }
    if (hidden && !b.run()) return false;
    return retry();
  };
  f.bind = (label, fn, p) => {
    if (!fn) return bind(label);
    const a = f.failed?.t.a ?? f.lead?.a;
    if (hidden && hiddenOf !== (f.failed ?? f.lead)) hidden = false;
    if ((a && !missionOk(a)) || !leadOk(f.lead) || hidden) return bind('');
    bind(calm(label, fieldOf(a)) || 'Start', () => {
      if (hidden || (a && !missionOk(a)) || !leadOk(f.lead)) { sweep(); return; }
      fn();
    }, p);
  };
  f.menuItems = (a) => { sweep(); return menuRows(menuItems(a), a ?? f.failed?.t.a); };
  f.restartItems = () => { const a = b.run()?.a; return a && !missionOk(a) ? [] : menuRows(restartItems(), a); };

  if (roll) {
    const r = roll, swap = r.swap.bind(r), more = r.more.bind(r), item = r.item.bind(r);
    r.swap = () => { if (answerOk('swap')) swap(); };
    r.more = () => { if (chainOk()) more(); };
    r.item = () => (chainOk() ? item() : []);
  }
  guardTalents(f.talents);
  guardMenus(game.eco ?? f.d.eco);

  const G = game;
  if (G.offered) { const o = G.offered.bind(G); G.offered = (a) => missionOk(a) && o(a); }
  if (G.offer) { const o = G.offer.bind(G); G.offer = (a) => { if (missionOk(a)) o(a); }; }
  if (G.refreshObjective) { const o = G.refreshObjective.bind(G); G.refreshObjective = () => { o(); goal(); }; }
  sweep();
  return () => { sweep(); goal(); };
}

function goal() {
  const a = game?.active;
  if (a) setHere(fieldOf(a));
  const o = game?.objective;
  if (!o) return;
  const field = here();
  if (o.text) o.text = calm(o.text, field) || (a && knownFriendly(a) ? 'Keep going' : '…');
  if (o.progress) o.progress = calm(o.progress, field);
}
