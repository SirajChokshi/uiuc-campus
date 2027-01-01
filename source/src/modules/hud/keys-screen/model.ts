import type { Interaction, Interactions } from '../../../core/interactions.ts';
import { MY_CAR, RECOVER, SHOWN } from '../../../core/keys/keys-text/slices.ts';
import { layout, type Layout } from '../../../core/keys/layout.ts';
import { caps, reach } from '../../../core/keys/prompt.ts';
import { BUTTONS, CONTEXTS, IN_SETTINGS, KEYS, ON_WHEEL, PAD_NAMES, useIn, type Act, type Context, type Does, type Slot, type Use } from '../../../core/keys/scheme.ts';
import type { Services } from '../../../core/types.ts';
import type {} from '../../player/api.ts';
import type {} from '../../skate/api.ts';
import type {} from '../../vehicles/api.ts';
import { calmNote, calmName, calmUseIn, hiddenSlot, idAllowed, learnFriendly, moveAllowed, sayable, sectionAllowed, type Marked } from '../peaceful-screen/rules.ts';
import { peaceful } from '../../../core/peaceful.ts';
import { hasActivitiesKey } from '../gameplay.ts';
import { flipName } from '../keys-wheel/commands.ts';
import { fightMoves, hasShove, HEAVY_CHORD, SKATE_MOVES, type Move } from './moves.ts';

export type GroupId = 'foot' | 'fight' | 'drive' | 'bike' | 'skate' | 'general';
export interface Group { id: GroupId; title: string; ctx: Context }

const GROUPS: readonly Group[] = [
  { id: 'foot', title: 'On foot', ctx: 'foot' },
  { id: 'fight', title: 'Fighting', ctx: 'fight' },
  { id: 'drive', title: 'Driving', ctx: 'drive' },
  { id: 'bike', title: 'Bikes', ctx: 'drive' },
  { id: 'skate', title: 'Skateboard', ctx: 'skate' },
  { id: 'general', title: 'General', ctx: 'foot' },
];

export interface Features {
  fight: boolean; drive: boolean; bike: boolean; skate: boolean;
  heal: boolean; activities: boolean; garage: boolean; radio: boolean; offers: boolean; sky: boolean;
  toggleSprint?: boolean; shove?: boolean;
  wheelMenu?: boolean;
}

const fn = (f: unknown) => typeof f === 'function';

export function featuresOf(S: Partial<Services>, prompts?: Interactions, tuning?: { toggleSprint?: boolean }): Features {
  const V = S.vehicles, A = S.activities;
  const items = (prompts as { items?: unknown } | undefined)?.items;
  let garage = false;
  learnFriendly(S);
  if (V && items instanceof Set) for (const i of items as Set<Interaction>) if (i.action === 'horn' && !i.at && /garage/i.test(String(i.label)) && sayable(String(i.label), i as Marked)) garage = true;
  return {
    fight: !!S.player?.melee && idAllowed('fight'), drive: !!V,
    bike: !!V && (V.ride !== undefined || fn(V.holdDriver)),
    skate: !!S.skate, heal: fn(A?.useItem), activities: hasActivitiesKey(A), garage, radio: !!S.audio, offers: !!A, sky: !!S.env,
    toggleSprint: !!tuning?.toggleSprint, shove: hasShove(S.player?.melee),
    wheelMenu: fn(A?.openProgress) || fn(A?.openMenu),
  };
}

export const groupsFor = (f: Features) => GROUPS.filter((g) => sectionAllowed(g.id, g.title) && (g.id === 'foot' || g.id === 'general' || f[g.id]));

function present(a: Does, c: Context, f: Features): boolean {
  switch (a) {
    case 'skateboard': return f.skate;
    case 'heavy': return f.fight;
    case 'heal': return f.heal;
    case 'activities': return f.activities;
    case 'horn': return c === 'drive' ? f.drive : f.garage;
    case 'vehicle': case 'lights': return f.drive;
    case 'radio': case 'tuner': case 'radioWheel': return c === 'drive' ? f.drive && f.radio : f.activities;
    case 'vehicleFire': case 'leave': case 'dismiss': case 'swap': case 'talent': return f.offers;
    case 'time': case 'weather': return f.sky;
    default: return true;
  }
}

