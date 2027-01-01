import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import type { PropKind } from '../../../packs/story/props.ts';
import type { CrewId } from '../contract.ts';
import { tierOf, type Known, type Tier } from './shape.ts';

export type Built = 'tent' | 'counter' | 'flag' | 'sign' | 'easel' | 'stage' | 'speaker' | 'lamp' | 'rope' | 'rug' | 'beanbag' | 'lights' | 'floor' | 'cooler' | 'balloons' | 'plinth';
export interface Thing {
  what: PropKind | Built | `prop_${string}`;
  x: number; z: number;
  up?: number; turn?: number; size?: number;
  text?: string; sub?: string;
  or?: PropKind | Built;
  w?: number;
}
export interface Guest { x: number; z: number; pose: Anim; plain?: Anim;   inward?: boolean; say?: string }
export interface Group { id: string; r: number; things: Thing[]; guests: Guest[];   of: CrewId }

export const COLORS: Record<CrewId, { a: string; b: string; ink: string; n: [number, number, number] }> = {
  arlo: { a: '#2f8f63', b: '#f3e7c4', ink: '#ffffff', n: [0x2f8f63, 0xf3e7c4, 0xe7b53c] },
  bea: { a: '#6d3fc0', b: '#f2c14e', ink: '#ffe9a8', n: [0x6d3fc0, 0xf2c14e, 0xb3203a] },
  sal: { a: '#b85c14', b: '#ffe08a', ink: '#fff6e5', n: [0xe08a2e, 0x2f9c95, 0xf3e7c4] },
};

const T = (what: Thing['what'], x: number, z: number, o: Partial<Thing> = {}): Thing => ({ what, x, z, ...o });
const G = (x: number, z: number, pose: Anim, o: Partial<Guest> = {}): Guest => ({ x, z, pose, ...o });

const SIGN: Record<CrewId, [string, [string, string, string]]> = {
  arlo: ['GREAT RETURNS SALE', ['LIMITED STOCK', 'EVERYTHING MUST GO HOME', 'FULLY STOCKED · OPEN NOW']],
  bea: ['OPENING NIGHT', ['WORK IN PROGRESS', 'ONE SHOW ONLY', 'SOLD OUT']],
  sal: ['FOUNDER’S LOUNGE', ['SOFT OPENING', 'TAKE A LOAD OFF', 'MEMBERS & FRIENDS']],
};
const FLAG: Record<CrewId, string> = { arlo: 'SALE', bea: 'PREMIERE', sal: 'LOUNGE' };

