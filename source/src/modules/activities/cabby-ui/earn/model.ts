import type { CabbyCar, DriverProfile, DriveState, Earnings, Receipt, RideTier } from '../../cabby-core/api.ts';

export type Range = 'session' | 'all';
export const CHART = 10;

const num = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export function span(sec: number): string {
  const s = Math.round(num(sec));
  if (s < 60) return `${s} sec`;
  if (s < 600) return s % 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s / 60} min`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return m % 60 && m < 600 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.round(m / 60)} hr`;
}

export function carried(p: DriverProfile): number {
  const legacy = num(p.legacy);
  return legacy && num(p.lifetime.rides) - legacy >= p.history.length ? legacy : 0;
}

export const firstRange = (s: DriveState, p: DriverProfile): Range => (num(s.session.rides) || (s.online && !num(p.lifetime.rides)) ? 'session' : 'all');

export interface Part { id: 'fare' | 'tip' | 'bonus' | 'other'; label: string; value: number; share: number }

export function parts(fare: number, tip: number, bonus: number, total: number, labels: [string, string, string] = ['Fares', 'Tips', 'Bonuses']): Part[] {
  const raw: [Part['id'], string, number][] = [['fare', labels[0], num(fare)], ['tip', labels[1], num(tip)], ['bonus', labels[2], num(bonus)]];
  const sum = raw.reduce((a, r) => a + r[2], 0), rest = Math.round(num(total) - sum);
  if (rest > 0) raw.push(['other', 'Other', rest]);
  const whole = sum + Math.max(0, rest);
  return raw.map(([id, label, value]) => ({ id, label, value, share: whole ? value / whole : 0 }));
}

export interface View {
  range: Range;
  e: Earnings;
  paid: number;
  old: number;
  perTrip: number;
  trips: Receipt[];
  chart: Receipt[];
  parts: Part[];
}

export function view(range: Range, s: DriveState, p: DriverProfile): View {
  const e = range === 'session' ? s.session : p.lifetime, rides = num(e.rides);
  const old = range === 'all' ? carried(p) : 0, paid = Math.max(0, rides - old);
  const trips = range === 'session' ? p.history.slice(0, rides) : p.history;
  return { range, e, paid, old, perTrip: paid ? num(e.total) / paid : 0, trips, chart: trips.slice(0, CHART).reverse(), parts: parts(e.fares, e.tips, e.bonus, e.total) };
}

export function indexOf(history: readonly Receipt[], r: Receipt): number {
  return history.findIndex((h) => h.id === r.id && h.rider === r.rider && h.to === r.to && Math.round(h.total) === Math.round(r.total) && Math.round(h.seconds) === Math.round(r.seconds));
}

export const earningsSig = (s: DriveState, p: DriverProfile) =>
  [s.online, s.session.rides, s.session.total, p.lifetime.rides, p.lifetime.total, p.history.length, p.history[0]?.id, p.history[0]?.seconds].join(':');

export const carsSig = (s: DriveState) =>
  [s.car?.id, !!s.ride, ...s.cars.map((c) => `${c.id}/${c.out}/${c.driving}/${Math.round(c.health / 5)}/${c.health < WORN}/${c.seats}/${c.callFee}/${c.blocked ?? ''}/${c.tiers.join()}/${c.paint}`)].join(':');

export const accountSig = (s: DriveState, p: DriverProfile) =>
  [s.online, p.rating, p.acceptance, p.streak, p.status, p.lifetime.rides, p.lifetime.total, p.legacy, p.tiers.map((t) => `${t.open}${t.needs ?? ''}`).join(), p.compliments.length, carsSig(s)].join(':');

export const WORN = 25;

export function condition(health: number): { pct: number; word: string; color: 'green' | 'orange' | 'red' } {
  if (health < 1) return { pct: 0, word: 'Wrecked', color: 'red' };
  const pct = Math.max(1, Math.round(Math.min(100, num(health))));
  if (health < WORN) return { pct, word: 'Damaged', color: 'red' };
  return { pct, word: pct >= 90 ? 'Excellent' : pct >= 70 ? 'Good' : 'Worn', color: pct >= 70 ? 'green' : 'orange' };
}

export function feeOf(c: CabbyCar): { label: string; value: number; fix: boolean } | null {
  const value = num(c.callFee);
  if (value > 0) return c.health < 1 ? { label: 'Tow', value, fix: true } : c.health < WORN ? { label: 'Repair', value, fix: true } : { label: 'Call fee', value, fix: false };
  if (c.health < WORN) return { label: 'Repair', value: 0, fix: true };
  return c.driving ? null : { label: 'Delivery', value: 0, fix: false };
}

export function refusal(c: CabbyCar, s: DriveState): string {
  if (c.id === s.car?.id) return '';
  if (c.blocked) return c.blocked;
  return s.ride ? 'Finish this trip to switch cars' : '';
}

export const TIER_INFO: Record<RideTier, { glyph: string; about: string; needs: string; more: number }> = {
  standard: { glyph: 'car', about: 'Everyday rides around town', needs: 'Choose a car', more: 0 },
  comfort: { glyph: 'sparkle', about: 'Nicer rides', needs: 'A nicer car or a good rating', more: 15 },
  xl: { glyph: 'people', about: 'Group rides', needs: 'Needs a roomier car', more: 25 },
  premier: { glyph: 'gem', about: 'Top rides', needs: 'Needs a top-end car', more: 40 },
};
export const tierInfo = (t: RideTier) => TIER_INFO[t] ?? TIER_INFO.standard;

