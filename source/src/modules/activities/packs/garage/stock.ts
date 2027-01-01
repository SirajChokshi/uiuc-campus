import type { BodyInfo, VehicleKind, VehiclesService } from '../../../vehicles/api.ts';
import { CATALOG, lower, pull, type Model } from './ledger.ts';

const SUITS: Record<string, string[]> = {
  starter: ['subcompact', 'cheap', 'compact'],
  sedan: ['midsize', 'luxury'],
  van: ['minivan', 'passenger'],
  suv: ['midsize'],
  pickup: ['fullsize'],
  rally: ['rally', 'five'],
  sports: ['sport'],
  offroad: ['offroad'],
  track: ['sport'],
  legend: ['muscle', 'luxury'],
};

export const mph = (ms: number) => Math.round(ms * 2.23694);

export function styleOf(list: readonly BodyInfo[] | undefined, m: Model): BodyInfo | undefined {
  if (!list?.length) return undefined;
  for (const tag of SUITS[m.id ?? (m.price ? m.kind : 'starter')] ?? []) {
    const hit = list.find((b) => b.tags.includes(tag));
    if (hit) return hit;
  }
  return list[0];
}
export const stockOf = (vs: VehiclesService, m: Model, id?: string) => {
  const list = vs.models?.(m.kind);
  return (id && list?.find((b) => b.id === id)) || styleOf(list, m);
};

export type Trait = 'sprint' | 'top' | 'grip' | 'damage' | 'brake';
interface Measure {
  trait: Trait;
  of: (b: BodyInfo) => number;
  edge: number;
  best: string; and: string;
}
const gain = (a: number, b: number) => (b > 0 && Number.isFinite(a) ? a / b - 1 : 0);
const TRAITS: Measure[] = [
  { trait: 'sprint', of: (b) => 1 / b.sprint, edge: 0.05, best: 'Quickest to 60 mph', and: 'quickest to 60 mph' },
  { trait: 'top', of: (b) => b.topSpeed, edge: 0.08, best: 'Highest top speed', and: 'highest top speed' },
  { trait: 'damage', of: (b) => 1 / b.damage, edge: 0.1, best: 'Toughest', and: 'toughest' },
  { trait: 'grip', of: (b) => b.grip, edge: 0.1, best: 'Grippiest', and: 'grippiest' },
  { trait: 'brake', of: (b) => b.brake, edge: 0.1, best: 'Best brakes', and: 'best brakes' },
];
export function lead(trait: Trait, a: BodyInfo, b: BodyInfo) {
  if (trait === 'damage') return 1 - a.damage / b.damage;
  if (trait === 'sprint') return Number.isFinite(a.sprint) && Number.isFinite(b.sprint) ? 1 - a.sprint / b.sprint : 0;
  const t = TRAITS.find((q) => q.trait === trait)!;
  return gain(t.of(a), t.of(b));
}

export interface Claim { trait: Trait; best: boolean; text: string }

const pct = (x: number) => `${Math.round(x * 100)}%`;
function versus(trait: Trait, a: BodyInfo, b: BodyInfo) {
  const d = lead(trait, a, b);
  switch (trait) {
    case 'sprint': return `${(b.sprint - a.sprint).toFixed(1)} s quicker to 60 mph`;
    case 'top': return `${mph(a.topSpeed) - mph(b.topSpeed)} mph higher top speed`;
    case 'damage': return `${pct(d)} less crash damage`;
    case 'grip': return `${pct(d)} more grip`;
    case 'brake': return `${pct(d)} stronger brakes`;
    default: { const never: never = trait; return never; }
  }
}

export function claims(me: BodyInfo, base: BodyInfo, rivals: readonly BodyInfo[]): Claim[] {
  const others = [base, ...rivals];
  const field = TRAITS.map((t) => ({ t, over: lead(t.trait, me, base), ahead: Math.min(...others.map((o) => lead(t.trait, me, o))) }));
  const firsts = field.filter((f) => f.ahead >= f.t.edge / 2 && f.over >= f.t.edge);
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  if (firsts.length) return firsts.slice(0, 2).map(({ t }, i) => ({ trait: t.trait, best: true, text: i ? t.and : t.best }));
  return field.filter((f) => f.over >= f.t.edge).sort((x, y) => y.over / y.t.edge - x.over / x.t.edge).slice(0, 2).sort((x, y) => TRAITS.indexOf(x.t) - TRAITS.indexOf(y.t))
    .map(({ t }, i) => { const s = versus(t.trait, me, base); return { trait: t.trait, best: false, text: i ? s : cap(s) }; });
}

export function pitch(me: BodyInfo, base: BodyInfo, rivals: readonly BodyInfo[], baseName: string, below?: { b: BodyInfo; name: string }) {
  const c = claims(me, base, rivals);
  const figures = `${Number.isFinite(me.sprint) ? `0–60 mph in ${me.sprint.toFixed(1)} s` : `Top speed ${mph(me.topSpeed)} mph`}`;
  const step = below && !c[0]?.best ? TRAITS.find((t) => t.trait !== c[0]?.trait && lead(t.trait, me, below.b) >= t.edge) : undefined;
  const up = step && `${versus(step.trait, me, below!.b)} than the ${below!.name}`;
  if (!c.length) return up ? up[0].toUpperCase() + up.slice(1) : figures;
  if (up) return `${c[0].text} than ${baseName} · ${up}`;
  const said = c.map((q) => q.text).join(' and ');
  return c[0].best ? `${said} of the stock cars · ${figures}` : `${said} than ${baseName}`;
}

export function pitches(vs: VehiclesService, base: BodyInfo | undefined, baseName: string) {
  const out = new Map<VehicleKind, string>();
  if (!base) return out;
  const shelf = CATALOG.filter((m) => !m.id).map((m) => ({ m, b: stockOf(vs, m) }));
  let below: { b: BodyInfo; name: string } | undefined;
  for (const { m, b } of shelf) {
    if (!b) continue;
    out.set(m.kind, pitch(b, base, shelf.flatMap((o) => (o.m !== m && o.b ? [o.b] : [])), baseName, below));
    below = { b, name: lower(m.name) };
  }
  return out;
}

export function tuned(b: BodyInfo | undefined, engine: number) {
  const t = !b ? Infinity : engine ? b.sprintWith?.(pull(engine)) ?? Infinity : b.sprint;
  return Number.isFinite(t) ? t : null;
}
export function editionPitch(vs: VehiclesService, m: Model) {
  const t = tuned(stockOf(vs, m), m.kit?.engine ?? 0);
  return t ? `${m.blurb} · 0–60 mph in ${t.toFixed(1)} s` : m.blurb;
}
