import { may } from '../../audio/peaceful-audio/sounds.ts';

import type { Building, XZ } from '../../../core/data.ts';
import { centroid } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Gender } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Crime } from '../api.ts';
import { ESCALATE, LINES } from '../chatter.ts';
import { suspectGender } from '../people-cops/persona.ts';
import { pronouns } from '../people-cops/words.ts';
import { callsign, compass, ON_FOOT, shortStreet, type Scene } from '../tactics/radio.ts';
import type { Wanted } from '../wanted.ts';
import { BANK, FAREWELL } from './lines.ts';

interface Said { topic: string; s: Scene; crime?: Crime }
const noted = new Map<string, Said>();

export function note(topic: string, s: Scene, crime: Crime | undefined, text: string) {
  if (noted.size > 24) noted.delete(noted.keys().next().value!);
  noted.set(text, { topic, s, crime });
  return text;
}

const WHAT: Record<Crime, string> = {
  assault: 'scuffle in progress', carjack: 'stolen vehicle', hit_ped: 'pedestrian struck', reckless: 'reckless driver',
  hit_police: 'officer needing assistance', vandalism: 'vandalism complaint', trespass: 'trespasser',
};

const PLACES: Record<string, string> = {
  'Illini Union': 'the Union', 'Altgeld Hall': 'Altgeld Hall', 'Foellinger Auditorium': 'Foellinger', 'Lincoln Hall': 'Lincoln Hall',
  'Main Library': 'the Main Library', 'Grainger Engineering Library': 'Grainger Library', 'Siebel Center for Computer Science': 'the Siebel Center',
  'Krannert Center for the Performing Arts': 'Krannert Center', 'Gies Memorial Stadium': 'the stadium', 'State Farm Center': 'State Farm Center',
  'Huff Hall': 'Huff Hall', Armory: 'the Armory', 'Davenport Hall': 'Davenport Hall', 'Noyes Laboratory': 'Noyes Lab', 'Everitt Laboratory': 'Everitt Lab',
  'English Building': 'the English Building', 'Gregory Hall': 'Gregory Hall', 'Activities and Recreation Center': 'the ARC',
  'Campus Recreation Center East': 'CRCE', 'Illini Tower': 'Illini Tower', 'Busey Hall': 'Busey Hall', 'Allen Hall': 'Allen Hall',
  'Weston Hall': 'Weston Hall', 'Natural History Building': 'the Natural History Building', 'Mumford Hall': 'Mumford Hall',
  'Smith Memorial Hall': 'Smith Hall', 'Beckman Institute': 'the Beckman Institute', 'Illinois Terminal': 'Illinois Terminal',
  'Bromley Hall': 'Bromley Hall', 'Illini Union Bookstore': 'the bookstore', 'Henry Administration Building': 'the Henry Building',
};

const STOCK = new Map<string, string>();
for (const [k, list] of Object.entries(LINES)) for (const l of list) STOCK.set(l, k);
ESCALATE.forEach((l, i) => { if (l) STOCK.set(l, `up${i}`); });
STOCK.set('Call it off. Not worth the paperwork.', 'callOff');
for (const l of BANK.worn) STOCK.set(l, 'worn');
for (const l of BANK.letGo) STOCK.set(l, 'letGo');

const ROUTINE = new Set(['chase', 'foot', 'turn', 'search', 'dash', 'huff', 'cutoff', 'flank', 'shaky', 'crash', 'fast', 'offroad', 'wrongWay', 'winding', 'winded', 'vault', 'idle', 'copy']);
const ANSWERED = new Set(['visual', 'found', 'turn', 'fast', 'wrongWay', 'bail', 'unmasked', 'crash']);
const WAITS = new Set(['visual', 'spot', 'intercept', 'roadblock', 'chopper', 'slip', 'letGo', 'stopNow', 'lose']);
const REST = 600;