export function split(label: string): [string, string] {
  const m = /^(.*?)\s*\(([^)]*)\)$/.exec(label);
  return m ? [m[1], cap1(m[2])] : [label, ''];
}
const cap1 = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

const SHARED: Partial<Record<Does, { car?: (l: string) => string; bike: ((l: string) => string) | null }>> = {
  jump: { car: (l) => half(l, 0), bike: (l) => half(l, 1) },
  interact: { car: (l) => half(l, 0), bike: (l) => half(l, 1).replace(/ on a bike$/i, '') },
  horn: { car: (l) => l.replace(/ \/ bell$/i, ''), bike: (l) => (/bell/i.test(l) ? 'Bell' : l) },
  sprint: { bike: (l) => (l === 'Boost' ? 'Sprint' : l) },
  forward: { bike: (l) => (l === 'Accelerate' ? 'Pedal' : l) },
  back: { bike: (l) => half(l, 0) },
  vehicle: { bike: (l) => (/^exit/i.test(l) ? 'Get off' : l) },
  tuner: { bike: () => 'Action wheel (hold)' }, radio: { bike: null }, vehicleFire: { bike: null },
};
function half(l: string, i: number) { const p = l.split(' / '); return cap1(p[i] ?? p[0]); }

function useFor(c: { use: Slot['use']; id?: string }, g: Group, f: Features): Use | undefined {
  const u = calmUseIn(c, g.ctx);
  if (!u) return;
  if (peaceful() && (g.ctx === 'fight' || (c.id && hiddenSlot(c as Slot)))) return;
  if (u.does === 'more') {
    const idle = u.idle && present(u.idle, g.ctx, f) ? u.idle : undefined;
    if (idle || !u.idle) return idle || f.offers || f.drive ? u : undefined;
    return f.offers ? { does: 'more', label: 'Answer offer' } : undefined;
  }
  if (!present(u.does, g.ctx, f)) return;
  if (g.ctx !== 'drive') return u;
  const s = SHARED[u.does];
  if (!s) return u;
  if (g.id === 'bike') return s.bike ? { ...u, does: u.does === 'tuner' ? 'wheel' : u.does, label: s.bike(u.label) } : undefined;
  return s.car ? { ...u, label: s.car(u.label) } : u;
}

const MOVE: readonly Does[] = ['forward', 'left', 'back', 'right'];
const LOOK: readonly Does[] = ['lookLeft', 'lookRight'];
const isMove = (u?: Use) => !!u && MOVE.includes(u.does);

const everywhere = (c: { use: Slot['use'] }) => !!c.use.all && CONTEXTS.every((x) => !c.use[x]);

function listed(c: { use: Slot['use'] }, g: Group, f: Features): Use | undefined {
  const u = useFor(c, g, f);
  if (!u) return;
  if (everywhere(c) && !isMove(u)) return g.id === 'general' ? u : undefined;
  if (g.id === 'general') return;
  return c.use[g.ctx] || g.id === 'foot' || isMove(u) || (g.id === 'fight' && u.does === 'attack') ? u : undefined;
}

const actOf = (u: Use): Does => (u.does === 'more' && u.idle) || u.does;

const NOTES: Partial<Record<GroupId, Partial<Record<Does, string>>>> = {
  foot: { slide: 'While sprinting' },
  fight: { attack: 'Tap three times for a combo', heavy: 'Breaks a raised guard', slide: 'While sprinting' },
  drive: { vehicleFire: 'Such as a fire hose' },
};

function words(u: Use, g: Group): [string, string] {
  const [label, detail] = split(u.label);
  if (!detail && label.includes(' / ') && (u.does === 'more' || (u.does === 'sprint' && g.id === 'skate'))) return [half(label, 0), half(label, 1)];
  return [label, detail || NOTES[g.id]?.[actOf(u)] || ''];
}