export function carFor(t: RideTier, needs: string | undefined, s: DriveState): CabbyCar | undefined {
  if (s.car?.tiers.includes(t) || /^(reach|.* and \d)/i.test(needs ?? '')) return undefined;
  return s.cars.find((c) => c.id !== s.car?.id && !c.blocked && c.tiers.includes(t));
}

export function needsLine(needs: string | undefined, t: RideTier): string {
  const n = (needs ?? '').trim() || tierInfo(t).needs;
  const left = /^(\d+) more rides? at ([\d.]+)\+$/.exec(n);
  if (left) return `${plural(Number(left[1]), 'more trip')} at ${left[2]}+ stars`;
  const either = /^(\w[\w -]*car) (or|and) ([\d.]+) rating$/i.exec(n);
  if (either) return `Needs a ${either[1].toLowerCase()} ${either[2]} ${either[3]}+ stars`;
  if (/^(A|An|The)\b/.test(n)) return `Needs ${n[0].toLowerCase()}${n.slice(1)}`;
  return /^[a-z\d★]/.test(n) ? `Needs ${n}` : n;
}

export function verdict(stars: number): string {
  const s = Math.round(stars);
  return s >= 5 ? 'Five-star trip' : s === 4 ? 'Nice driving' : s === 3 ? 'Okay trip' : s === 2 ? 'Rough trip' : 'Tough trip';
}

export function bonusNote(r: Receipt): string {
  const b = r.badges ?? [];
  if (b.includes('Above and beyond')) return 'Extra stop and other bonuses';
  if (b.includes('Drift master') || b.includes('Stunt driver')) return 'Stunts and other bonuses';
  return r.stars >= 4 ? 'Streaks, reputation and perks' : 'Reputation and perks';
}

export type Look = { glyph: string; color: string };
export const BADGES: Record<string, Look> = {
  'Smooth driver': { glyph: 'sparkle', color: 'teal' },
  'Smooth as silk': { glyph: 'cloud', color: '#5aa9e6' },
  'Made great time': { glyph: 'timer', color: 'orange' },
  'Right on time': { glyph: 'clock', color: '#5fae1f' },
  'Quick pickup': { glyph: 'pin', color: '#0e9f6e' },
  'Great route': { glyph: 'route', color: 'blue' },
  'Above and beyond': { glyph: 'heart-fill', color: '#d6336c' },
  'Need for speed': { glyph: 'bolt-fill', color: '#e8a100' },
  'Drift master': { glyph: 'flame', color: 'red' },
  'Stunt driver': { glyph: 'gauge', color: '#ff6a3d' },
  'Nice recovery': { glyph: 'shield', color: '#64748b' },
  'First-class service': { glyph: 'gem', color: '#8b5cf6' },
  'Great for groups': { glyph: 'people', color: 'indigo' },
  'Great conversation': { glyph: 'chat', color: '#c04fd6' },
};
const LOOKS: [RegExp, Look][] = [
  [/drift|stunt|thrill/i, BADGES['Drift master']],
  [/speed|fast/i, BADGES['Need for speed']],
  [/smooth|silk|gentle|calm/i, BADGES['Smooth driver']],
  [/time|quick|early/i, BADGES['Made great time']],
  [/route|navigat/i, BADGES['Great route']],
  [/recover|safe/i, BADGES['Nice recovery']],
  [/class|vip|luxur/i, BADGES['First-class service']],
  [/group/i, BADGES['Great for groups']],
  [/convers|chat|friend/i, BADGES['Great conversation']],
  [/beyond|help|service/i, BADGES['Above and beyond']],
];
const SPARE: Look[] = [{ glyph: 'thumb', color: 'blue' }, { glyph: 'star-fill', color: 'orange' }, { glyph: 'flag', color: 'green' }, { glyph: 'target', color: 'teal' }];

export function hash(s: string): number {
  let n = 7;
  for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0;
  return n;
}

export const lookOf = (name: string): Look => (Object.hasOwn(BADGES, name) ? BADGES[name] : LOOKS.find(([re]) => re.test(name))?.[1] ?? SPARE[hash(name) % SPARE.length]);

export type Rank = 'new' | 'blue' | 'silver' | 'gold' | 'platinum' | 'brand';
export const LADDER: readonly { name: string; rank: Rank; rides: number; rating: number }[] = [
  { name: 'New driver', rank: 'new', rides: 0, rating: 0 },
  { name: 'Cabby Blue', rank: 'blue', rides: 5, rating: 0 },
  { name: 'Cabby Silver', rank: 'silver', rides: 15, rating: 4.4 },
  { name: 'Cabby Gold', rank: 'gold', rides: 30, rating: 4.6 },
  { name: 'Cabby Platinum', rank: 'platinum', rides: 60, rating: 4.8 },
];
export function rankOf(status: string, rides: number): Rank {
  return LADDER.find((l) => l.name === status)?.rank ?? (!rides || /\bnew\b/i.test(status) ? 'new' : 'brand');
}

export function nextRank(status: string, rating: number, rides: number): { name: string; text: string; share: number } | null {
  const i = LADDER.findIndex((l) => l.name === status), n = i < 0 ? undefined : LADDER[i + 1];
  if (!n) return null;
  const left = n.rides - rides, low = rating < n.rating - 1e-9;
  if (left <= 0 && !low) return null;
  const text = left > 0 ? `${plural(left, 'more trip')}${low ? ` and ${n.rating}+ stars` : ''}` : `Reach ${n.rating}+ stars`;
  return { name: n.name, text, share: Math.min(1, rides / n.rides) };
}