export interface Moment { tags: Set<string>; vars: Record<string, string | undefined>; gender?: Gender | null }

const split = (l: string): [string[], string] => { const i = l.indexOf('|'); return i < 0 ? [[], l] : [l.slice(0, i).split(','), l.slice(i + 1)]; };

export function fits(line: string, m: Moment) {
  const [need, text] = split(line);
  if (!need.every((t) => m.tags.has(t))) return false;
  for (const [, k] of pronouns(text, null).matchAll(/\{(\w+?)_?\}/g)) if (!m.vars[k]) return false;
  return true;
}

export function render(line: string, m: Moment) {
  const out = pronouns(split(line)[1], m.gender).replace(/\{(\w+?)(_?)\}/g, (_, k: string, cap: string) => { const v = m.vars[k] ?? ''; return cap ? v[0].toUpperCase() + v.slice(1) : v; })
    .replace(/\ba (?=[aeio]|hour|SUV)/g, 'an ').replace(/\bA (?=[aeio]|SUV)/g, 'An ');
  return out[0].toUpperCase() + out.slice(1);
}

export class Deck {
  private heard = new Map<string, number>();
  private rng: () => number;
  constructor(rng: () => number) { this.rng = rng; }

  draw(pool: readonly string[], m: Moment, now: number, strict = false): string | null {
    let best: string | null = null, top = -Infinity, stale = true;
    for (const l of pool) {
      if (!fits(l, m)) continue;
      const at = this.heard.get(l), old = at !== undefined && now - at < REST;
      const score = old ? at - now - 1e6 : this.rng() + (l.includes('|') || l.includes('{place}') ? 0.45 : 0);
      if (score > top) { top = score; best = l; stale = old; }
    }
    if (!best || (strict && stale)) return null;
    this.heard.set(best, now);
    return render(best, m);
  }
}