export function joined(labels: string[]): string {
  if (labels.length === 1) return labels[0];
  const first = labels.map((l) => l.split(' ')[0]);
  if (first.every((w) => w === first[0]) && labels.every((l) => l.includes(' '))) return first[0];
  return labels.map((l, i) => (i ? low(l.split(' / ')[0]) : l.split(' / ')[0])).join(' / ');
}


export interface Row {
  label: string;
  detail: string;
  slots: string[];
  fixed?: string;
  chord?: boolean;
  either?: boolean;
  does: Does;
}

export interface Section { group: Group; rows: Row[]; moves: Row[]; wheel: Wheel }

const optional = (s: Slot) => !s.keys.length;
const ORDER: Partial<Record<GroupId, Does[]>> = {
  fight: ['forward', 'attack', 'heavy', 'jump', 'sprint', 'slide'],
  skate: ['forward', 'left', 'sprint', 'jump', 'interact', 'walk', 'vehicle', 'skateboard', 'activities', 'more'],
  general: ['lookLeft', 'camera', 'lookBack', 'map', 'phone', 'wheel', 'heal', 'dismiss', 'leave', 'pause'],
};

function merge(rows: Row[], u: Use, id: string, g: Group) {
  const [label, detail] = words(u, g), does = actOf(u);
  const same = rows.find((r) => r.label === label && (r.does === does || (g.id === 'skate' && does === 'skateboard' && r.does === 'vehicle')));
  if (same) { same.slots.push(id); same.either = true; } else rows.push({ label, detail, slots: [id], does });
}

function cluster(found: [Slot, Use][], acts: readonly Does[]): Row | null {
  const parts = acts.map((a) => found.find(([, u]) => u.does === a)).filter((p): p is [Slot, Use] => !!p);
  if (!parts.length) return null;
  return { label: joined(parts.map(([, u]) => u.label)), detail: '', slots: parts.map(([s]) => s.id), does: parts[0][1].does };
}

export function slotFor(a: Act, c: Context, L: Layout = layout, prefer?: (s: Slot) => boolean): Slot | undefined {
  const live = KEYS.filter((s) => L.keyOf(s.id));
  const own = live.filter((s) => useIn(s, c)?.does === a);
  return (prefer && own.find(prefer)) || own[0] || live.find((s) => { const u = useIn(s, c); return u?.does === 'more' && u.idle === a; })
    || (a === 'radio' ? live.find((s) => useIn(s, c)?.does === 'tuner') : undefined);
}

function movesFor(g: Group, f: Features, has: (a: Act) => boolean): readonly Move[] {
  if (g.id === 'fight') return idAllowed('fight') ? fightMoves(has('heavy'), !!f.shove) : [];
  return g.id === 'skate' ? SKATE_MOVES.filter(moveAllowed) : [];
}

function resolve<T>(moves: readonly Move[], find: (a: Act) => T | undefined, chord: (a: Act) => T[] | undefined) {
  const out: { m: Move; parts: T[] }[] = [];
  for (const m of moves) {
    const parts: T[] = [];
    let ok = true;
    for (const step of m.steps) {
      const hit = step.map(find).find((x) => x !== undefined);
      const alt = hit === undefined ? step.map(chord).find(Boolean) : [hit];
      if (alt) parts.push(...alt); else { ok = false; break; }
    }
    if (ok) out.push({ m, parts });
  }
  return out;
}