function theme(host: CrewId, tier: Tier): Group[] {
  const g = (id: string, r: number, things: Thing[], guests: Guest[] = []): Group => ({ id, r, things, guests, of: host });
  const flags = (x: number, z: number) => (tier ? [T('flag', -x, z, { text: FLAG[host] }), T('flag', x, z, { text: FLAG[host], turn: Math.PI })] : [T('flag', -x, z, { text: FLAG[host] })]);
  const stall = (id: string, text: string, goods: Thing[], guests: Guest[]) => g(id, 2.3, [T('tent', 0, 0), T('counter', 0, 0.7, { text }), ...goods], guests);
  switch (host) {
    case 'arlo': return [
      stall('stall', 'RETURNS $2', [T('guitar', -0.5, 0.7, { up: 0.8, size: 0.7 }), T('bag', 0.1, 0.7, { up: 0.8 }), T('acorn', 0.6, 0.7, { up: 0.55, size: 0.9 }), T('boxes', -2, 0.4, { turn: 0.3 })],
        [G(0, -0.3, 'talk', { say: 'Two dollars or best offer!' })]),
      g('stock', 1.8, [T('boxes', -0.6, -0.3), T('suitcase', 0.7, -0.2, { turn: -0.4 }), T('parcel', 0.1, 0.8, { size: 0.8, turn: 0.5 }), T('easel', 1.4, 0.9, { text: '50% OFF', sub: 'found items' }), ...flags(1.6, -1)],
        tier ? [G(-1.2, 1.1, 'talk', { inward: true, say: 'Is that my suitcase?' })] : []),
      ...(tier >= 1 ? [stall('stall2', 'ODD SOCKS', [T('box', -0.5, 0.7, { up: 0.8, size: 0.8 }), T('tuba', 0.4, 0.7, { up: 0.8, size: 0.55 }), T('prop_little_free_library', 2.1, 0.2, { or: 'boxes' })], [G(-0.5, 2, 'idle', { inward: true })])] : []),
      ...(tier >= 2 ? [stall('stall3', 'RARE FINDS', [T('acorn', -0.5, 0.7, { up: 0.5, size: 1.1 }), T('acorn', 0, 0.7, { up: 0.4, size: 1.3 }), T('acorn', 0.5, 0.7, { up: 0.5, size: 1.1 }), T('balloons', 1.6, 1.4, { w: 1.6, size: 1.4 }), T('balloons', -1.6, 1.4, { w: 1.6, size: 1.4 })],
        [G(0.2, -0.3, 'wave'), G(0.6, 2.1, 'laugh', { plain: 'cheer', inward: true, say: 'I’ll take three!' })])] : []),
    ];
    case 'bea': return [
      g('stage', 2.8, [T('stage', 0, -0.3, { w: tier ? 4.4 : 3.4 }), T('guitar', -1, 0.2, { up: 0.4, size: 1.3 }), T('tuba', 1, 0.1, { up: 0.4 }), ...(tier ? [T('speaker', -2.7, 0.4), T('speaker', 2.7, 0.4)] : [])],
        [G(0.2, 1.7, 'talk', { say: 'And now, our stars!' })]),
      g('premiere', 1.8, [T('easel', -0.9, 0, { text: 'TONIGHT', sub: 'Found at Last' }), T('rope', 0.6, 0.6), ...flags(1.5, -1)],
        [G(0.7, -0.5, 'film', { plain: 'phone', say: 'Over here! Smile!' })]),
      ...(tier >= 1 ? [g('boxoffice', 2.2, [T('tent', 0, 0), T('counter', 0, 0.7, { text: 'BOX OFFICE' }), T('lamp', 2, 0.8)], [G(0, -0.3, 'wave'), G(-0.6, 2.1, 'clap', { plain: 'cheer', inward: true })])] : []),
      ...(tier >= 2 ? [g('band', 2.2, [T('stage', 0, 0, { w: 3 }), T('tuba', -0.8, 0.3, { up: 0.4, size: 1.2 }), T('guitar', 0.8, 0.4, { up: 0.4, size: 1.4 }), T('lamp', -2, 1), T('lamp', 2, 1), T('balloons', 1.9, -1, { w: 2.6, size: 1.5 })],
        [G(0, 1.9, 'cheer_jump', { plain: 'cheer', inward: true, say: 'Encore!' })])] : []),
    ];
    case 'sal': return [
      g('den', 2.5, [T('rug', 0, 0, { w: 3.8 }), T('beanbag', -1.1, -0.8), T('beanbag', 1.1, -0.8), T('muffins', 0, -1.1, { size: 0.9 }), ...(tier ? [T('lights', 0, -1.6, { w: 4.4 })] : [T('cooler', 1.6, 0.6)])],
        [G(-0.6, 0.6, 'sit_ground'), ...(tier ? [G(0.8, 0.7, 'sit_ground', { say: 'Pull up some grass.' })] : [])]),
      g('shade', 2, [T('prop_table_cafe_umbrella', 0, -0.2, { or: 'tent' }), T('cooler', 1.5, 0.8, { turn: 0.4 }), ...flags(1.7, -1.2)], [G(-1.3, 1, 'drink', { say: 'Ahh. This is the life.' })]),
      ...(tier >= 1 ? [g('nook', 2.2, [T('rug', 0, 0, { w: 3 }), T('prop_chair_adirondack', -0.9, -0.6, { or: 'beanbag', turn: 0.4 }), T('prop_chair_adirondack', 0.9, -0.6, { or: 'beanbag', turn: -0.4 }), T('prop_front_patio_heater', 0, -1.4, { or: 'cooler' }), T('beanbag', 0, 0.6)],
        [G(-1.2, 1.1, 'sit_ground')])] : []),
      ...(tier >= 2 ? [g('cabana', 2.3, [T('tent', 0, 0), T('counter', 0, 0.7, { text: 'SNACK BAR' }), T('cake', 2.1, 0.6), T('balloons', -1.6, 1.4, { w: 1.6, size: 1.4 })], [G(0, -0.3, 'wave', { say: 'Free refills!' }), G(0.5, 2.1, 'drink', { inward: true })])] : []),
    ];
    default: { const never: never = host; return never; }
  }
}