export function paintName(c: { r: number; g: number; b: number } | undefined) {
  if (!c || typeof c.r !== 'number') return undefined;
  const [r, g, b] = [c.r, c.g, c.b].map((v) => Math.pow(Math.max(0, v), 1 / 2.2));
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, sat = hi ? d / hi : 0;
  if (hi < 0.2) return 'black';
  if (sat < 0.16) return hi > 0.82 ? 'white' : hi > 0.6 ? 'silver' : 'grey';
  const hue = ((hi === r ? ((g - b) / d) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  if (hue < 14 || hue >= 335) return hi < 0.45 ? 'maroon' : 'red';
  if (hue < 45) return hi < 0.6 ? 'brown' : sat < 0.45 ? 'tan' : 'orange';
  if (hue < 70) return 'yellow';
  if (hue < 165) return 'green';
  if (hue < 195) return 'teal';
  if (hue < 260) return 'blue';
  return 'purple';
}

const NAMES: Record<string, string> = { suv: 'SUV', sports: 'sports car', police: 'stolen cruiser', firetruck: 'fire truck', taxi: 'sedan' };
const plain = (v: Vehicle) => NAMES[v.kind] ?? (v.name || v.kind).toLowerCase();

interface Speaker {
  ctx: Ctx; wanted: Wanted; known: XZ; knownVel: XZ; talkT: number; spotted?: boolean; seen?: boolean;
  cars: { mode: string; v: Vehicle }[]; cops: { state: string }[];
  say(who: string, text: string, force?: boolean): void;
}

export class Channel {
  private f: Speaker;
  private deck: Deck;
  private rng: () => number;
  private until = -99;
  private reply: { at: number; text: string; who: string; life: number; any?: boolean; by?: object | null } | null = null;
  private began = -99;
  private replied = -99;
  private level = 1;
  private look: string | undefined;
  private lookOf: Vehicle | null = null;
  private places: { name: string; at: XZ; r: number }[] | null = null;
  private passing = false;
  private held = 2.4;
  private gender: Gender | null = null;
  unit: object | null = null;
  by: object | null = null;

  constructor(f: Speaker) { this.f = f; this.rng = f.ctx.rng('police-channel'); this.deck = new Deck(this.rng); }

  private place(x: number, z: number) {
    this.places ??= (this.f.ctx.data?.buildings ?? []).filter((b: Building) => b.name && PLACES[b.name]).map((b) => {
      const at = centroid(b.polygon[0]);
      let r = 0; for (const [px, pz] of b.polygon[0]) r = Math.max(r, Math.hypot(px - at[0], pz - at[1]));
      return { name: PLACES[b.name!], at, r };
    });
    let best: string | undefined, gap = 60;
    for (const p of this.places) { const d = Math.hypot(p.at[0] - x, p.at[1] - z) - p.r * 0.6; if (d < gap) { gap = d; best = p.name; } }
    return best;
  }

  suspect() {
    const now = suspectGender(this.f.ctx.services);
    if (!this.gender || !this.f.wanted.level || this.f.spotted || this.f.seen) this.gender = now;
    return this.gender;
  }

  moment(said?: Said): Moment {
    const { ctx, wanted: w } = this.f, S = ctx.services, p = S.player, env = S.env;
    const v = p.mode === 'drive' ? p.vehicle : null;
    if (w.level) this.level = w.level;
    const L = said?.s.level || this.level;
    const [x, z] = w.level ? this.f.known : [p.position.x, p.position.z];
    const [vx, vz] = w.level ? this.f.knownVel : [p.velocity.x, p.velocity.z];
    const mph = said?.s.mph ?? Math.hypot(vx, vz) * 2.237;
    const over = !w.level;
    let base = said && said.topic !== 'cleared' ? said.s.look : over ? (this.look ? '' : ON_FOOT) : v ? plain(v) : ON_FOOT;
    const bike = !!v && v.size.x < 1.2 && base === plain(v);
    if (bike) base = ON_FOOT;
    let look: string | undefined;
    if (base !== ON_FOOT) {
      if (v && plain(v) === base) {
        const paint = v.kind === 'police' || v.size.x < 1.2 ? undefined : paintName((v as { color?: { r: number; g: number; b: number } }).color);
        look = this.look = paint ? `${paint} ${base}` : base; this.lookOf = v;
      } else look = this.look && (!base || this.look.endsWith(base)) ? this.look : base || undefined;
    } else if (w.level) { this.look = undefined; this.lookOf = null; }
    const heading = said ? said.s.heading : compass(vx, vz);
    const tags = new Set<string>([look ? 'car' : bike ? 'bike' : 'foot', L >= 3 ? 'high' : 'low']);
    const night = (env?.night ?? 0) > 0.5, hour = env?.time ?? 12;
    tags.add(night ? 'night' : hour < 11 ? 'morning' : 'day');
    if (env?.weather === 'rain' || env?.weather === 'storm') tags.add('rain');
    if (env?.weather === 'snow' || env?.weather === 'fog') tags.add(env.weather);
    tags.add(mph < 3 ? 'still' : 'moving');
    if (look && mph > 45) tags.add('fast');
    if (look && mph >= 3 && mph < 15) tags.add('slow');
    if (w.chased > 40) tags.add('long');
    const crew = look ? this.f.cars.filter((c) => c.mode === 'chase').length : this.f.cops.filter((c) => c.state === 'chase').length;
    tags.add(crew > 1 ? 'squad' : 'solo');
    const o = look ? this.lookOf : null;
    if (o) {
      if (o.health < 45) tags.add('hurt');
      if (o.kind === 'bus' || o.kind === 'truck' || o.kind === 'firetruck') tags.add('big');
      if (o.kind === 'police') tags.add('stolen');
      if (o.kind === 'sports') tags.add('quick');
    }
    return { tags, gender: this.suspect(), vars: {
      street: said ? said.s.street : shortStreet(S.world?.streetName?.(x, z)), dir: heading?.replace(/bound$/, ''), look: bike ? plain(v!) : look,
      mph: mph >= 25 ? String(Math.round(mph / 5) * 5) : undefined, where: said?.s.cross ?? said?.s.where ?? said?.s.street,
      what: said?.crime ? WHAT[said.crime] : undefined, place: this.place(x, z),
    } };
  }

  speak(who: string, text: string): [string, string, number] | null {
    if (!this.passing) this.unit = null;
    if (!may('police', 'line:police')) return null;
    const now = this.f.ctx.time;
    if (this.passing) return [who, text, this.held];
    const said = noted.get(text);
    let topic = said?.topic === 'footVisual' ? 'spot' : said?.topic ?? STOCK.get(text);
    if (topic === 'report' || (topic?.startsWith('up') && this.f.ctx.time - this.began > 30)) this.begin();
    const pool0 = topic && BANK[topic];
    if (!topic || !pool0) { this.began = now; this.until = now + 2.5; this.reply = null; return [who, pronouns(text, this.suspect()), 3.2]; }
    const m = this.moment(said);
    if (!said && m.tags.has('car')) {
      topic = ({ chase: 'chase', spot: 'visual', found: 'found' } as Record<string, string>)[topic] ?? topic;
    }
    if (who === 'Officer' && m.tags.has('car') && (topic === 'chase' || topic === 'visual' || topic === 'found')) {
      const c = this.f.cars.find((o) => o.mode === 'chase' || o.mode === 'search');
      if (c) { who = callsign(c.v.id); this.unit = c; }
    }
    if (topic === 'found' && !m.tags.has('car')) topic = 'foundFoot';
    if (topic === 'chase' && !m.tags.has('car')) topic = 'foot';
    const routine = ROUTINE.has(topic);
    if (routine && now < this.until) return null;
    const line = this.deck.draw(BANK[topic], m, now, routine);
    if (!line) {
      if (routine) return null;
      this.until = now + 2.5;
      return [who, pronouns(text, m.gender), 3.2];
    }
    const life = Math.min(4.2, Math.max(2.6, 1.2 + line.length * 0.05));
    if (WAITS.has(topic) && now - this.began < 1.6 && this.f.wanted.level) {
      this.reply = { at: this.began + 1.8, text: line, who, life, any: true, by: this.unit ?? this.by };
      this.until = this.began + 1.8 + life * 0.8;
      return null;
    }
    this.began = now;
    this.until = now + life * 0.8;
    this.reply = null;
    if (ANSWERED.has(topic) && who !== 'Dispatch' && who !== 'Officer' && now - this.replied > 25 && this.rng() < 0.5) {
      const r = this.deck.draw(BANK.ack, m, now, true);
      if (r) { this.reply = { at: now + life, text: r, who: 'Dispatch', life: 2.4 }; this.replied = now; }
    }
    return [who, line, life];
  }

  begin() { this.look = undefined; this.lookOf = null; this.reply = null; this.gender = null; }

  tick() {
    const r = this.reply;
    if (!r || this.f.ctx.time < r.at) return;
    this.reply = null;
    if ((this.f.wanted.searching && !r.any) || this.f.ctx.time - r.at > 2) return;
    const keep = this.f.talkT;
    this.began = this.f.ctx.time; this.held = r.life;
    this.passing = true; this.unit = r.by ?? null; this.f.say(r.who, r.text, true); this.passing = false; this.unit = null;
    this.f.talkT = Math.max(keep, 4);
  }

  farewell(level: number) {
    const pool = FAREWELL[level];
    return pool?.length ? this.deck.draw(pool, this.moment(), this.f.ctx.time) : null;
  }
}

const channels = new WeakMap<object, Channel>();
export function channel(f: object) {
  let c = channels.get(f);
  if (!c) channels.set(f, (c = new Channel(f as Speaker)));
  return c;
}
export const channelOf = (f: object) => channels.get(f);