export function keySections(f: Features, L: Layout = layout): Section[] {
  return groupsFor(f).map((g) => {
    const found: [Slot, Use][] = [];
    for (const s of KEYS) { const u = !optional(s) && listed(s, g, f); if (u) found.push([s, u]); }
    const rows: Row[] = [];
    const add = (r: Row | null) => { if (r) rows.push(r); };
    if (g.id === 'foot' || g.id === 'fight') add(cluster(found, MOVE));
    else { add(cluster(found, ['forward', 'back'])); add(cluster(found, ['left', 'right'])); }
    const look = cluster(found, LOOK);
    if (look) add({ ...look, label: look.label === 'Look' ? 'Look around' : look.label, fixed: caps('look', 'foot', false)[0] });
    for (const [s, u] of found) if (!isMove(u) && !LOOK.includes(u.does)) merge(rows, u, s.id, g);
    if (g.id === 'general') for (const s of KEYS) {
      const u = s.use.game;
      if (u?.does !== 'leave' || !present('leave', 'game', f) || (optional(s) && !L.keyOf(s.id))) continue;
      const same = rows.find((r) => r.does === 'leave');
      if (same) { same.slots.push(s.id); same.either = true; } else rows.push({ label: 'Leave a minigame', detail: split(u.label)[1], slots: [s.id], does: 'leave' });
    }
    const order = ORDER[g.id];
    if (order) { const at = (r: Row) => { const i = order.indexOf(r.does); return i < 0 ? order.length : i; }; rows.sort((a, b) => at(a) - at(b)); }
    const find = (a: Act) => slotFor(a, g.ctx, L, (s) => !s.use.all && !!s.use[g.ctx])?.id;
    const has = (a: Act) => !!find(a);
    const moves = resolve(movesFor(g, f, has), find, (a) => {
      if (a !== 'heavy') return;
      const c = HEAVY_CHORD.steps.map(([x]) => find(x));
      return c.every(Boolean) ? (c as string[]) : undefined;
    }).filter(({ m }) => !rows.some((r) => r.label === m.label)).map(({ m, parts }): Row => ({ label: m.label, detail: m.detail ?? '', slots: parts, chord: g.id === 'fight' && parts.length > 1, does: m.steps[m.steps.length - 1][0] }));
    return { group: g, rows, moves, wheel: wheelFor(g, f, false, L) };
  }).filter((s) => !peaceful() || s.rows.length > 0);
}

export const onlyBound = (s: Slot) => !s.keys.length && (['radio', 'activities', 'board'].includes(s.id) || IN_SETTINGS.some((a) => s.use.all?.does === a));

export interface Extra { id: string; label: string; detail: string }

export function extras(f: Features, L: Layout = layout, kept: ReadonlySet<string> = new Set(), g?: Group): Extra[] {
  const out: Extra[] = [];
  for (const s of KEYS) {
    if (!optional(s)) continue;
    const at = CONTEXTS.filter((c) => { const u = calmUseIn(s, c); return u && present(u.does, c, f) && (c !== 'fight' || f.fight); });
    if (!at.length || hiddenSlot(s)) continue;
    const here = g && g.id !== 'general' ? g : undefined;
    if (here && (!at.includes(here.ctx) || !useFor(s, here, f))) continue;
    if (here && (here.id === 'skate' || here.id === 'fight') && everywhere(s) && !(here.id === 'fight' && s.use.all?.does === 'attack')) continue;
    const c = here?.ctx ?? at[0], a = actOf(useIn(s, c)!) as Act;
    if (onlyBound(s) && !L.keyOf(s.id) && !kept.has(s.id)) continue;
    const other = KEYS.find((o) => !optional(o) && L.keyOf(o.id) && (useIn(o, c)?.does === a || useIn(o, c)?.idle === a));
    const where = IN_SETTINGS.includes(a) ? 'Also in Settings › World'
      : other ? `Also ${L.name(L.keyOf(other.id))}${c === 'drive' && !here ? ' while driving' : ''}`
      : ON_WHEEL.includes(a) ? 'Also on the action wheel' : '';
    out.push({ id: s.id, label: here?.ctx === 'drive' && s.use.drive && a === 'unstick' ? split(s.use.drive.label)[0] : calmName(s), detail: calmNote(where) });
  }
  return out.sort((x, y) => +/Settings/.test(x.detail) - +/Settings/.test(y.detail));
}

export function nameIn(id: string, g: Group | undefined, f: Features): string {
  const s = KEYS.find((k) => k.id === id);
  if (!s) return id;
  if (g && optional(s)) return extras(f, layout, new Set([id]), g).find((x) => x.id === id)?.label ?? calmName(s);
  const u = g ? useFor(s, g, f) : undefined;
  return u ? split(u.label)[0] : calmName(s);
}