export function brought(who: CrewId, choice: 'bold' | 'safe'): Group {
  const g = (things: Thing[], guests: Guest[]): Group => ({ id: `${who}-${choice}`, r: 2, things, guests, of: who });
  const bold = choice === 'bold';
  switch (who) {
    case 'arlo': return bold
      ? g([T('boxes', -0.7, -0.4, { size: 1.3 }), T('boxes', 0.7, -0.4, { size: 1.3 }), T('boxes', 0, -0.4, { up: 1.1, size: 1.2 }), T('plinth', 0, 0.9), T('parcel', 0, 0.9, { up: 0.83, size: 0.7 }), T('easel', 1.5, 0.8, { text: 'AUCTION', sub: 'going once!' }), T('balloons', -1.7, -0.8, { w: 2.2, size: 1.5 })],
        [G(-1.3, 1, 'cheer_pump', { plain: 'cheer', say: 'Do I hear five?!' })])
      : g([T('counter', 0, -0.3, { text: 'RETURNS DESK' }), T('box', -0.5, -0.3, { up: 0.8, size: 0.7 }), T('box', 0.5, -0.3, { up: 0.8, size: 0.7 }), T('rope', 0, 1.1), T('easel', 1.6, 0, { text: 'QUEUE HERE', sub: 'take a number' })],
        [G(0, -1.1, 'hands_on_hips', { plain: 'idle', say: 'Now serving number four.' })]);
    case 'bea': return bold
      ? g([T('speaker', -1.4, -0.8), T('speaker', 1.4, -0.8), T('easel', 0, -1.2, { text: 'FLASH MOB', sub: 'join in!' })],
        [G(-0.7, 0.4, 'dance', { plain: 'cheer', say: 'Five, six, seven, eight!' }), G(0.8, 0.6, 'dance', { plain: 'cheer' })])
      : g([T('prop_bench_campus_wood', 0, -0.2, { or: 'beanbag' }), T('easel', 1.6, 0.2, { text: 'FRONT ROW', sub: 'reserved' }), T('rope', -1.5, 0.4, { turn: 1.57, w: 1.4 })],
        [G(0.3, 1.1, 'clap', { plain: 'idle', say: 'Lovely programme.' })]);
    case 'sal': return bold
      ? g([T('floor', 0, 0, { w: 2.8 }), T('speaker', 0, -1.8), T('easel', 1.9, 0.4, { text: 'DANCE!', sub: 'Sal approved' })],
        [G(-0.6, 0.2, 'dance', { plain: 'cheer', say: 'Sal throws parties now!' }), G(0.6, -0.3, 'dance', { plain: 'cheer' })])
      : g([T('rug', 0, 0, { w: 3 }), T('beanbag', -0.8, -0.7), T('beanbag', 0.8, -0.7), T('easel', 1.8, 0.3, { text: 'NAP ZONE', sub: 'shhh' })],
        [G(0, 0.5, 'sit_ground', { say: 'Shhh… welcome.' })]);
    default: { const never: never = who; return never; }
  }
}

export function groupsFor(f: Known): Group[] {
  const tier = tierOf(f.score), own = theme(f.host, tier);
  const extra = f.ledger.done.flatMap((o) => (o.choice === 'bold' || o.choice === 'safe' ? [brought(o.who, o.choice)] : []));
  const all = [...own.slice(0, 2), ...extra, ...own.slice(2)];
  let room = 3 + tier * 2;
  return all.map((g) => { const guests = g.guests.slice(0, Math.max(0, Math.min(room, g.id.includes('-') ? 1 : 2))); room -= guests.length; return { ...g, guests }; });
}

export function signFor(f: Known) {
  const [text, subs] = SIGN[f.host];
  return { text, sub: subs[tierOf(f.score)] };
}

export function kept(a: number, r: number, pad = 0) {
  if (a > 1.5 - pad && Math.abs(r) < 6 + pad) return true;
  return a > -2.2 - pad && a <= 1.5 && Math.abs(r) < 6.4 + pad;
}

const SLOTS: [number, number][] = [[-1.5, 9], [-1.5, -9], [4.5, -9.2], [4.5, 9.2], [11, 10], [11, -10], [17, -9.5], [17, 9.5], [-7, 5], [-7, -5], [2, 15], [2, -15], [9, 15], [9, -15], [23, 9.5], [23, -9.5], [16, 15], [16, -15]];

export interface Ground { at(a: number, r: number): XZ; free(p: XZ, r: number): boolean }

export function place(groups: Group[], w: Ground): { g: Group; at: XZ; face: XZ }[] {
  const out: { g: Group; at: XZ; face: XZ; r: number }[] = [];
  const nudges: [number, number][] = [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [3, 1], [-2.5, 1.5], [0, 3], [4, 2.5]];
  for (const g of groups) {
    search: for (const [a0, r0] of SLOTS) for (const [da, dr] of nudges) {
      const a = a0 + da, r = r0 + Math.sign(r0) * dr;
      if (kept(a, r, g.r)) continue;
      const at = w.at(a, r);
      if (out.some((o) => dist(o.at, at) < o.r + g.r + 0.6) || !w.free(at, g.r)) continue;
      out.push({ g, at, r: g.r, face: w.at(Math.max(a + 8, 12), r * 0.4) });
      break search;
    }
  }
  return out;
}