export function elsewhere(id: string, g: Group, f: Features): string {
  const s = KEYS.find((k) => k.id === id);
  if (!s || optional(s) || everywhere(s)) return '';
  const here = nameIn(id, g, f), seen = new Set([here]), out: string[] = [];
  for (const o of groupsFor(f)) {
    if (o.id === g.id || o.id === 'general' || isMove(useIn(s, o.ctx))) continue;
    const u = listed(s, o, f), n = u && split(u.label)[0];
    if (n && !seen.has(n)) { seen.add(n); out.push(`${n} (${o.title.toLowerCase()})`); }
  }
  return out.slice(0, 3).join(', ');
}


export interface Wheel { cap: string; slot?: string; items: string[];   more?: string }

const SLICES: [Act, string, readonly Context[]][] = [
  ['skateboard', 'Skateboard', ['foot']],
  ['skateboard', 'Get off', ['skate']],
  ['lights', 'Headlights', ['drive']],
  ['heal', 'Quick heal', CONTEXTS],
  ['activities', 'Activities', CONTEXTS],
  ['map', 'Map', CONTEXTS],
  ['phone', 'Phone', CONTEXTS],
  ['camera', 'Camera', CONTEXTS],
  ['walk', 'Walk', ['foot', 'fight']],
  ['unstick', 'Get unstuck', CONTEXTS],
  ['horn', 'My garage', ['foot', 'fight']],
];

export function wheelFor(g: Group, f: Features, pad: boolean, L: Layout = layout): Wheel {
  const none = { cap: '', items: [] };
  if (g.id === 'general') return none;
  const c = g.ctx, car = g.id === 'drive' && f.radio;
  let cap = '', slot: string | undefined;
  if (pad) {
    const b = BUTTONS.find((x) => useIn(x, c)?.does === 'wheel') ?? BUTTONS.find((x) => useIn(x, c)?.does === 'tuner');
    if (b) cap = PAD_NAMES[b.b];
  } else {
    const s = slotFor('wheel', c, L);
    if (s) { slot = s.id; cap = L.name(L.keyOf(s.id)); }
  }
  if (!cap) return none;
  const items = SLICES.filter(([a, l, at]) => at.includes(c) && idAllowed(a) && sayable(l) && (a === 'activities' ? f.wheelMenu ?? f.activities : present(a, c, f)))
    .map(([a, l]) => (c !== 'drive' ? l : a === 'unstick' ? 'Reset vehicle' : a === 'lights' && g.id === 'bike' ? 'Lights' : l));
  const flip = flipName({ context: c, by: 'wheel', latched: true, pages: 2 }, pad);
  const pages = [car ? 'Radio' : '', f.heal ? 'Backpack' : ''].filter(Boolean);
  const more = !pages.length || !flip ? '' : pad && car ? `Opens on Radio; ${flip} switches pages` : `${flip} switches to ${pages.join(' or ')}`;
  if (peaceful()) {
    for (let i = 0; i < items.length; i++) items[i] = SHOWN[items[i]] ?? items[i];
    const own = c === 'foot' || c === 'fight' || c === 'skate' ? [MY_CAR, RECOVER] : c === 'drive' && g.id !== 'bike' ? [RECOVER] : [];
    items.unshift(...own.filter((n) => !items.includes(n)));
  }
  return { cap, slot, items, more };
}


export type Spot = number | 'LS' | 'RS';
export interface Callout { at: Spot; name: string; label: string; detail: string; does: Does; shared: boolean }
export interface PadMove { label: string; detail: string; caps: string[]; chord: boolean }
export interface PadPage { group: Group; callouts: Callout[]; moves: PadMove[]; wheel: Wheel; note: string }

const spotOf = (name: string): Spot => { const i = PAD_NAMES.indexOf(name); return i < 0 ? (name.startsWith('R') ? 'RS' : 'LS') : i; };

function padWords(u: Use, g: Group, f: Features): [string, string] {
  let [label, detail] = words(u, g);
  if (u.does === 'sprint' && /slide/i.test(detail)) detail = f.toggleSprint ? 'Double-tap to slide' : 'Press again to slide';
  if (u.does === 'sprint' && g.id === 'skate') {
    const main = BUTTONS.map((x) => x.use.skate).find((x) => x?.does === 'sprint')?.label ?? label;
    [label, detail] = [half(main, 0), main.includes(' / ') ? half(main, 1) : detail];
  }
  return [label, detail];
}

export function padPage(g: Group, f: Features): PadPage {
  if (!sectionAllowed(g.id, g.title)) return { group: g, callouts: [], moves: [], wheel: { cap: '', items: [] }, note: '' };
  const out: Callout[] = [], c = g.ctx, general = g.id === 'general';
  const keyLabel = (a: Act) => { const s = KEYS.find((k) => useIn(k, c)?.does === a); return (s && useFor(s, g, f)?.label) ?? ''; };
  const pedals = caps('pedals', c, true);
  if (pedals.length === 2 && pedals.every((p) => typeof spotOf(p) === 'number')) {
    (['forward', 'back'] as Act[]).forEach((a, i) => out.push({ at: spotOf(pedals[i]), name: pedals[i], label: keyLabel(a), detail: '', does: a, shared: false }));
    out.push({ at: 'LS', name: caps('steer', c, true)[0], label: joined([keyLabel('left'), keyLabel('right')]), detail: '', does: 'left', shared: false });
  } else {
    const label = g.id === 'skate' ? joined([keyLabel('forward'), keyLabel('back'), keyLabel('left').split(' ')[0]]) : joined(MOVE.map((a) => keyLabel(a as Act)));
    out.push({ at: 'LS', name: caps('move', c, true)[0], label, detail: g.id === 'foot' ? 'Tilt gently to walk' : '', does: 'forward', shared: general });
  }
  out.push({ at: 'RS', name: caps('look', c, true)[0], label: 'Look around', detail: '', does: 'lookLeft', shared: !general });
  for (const b of BUTTONS) {
    const u = useFor(b, g, f);
    if (!u || out.some((o) => o.at === b.b)) continue;
    const common = everywhere(b) || u.does === 'wheel';
    const [label, d] = padWords(u, g, f);
    const again = out.some((o) => o.does === actOf(u) && o.label === label);
    const detail = again || (general && u.does === 'sprint') ? '' : d;
    out.push({ at: b.b, name: PAD_NAMES[b.b], label, detail, does: actOf(u), shared: general ? !common : common });
  }
  if (general) for (const b of BUTTONS) {
    const u = b.use.game;
    if (u?.does === 'leave' && present('leave', 'game', f)) {
      const o = out.find((x) => x.at === b.b);
      if (o) { o.detail = 'In minigames, hold to leave'; o.shared = false; }
    }
  }
  const find = (a: Act): string | undefined => {
    if (MOVE.includes(a)) return reach(a, c, true)?.name;
    const b = BUTTONS.find((x) => useIn(x, c)?.does === a) ?? BUTTONS.find((x) => { const u = useIn(x, c); return u?.does === 'more' && u.idle === a; });
    return b && PAD_NAMES[b.b];
  };
  const moves = resolve(movesFor(g, f, (a) => !!find(a)), find, (a) => {
    if (a !== 'heavy') return;
    const k = HEAVY_CHORD.steps.map(([x]) => find(x));
    return k.every(Boolean) ? (k as string[]) : undefined;
  }).map(({ m, parts }): PadMove => ({ label: m.label, detail: m.detail ?? '', caps: parts.length === 2 && parts.every((p) => p.startsWith('LS')) ? [caps('steer', c, true)[0]] : parts, chord: g.id === 'fight' }));
  const note = general ? calmNote(`L3 and R3 mean pressing in the sticks.${f.sky ? ' Time and weather are in Settings › World.' : ''} On the map, the triggers zoom and the bumpers move through the list.`) : '';
  return { group: g, callouts: out, moves, wheel: wheelFor(g, f, true), note };
}
