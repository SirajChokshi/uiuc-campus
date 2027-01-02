import { fillLeads, fillShuts } from '../sc-fill/signed.ts';
import { wellsOf } from '../climb/sidegrade-well.ts';
import type { Business, XZ } from '../../../core/data.ts';
import { leafSpans } from '../v2/doors-leaves.ts';
import { noExitSign } from '../v2/tpl-e-exits.ts';
import type { InteriorFloor, InteriorLayout, InteriorRoom } from '../api.ts';
import { isLiftFront } from '../fix/cores-liftfront.ts';
import { signable, signableSrc } from '../fix/doorsigns-labels.ts';
import { fillPlate } from '../sc-fill/names.ts';
import { clamp, inPoly, polyArea, rCenter, segDist } from '../geom.ts';
import { signed, upWay } from '../climb/uptenants-names.ts';
import { KINDS, isCirculation, normKind, type Kind } from '../kinds.ts';
import { HALF, floorLabel, groundFloor, isBackstage, type Cut, type Door, type Exit, type PLink, type PRoom, type Plan, type Wall } from '../plan.ts';
import { Network, type Field } from './wayfinding-routes.ts';
import { wingsOf, type Wings } from './wayfinding-wings.ts';
import { floorMark } from '../fix/doorsigns-floors.ts';
import { suiteWay } from '../climb/suites.ts';

export type Icon = 'exit' | 'stairs' | 'elevator' | 'restroom' | 'place' | 'wing' | 'rooms';
export type Turn = 'left' | 'ahead' | 'right';
export interface Row { icon: Icon; text: string; turn: Turn; color?: number; also: Icon[]; to: number[] }

export interface Mount { at: XZ; n: XZ; y: number; w: number; h: number; room: number;   ceil?: number }
export interface Direction extends Mount { front: Row[]; back: Row[]; accent: number; hub: XZ;   idle?: string }
export type MarkKind = 'exit' | 'stairs' | 'elevator' | 'restroom' | 'room';
export interface Mark extends Mount { kind: MarkKind; title: string; sub: string; accent: number;   frame?: { at: XZ; w: number; h: number; door: Door;   posts: number[];   wash?: [number, number] };   blade?: boolean; floor?: string;   plain?: boolean }
export interface Listing { text: string; where: string; color?: number; wing?: boolean }
export interface Directory extends Mount { title: string; floor: string; rows: Listing[] }

export interface Target {
  icon: Icon; text: string;   names?: string[]; cells: number[]; field: Field; color?: number; rank: number;
    must?: boolean; room?: number; wing?: number;
}
export interface Junction { at: XZ; c: number; arms: XZ[];   from: XZ; weight: number; inline?: boolean }
export interface Wayfinding {
  plan: Plan; layout: InteriorLayout; net: Network; wings: Wings; targets: Target[];
  junctions: Junction[]; directions: Direction[]; marks: Mark[]; directory: Directory | null;
  links: { link: PLink; name: string }[];
  dressed: (r: PRoom) => boolean;
}
export interface WayOpts {
  tenant?: (id: string) => Business | undefined;
  taken?: { at: XZ; r: number; y0: number; y1: number }[];
  hanging?: XZ[];
  skip?: (d: Door) => boolean;
  few?: boolean;
}

export const EXIT_RED = 0xc8102e, STAIR = 0x0f7b4f, LIFT = 0x1d4f8f, WET = 0x2b5a78, INK = 0x1b2430;
export const HEADROOM = 2.15;
export const ROW = 0.34, BAND = 0.05;
const SNUG = 0.29;

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const add = (a: XZ, d: XZ, k: number): XZ => [a[0] + d[0] * k, a[1] + d[1] * k];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const unit = (a: XZ): XZ => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const isCore = (r: PRoom | undefined) => r?.kind === 'stairs' || r?.kind === 'elevator';
const PRIVATE_KINDS = /^(house|residential|home|kiosk|greek_house|barn|greenhouse|shed)$/;
const VENUES = /^(bar|restaurant|cafe|fast_food|salon|convenience|pharmacy|laundry|auto_shop|retail|grocery|bank|utility|tower|commercial|worship)$/;

const hall = (r: PRoom) => isCirculation(r.kind) && !r.src.unit;
const authored = (r: PRoom | undefined) => !!r?.src.space?.signs?.length || !!r?.src.space?.features?.some((f) => f.feature === 'monumental_sign' && f.text);
export const owns = (a: PRoom, b?: PRoom) => !!b && !authored(a) && (isCore(a) || isCore(b) || hall(a) !== hall(b));

export function needsWayfinding(plan: Plan, L: InteriorLayout) {
  const kind = (L.kind ?? '').toLowerCase();
  if (PRIVATE_KINDS.test(kind)) return false;
  let area = 0, halls = 0, doors = 0, homes = 0;
  for (const r of plan.rooms) {
    if (r.kind === 'reserved') continue;
    area += r.area;
    if (hall(r)) halls += r.area;
    else if (!r.src.unit && ['living', 'bedroom', 'bathroom', 'dining_room', 'kitchen'].includes(r.kind)) homes += r.area;
    if (!hall(r) && r.doors.some((d) => d.b >= 0 && hall(plan.rooms[across(d, r.i)]))) doors++;
  }
  if (!kind && homes > area * 0.5 && L.floors.length <= 3 && !plan.rooms.some((r) => r.kind === 'corridor')) return false;
  if (VENUES.test(kind)) return area > 1500 && halls > 150 && doors >= 8;
  return area >= 400 && halls >= 35 && doors >= 4;
}

const JUNK = /\b(parking|yard|outdoor|seating|serving area|retail area|future|vacant|overnight|unknown|unnamed|unassigned|tbd|misc|filler|inferred|generic|placeholder|storage|janitor|custodial|closet|mechanical|electrical|chase|shaft|void|open to below|corridor|vestibule|hallway|circulation)\b|\?/i;
const tidy = (s: string) => {
  let t = s.replace(/\s*[([][^)\]]*[)\]]/g, '').replace(/^(\d+(st|nd|rd|th)|first|second|third|fourth|ground) floor\s+/i, '').replace(/\s+[–—-]\s+.*$/, '').replace(/\s*\/\s*$/, '').replace(/\s+/g, ' ').trim();
  if (t.length > 22) t = t.split(/[,;:]\s/)[0];
  if (t.length > 26) t = t.replace(/\bDepartment of\b/i, 'Dept. of').replace(/\bLaboratory\b/i, 'Lab').replace(/\bLaboratories\b/i, 'Labs').replace(/\bConference Room\b/i, 'Conference').replace(/^The /, '');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
};
const PLAIN = new Set(Object.values(KINDS).map((k) => k.label.toLowerCase()));
const GENERIC = /^((faculty|grad(uate)?|staff|admin(istrative)?|research|teaching|general|shared|private|small|large|group|study|open|conference|meeting|seminar|break|copy|work|computer) )?(office|offices|classroom|lab|laboratory|room|lounge|conference room|meeting room|suite|workspace|area|space|unit|apartment|apartment unit|apt|bedroom|wc|toilet|kitchen|kitchenette|reception)$/i;

function parts(r: { src: InteriorRoom }): { num: string; name: string } {
  r = signable(r);
  let num = typeof r.src.number === 'string' ? r.src.number.trim() : typeof r.src.number === 'number' ? String(r.src.number) : '';
  let name = tidy(typeof r.src.name === 'string' ? r.src.name : '');
  if (!num) {
    const m = /^(?:(.*?)[ ,]+)?#?([A-Z]?\d{2,4}[A-Z]?)$/.exec(name) ?? null, lead = /^([A-Z]?\d{2,4}[A-Z]?)[ :–-]+(.+)$/.exec(name);
    if (m) { name = m[1] ?? ''; num = m[2]; } else if (lead) { num = lead[1]; name = lead[2]; }
  } else if (name.includes(num)) {
    const rest = name.replace(num, '').replace(/\s+/g, ' ').trim();
    name = rest.replace(/^(room|rm\.?)\s*$/i, '');
  }
  if (/^(room|rm\.?|suite)$/i.test(name)) name = '';
  return { num, name };
}

const WORTH: Partial<Record<Kind, number>> = { lecture: 9, theater: 10, cafe: 12, dining: 11, restaurant: 10, library: 10, gym: 10, fitness: 8, lounge: 6, gallery: 9, ballroom: 9, game_room: 8, shop: 8,
  counter: 6, computer_lab: 6, mailroom: 5, laundry: 6, open_office: 5, bank: 7, clinic: 6, bar: 7, music: 4, studio: 4, locker: 4, classroom: 3, meeting: 3, lab: 3, workshop: 3, office: 2 };
function destination(src: InteriorRoom, kind: Kind, area: number, count: (n: string) => number, L: InteriorLayout, opts: WayOpts) {
  const firm = suiteWay(src, area);
  if (firm) return firm;
  const up = upWay(src, area);
  src = signableSrc(src);
  const worth = WORTH[kind];
  if (!worth || src.unit || src.home || area < 14) return null;
  if (up) return up;
  let name = tidy(typeof src.name === 'string' ? src.name : '');
  const biz = src.tenant ? opts.tenant?.(src.tenant)?.name : undefined;
  if (biz && !name) name = tidy(biz);
  const bare = name.replace(/\b[A-Z]?\d{2,4}[A-Z]?\b/g, '').replace(/\s+/g, ' ').trim();
  let score = worth + Math.min(8, area / 40);
  if (!name) {
    if (worth < 6 || kind === 'lounge' || kind === 'counter' || count(`#${kind}`) > 1) return null;
    name = KINDS[kind].label; score -= 3;
  } else {
    if (JUNK.test(name) || name.length < 3) return null;
    if (/^(suite|unit|room|office)\s*#?\w*\d/i.test(name)) return null;
    if (!bare || PLAIN.has(bare.toLowerCase()) || GENERIC.test(bare) || count(bare.toLowerCase()) > 2) {
      if (worth < 6 && !(kind === 'classroom' && area > 150 && /\d/.test(name))) return null;
      if (count(bare.toLowerCase()) > 1 && bare === name) return null;
      if (!bare) name = `${KINDS[kind].label} ${name}`;
      score -= 3;
    }
  }
  const first = (L.name ?? '').split(' ')[0].replace(/[^\w]/g, ''), m = new RegExp(`^${first}\\s+(\\d{2,4}[A-Z]?)\\s*(.*)$`, 'i').exec(name);
  if (first.length > 2 && m) name = `${m[2] || KINDS[kind].label} ${m[1]}`;
  const num = parts({ src }).num;
  if (num && /^(lecture|classroom|computer_lab|theater)$/.test(kind)) name = `${num} ${name.replace(num, '').replace(/Lecture Hall/i, 'Lecture').replace(/Computer Lab/i, 'Lab').trim() || KINDS[kind].label}`;
  if (name.length > 20) name = name.replace(/\s+(offices?|counter|study area|room|facility)$/i, '');
  if (name.length > 26) name = name.replace(/\s+(for|of|at|in)\s+[A-Z].*$/i, (m) => (name.length - m.length >= 10 ? '' : m));
  if (first.length > 2 && name.length > 20 && new RegExp(`^${first}\\s+(school\\s+)?`, 'i').test(name)) name = name.replace(new RegExp(`^${first}\\s+(school\\s+)?`, 'i'), '');
  name = brief(name);
  if (name.length > 26) {
    if (!num) return null;
    name = `${KINDS[kind].label} ${num}`; score -= 1;
  }
  return { name: name.replace(/(^|[\s-])([a-z])(\w*)/g, (all, a, b, c) => (a && /^(of|and|the|for|in|on|at|to|a)$/.test(b + c) ? all : a + b.toUpperCase() + c)), score };
}
function brief(s: string) {
  if (s.length <= 18) return s;
  return s.replace(/Computer-Based Testing( Facility)?/i, 'Testing Center').replace(/\bAdministration\b/i, 'Admin').replace(/\bAdministrative\b/i, 'Admin').replace(/\bEngineering\b/i, 'Eng.')
    .replace(/\bCollaboration Space\b/i, 'Collab Space').replace(/\bAcademic\s+(?=advising)/i, '').replace(/\bInternational\b/i, "Int'l").replace(/\bInformation\b/i, 'Info').replace(/\bUndergraduate\b/i, 'Undergrad')
    .replace(/\s+(Department|Services)$/i, '').trim();
}
function counter(rooms: { src: InteriorRoom; kind: Kind }[]) {
  const n = new Map<string, number>(), bump = (k: string) => n.set(k, (n.get(k) ?? 0) + 1);
  for (const { src, kind } of rooms) {
    bump(`#${kind}`);
    if (typeof src.name === 'string' && src.name) bump(tidy(src.name).replace(/\b[A-Z]?\d{2,4}[A-Z]?\b/g, '').replace(/\s+/g, ' ').trim().toLowerCase());
  }
  return (k: string) => n.get(k) ?? 0;
}

const floorShort = (f: InteriorFloor | undefined) => {
  if (!f) return '';
  const n = floorLabel(f);
  if (/basement/i.test(n)) return 'B';
  if (/^ground|^lower level/i.test(n)) return n[0].toUpperCase();
  if (/mezzanine/i.test(n)) return 'M';
  if (/penthouse/i.test(n)) return 'PH';
  return /\b\d+\b/.exec(n)?.[0] ?? (f.level < 0 ? 'B' : String(f.level + 1));
};
const ORD = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'];
const shortFloor = (f: InteriorFloor) => { const n = floorLabel(f), i = ORD.indexOf(n.split(' ')[0]); return i >= 0 && /Floor$/.test(n) ? `Floor ${i + 1}` : n; };
const heading = (plan: Plan, L: InteriorLayout, l: PLink) => {
  const fu = fillLeads(plan, l, 'up'), fd = fillLeads(plan, l, 'down');
  const up = shortFloor(fu ? { ...plan.floor, name: fu } : L.floors[plan.index + 1] ?? plan.floor), down = shortFloor(fd ? { ...plan.floor, name: fd } : L.floors[plan.index - 1] ?? plan.floor);
  return l.up && l.down ? 'Up & Down' : l.up ? `Up to ${up}` : `Down to ${down}`;
};

 
function armsAt(net: Network, c0: number, R: number, stamp: Int32Array, mark: number, depth: Int16Array) {
  const g = net.g, lim = Math.round(R / g.cell), q = [c0], edge: number[] = [];
  stamp[c0] = mark; depth[c0] = 0;
  const W = g.w, nb = [1, -1, W, -W];
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    if (depth[c] >= lim) { edge.push(c); continue; }
    for (let s = 0; s < 4; s++) { const m = c + nb[s]; if (net.hall[m] && stamp[m] !== mark) { stamp[m] = mark; depth[m] = depth[c] + 1; q.push(m); } }
  }
  const left = new Set(edge), o = net.pt(c0), arms: { d: XZ; wide: number }[] = [];
  const ring = [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1, 2, -2, 2 * W, -2 * W];
  for (const e of edge) {
    if (!left.delete(e)) continue;
    const grp = [e]; let sx = 0, sz = 0;
    for (let h = 0; h < grp.length; h++) {
      const p = net.pt(grp[h]); sx += p[0] - o[0]; sz += p[1] - o[1];
      for (const s of ring) if (left.delete(grp[h] + s)) grp.push(grp[h] + s);
    }
    if (grp.length < 2 && g.cell < 0.6) continue;
    arms.push({ d: unit([sx, sz]), wide: grp.length * g.cell * 0.7 });
  }
  return arms;
}

function exitName(e: Exit) {
  const raw = typeof e.out.name === 'string' ? tidy(e.out.name) : '';
  let s = raw.replace(/\b(entrance|entry|entrances?|doors?|exit|entryway|vestibule|portal|avenue|ave\.?|street|st\.?|drive|dr\.?|road|boulevard)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (/^(main|primary|front|principal)$/i.test(s) || (!s && e.out.main)) return 'Main Exit';
  if (!s || s.length > 14 || /\d|\b(via|side|rear|back|service|loading|accessible|emergency|building)\b/i.test(s)) s = e.out.main ? 'Main' : '';
  return s ? `${s} Exit` : 'Exit';
}

class Finder {
  private net: Network; private stamp: Int32Array; private depth: Int16Array; private mark = 0;
  constructor(net: Network) { this.net = net; this.stamp = new Int32Array(net.g.n); this.depth = new Int16Array(net.g.n); }
  private known = new Map<number, XZ[]>();
  private hubs?: { at: XZ; c: number; arms: XZ[] }[];
  arms(c: number): XZ[] {
    let sep = this.known.get(c);
    if (!sep) this.known.set(c, (sep = this.look(c)));
    return sep;
  }
  private look(c: number): XZ[] {
    const R = Math.min(this.net.clear[c], 5) * 1.5 + 6.5, arms = armsAt(this.net, c, R, this.stamp, ++this.mark, this.depth), sep: XZ[] = [];
    for (const a of arms.sort((p, q) => q.wide - p.wide)) if (a.wide < 20 && !sep.some((d) => dot(d, a.d) > 0.8)) sep.push(a.d);
    return sep;
  }
  *all(): Generator<void, { at: XZ; c: number; arms: XZ[] }[]> {
    if (this.hubs) return this.hubs;
    const net = this.net, g = net.g, every = Math.max(1, Math.round(1.2 / g.cell)), found: { at: XZ; c: number; arms: XZ[] }[] = [];
    for (let j = 1; j < g.h - 1; j += every) for (let i = 1; i < g.w - 1; i += every) {
      let c = -1, best = 0;
      for (let b = j; b < Math.min(g.h - 1, j + every); b++) for (let a = i; a < Math.min(g.w - 1, i + every); a++) if (net.clear[b * g.w + a] > best) { best = net.clear[b * g.w + a]; c = b * g.w + a; }
      if (c < 0 || best < 0.6 || best > 6) continue;
      const at = net.pt(c);
      if (found.some((h) => dist(h.at, at) < 3.5)) continue;
      const arms = this.arms(c);
      yield;
      if (arms.length >= 3) found.push({ at, c, arms });
    }
    return (this.hubs = found);
  }
}

function turnOf(net: Network, f: Field, D: number, fwd: XZ, look: number): Turn | null {
  const { cells } = net.walk(f, D, look + 4);
  if (cells.length < 2) return null;
  const o = net.pt(D), right: XZ = [-fwd[1], fwd[0]];
  let v: XZ = [0, 0];
  for (const c of cells) {
    v = [net.g.cx(c) - o[0], net.g.cz(c) - o[1]];
    if (Math.hypot(v[0], v[1]) >= look || Math.abs(dot(v, right)) > Math.min(look * 0.7, 4)) break;
  }
  const a = dot(v, fwd), s = dot(v, right);
  if (a < 0 && (Math.abs(s) < -a * 1.2 || a < -Math.max(3, look * 0.6))) return null;
  if (Math.abs(s) <= Math.max(a, 0) * 0.85 || Math.abs(s) <= 0.8) return 'ahead';
  const on = net.walk(f, D, 16).cells;
  return drifts(net, o, net.pt(on[on.length - 1]), fwd, a, s) ? 'ahead' : s > 0 ? 'right' : 'left';
}
function drifts(net: Network, o: XZ, e: XZ, fwd: XZ, a: number, s: number) {
  const v: XZ = [e[0] - o[0], e[1] - o[1]];
  return a > -0.5 && Math.abs(s) < 8 && dot(v, fwd) > a + 7 && Math.abs(dot(v, [-fwd[1], fwd[0]])) < Math.abs(s) + 2.5 && (net.sees(o, e) || (net.view(o, fwd, 8) >= 8 && net.view(o, unit(v), dist(o, e)) >= dist(o, e) - 0.5));
}
const cardinal = (d: XZ): XZ => (Math.abs(d[0]) > 0.72 ? [Math.sign(d[0]), 0] : Math.abs(d[1]) > 0.72 ? [0, Math.sign(d[1])] : unit(d));
const between = (a: XZ, b: XZ): XZ => unit([b[0] - a[0], b[1] - a[1]]);
const flip = (d: XZ): XZ => [-d[0], -d[1]];
const val = (n: string) => parseInt(n.replace(/\D/g, ''), 10);
const byNum = (a: string, b: string) => val(a) - val(b) || a.localeCompare(b);

interface Site { at: XZ; n: XZ; room: number; wall: Wall; t: number }
export function faceOf(plan: Plan, w: Wall, room: number) {
  const sg = w.left === room ? 1 : -1, other = plan.rooms[sg > 0 ? w.right : w.left];
  const off = !other ? 0 : other.kind === 'reserved' ? 0.06 : HALF, n: XZ = [-w.dz * sg, w.dx * sg];
  return { n, at: (t: number, more = 0): XZ => [w.a[0] + w.dx * t + n[0] * (off + more), w.a[1] + w.dz * t + n[1] * (off + more)] };
}

const isPane = (w: Wall, c: Cut) => c.kind === 'window' && w.left >= 0 && w.right >= 0;
const cutOfDoor = (d: Door): Cut | undefined => { const w = d.wall, t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz; return w.cuts.find((c) => c.kind !== 'window' && Math.abs((c.t0 + c.t1) / 2 - t) < 0.05); };
export function leavesOf(plan: Plan, d: Door): { a: XZ; b: XZ; top: number }[] {
  const hung = leafSpans(plan, d);
  if (hung) return hung;
  const w = d.wall, c = d.kind === 'door' && d.b >= 0 ? cutOfDoor(d) : undefined;
  if (!c || w.left < 0 || w.right < 0) return [];
  const R = plan.rooms[d.a], sg = R.i === w.left ? 1 : -1, cw = c.t1 - c.t0, n = cw > 1.9 ? 2 : 1, lw = Math.min((cw - 0.12) / n, 1.1);
  const at = (t: number, o: number): XZ => [w.a[0] + w.dx * t - w.dz * o * sg, w.a[1] + w.dz * t + w.dx * o * sg];
  const hinges = n === 2 ? [c.t0 + 0.04, c.t1 - 0.04] : [c.t0 + 0.04];
  return hinges.map((x) => ({ a: at(x, HALF), b: at(x, HALF + lw), top: c.y1 })).filter((l) => inPoly(R.poly, ...l.b));
}
const touch = (a: XZ, b: XZ, c: XZ, d: XZ, r: number) => {
  const n = Math.max(1, Math.ceil(dist(a, b) / 0.2));
  for (let i = 0; i <= n; i++) if (segDist(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, c, d).d < r) return true;
  return false;
};

interface Reach { i: number; m: number; cells: number[] }
interface Memo { reach: Plan['reach']; net: Network; finder: Finder; goals?: string; walks: Map<number, Reach[]> }
const memos = new WeakMap<Plan, Memo>();
export const preparedBytes = (plan: Plan) => memos.get(plan)?.net.keptBytes ?? 0;

export const storefront = (plan: Plan, tenant: WayOpts['tenant'], d: Door) => { const t = plan.rooms[d.a]?.src.tenant; return !!t && d.b >= 0 && plan.rooms[d.b].src.tenant !== t && !!tenant?.(t) && !isCirculation(plan.rooms[d.a].kind); };

export function wayOpts(plan: Plan, tenant: WayOpts['tenant'], few: boolean, homes: { at: XZ }[]): WayOpts & { taken: NonNullable<WayOpts['taken']> } {
  return { tenant, few, taken: homes.map((h) => ({ at: h.at, r: 1, y0: 0, y1: 2.4 })), skip: (d) => storefront(plan, tenant, d) };
}

function network(plan: Plan, later = false) {
  const rooms = plan.rooms;
  return new Network(plan, (i) => hall(rooms[i]), (i) => { const r = rooms[i]; return isCore(r) ? 6 : ['library', 'lounge', 'dining', 'gallery', 'cafe', 'ballroom'].includes(r.kind) && r.area > 60 ? 14 : 32; }, later);
}

export function wayfinding(plan: Plan, L: InteriorLayout, opts: WayOpts = {}): Wayfinding | null {
  const steps = wayfindingSteps(plan, L, opts);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}
export function* wayfindingSteps(plan: Plan, L: InteriorLayout, opts: WayOpts = {}): Generator<void, Wayfinding | null> {
  const memo = memos.get(plan);
  memos.delete(plan);
  try { return yield* layOut(plan, L, opts, memo?.reach === plan.reach && !wellsOf(plan).length ? memo : undefined); } finally { memo?.net.remember(false); }
}

export function* prepareWayfinding(plan: Plan, L: InteriorLayout, opts: WayOpts = {}): Generator<void, void> {
  memos.delete(plan);
  if (!needsWayfinding(plan, L)) return;
  yield;
  let memo: Memo | undefined;
  let net: Network;
  try { net = network(plan, true); } catch { return; }
  for (;;) {
    let s: IteratorResult<void, void>;
    try { s = net.later!.next(); } catch { return; }
    if (s.done) break;
    yield;
  }
  net.later = null;
  try {
    net.remember(true);
    memo = { reach: plan.reach, net, finder: null!, walks: new Map() };
  } catch { return;   }
  yield;
  try { memo.finder = new Finder(memo.net); } catch { return; }
  yield;
  const steps = layOut(plan, L, opts, memo);
  for (;;) {
    let s: IteratorResult<void, Wayfinding | null>;
    try { s = steps.next(); } catch { return; }
    if (s.done) { if (s.value) memos.set(plan, memo); return; }
    yield;
  }
}

function* layOut(plan: Plan, L: InteriorLayout, opts: WayOpts, memo?: Memo): Generator<void, Wayfinding | null> {
  if (!needsWayfinding(plan, L)) return null;
  const rooms = plan.rooms;
  const net = memo?.net ?? network(plan);

  const count: Record<string, number> = {};
  const links = plan.links.map((link) => {
    const word = link.kind === 'elevator' ? 'Elevator' : link.kind === 'ramp' ? 'Ramp' : 'Stairs';
    const n = (count[word] = (count[word] ?? 0) + 1), r = rooms[link.room], same = plan.links.filter((l) => l.kind === link.kind).length;
    const raw = r?.kind === 'stairs' ? tidy((r.src.name ?? '').replace(/\bexit\s+/i, '')) : '', own = /^stair\s*(\w{1,2})$/i.exec(raw)?.[1];
    const nice = raw && !own && /stair/i.test(raw) && raw.length <= 18 ? `${raw.replace(/\b[a-z]/g, (c) => c.toUpperCase()).replace(/stairs?$/i, 'Stairs')}` : '';
    return { link, name: nice || (same > 1 ? `${word === 'Stairs' ? 'Stair' : word} ${own?.toUpperCase() ?? n}` : word) };
  });

  const doorway = (r: PRoom, near?: XZ): Door | undefined => r.doors.filter((d) => d.b >= 0 && d.kind !== 'exit' && hall(rooms[across(d, r.i)]) && rooms[across(d, r.i)].reached)
    .sort((a, b) => (near ? dist(a.at, near) - dist(b.at, near) : b.w - a.w))[0];
  const outside = (d: Door, i: number, k = 1) => { const c = net.locate(add(d.at, into(d, i), -(k + d.gap)), across(d, i), 2.5); return c >= 0 ? net.access(c) : -1; };
  const entry = (r: PRoom, p?: XZ) => {
    if (hall(r)) return net.access(net.locate(p ?? r.spot, r.i));
    const d = doorway(r, p), c = d ? outside(d, r.i) : -1;
    return c >= 0 ? c : net.access(net.locate(p ?? r.spot, r.i));
  };
  const goalOf = (r: PRoom) => entry(r);
  const coreOf = (l: PLink): PRoom => {
    const r = rooms[l.room];
    if (isCore(r) || !hall(r)) return r;
    const want = l.kind === 'elevator' ? 'elevator' : l.kind === 'ramp' ? '' : 'stairs';
    const own = rooms[plan.roomAt(l.at[0], l.at[1])];
    if (own?.kind === want && !plan.links.some((o) => o.room === own.i)) return own;
    return r;
  };
  const linkCell = (l: PLink) => entry(rooms[l.room], l.spot);
  const exitCell = (e: Exit) => net.access(net.locate(e.land ?? e.spot));

  const street = L.floors.indexOf(groundFloor(L)), home = street > plan.index ? 'up' : street < plan.index ? 'down' : null;
  const open = plan.exits.filter((e) => (!isBackstage(rooms[e.door.a].kind) || rooms[e.door.a].kind === 'stairs') && exitCell(e) >= 0);
  const civic = open.filter((e) => !/service|loading/.test(e.out.kind ?? ''));
  const ways = civic.length ? civic : open.length ? open : home ? [] : plan.exits;
  const front = home && !ways.some((e) => e.out.main) ? undefined : ways.slice().sort((a, b) => +!!b.out.main - +!!a.out.main || +hall(rooms[b.door.a]) - +hall(rooms[a.door.a]) || b.door.w - a.door.w)[0];
  const stairs = plan.links.filter((l) => l.kind !== 'elevator'), lifts = plan.links.filter((l) => l.kind === 'elevator');
  const wayHome = home ? (stairs.some((l) => l[home]) ? stairs : lifts).filter((l) => l[home]) : [];
  const door0 = (L.floors[street]?.openings ?? []).find((o) => o?.kind === 'exit' && o.at)?.at;
  const near0 = door0 ? plan.frame.toLocal(door0[0], door0[1]) : rCenter(plan.bounds);
  const lead = wayHome.slice().sort((a, b) => dist(a.spot, near0) - dist(b.spot, near0))[0];
  let start = front ? exitCell(front) : lead ? linkCell(lead) : -1;
  if (start < 0) start = net.access(net.locate(plan.pt(Math.max(0, plan.root)), -1, 10));
  if (start < 0) return null;
  const startAt = net.pt(start), fromStart = net.shared([start]);
  yield;
  const wings = wingsOf(plan, L), taken = [...(opts.taken ?? [])], foreign = taken.slice();
  const accentAt = (p: XZ, room?: number) => wings.list[wings.at(p[0], p[1], room)]?.color ?? 0x24446e;

  const targets: Target[] = [];
  const wanted: Omit<Target, 'field'>[] = [];
  const target = (icon: Icon, text: string, cells: number[], rank: number, more: Partial<Target> = {}) => {
    const keep = cells.map((c, i) => [c, i]).filter(([c]) => c >= 0);
    if (keep.length) wanted.push({ icon, text, rank, ...more, cells: keep.map(([c]) => c), names: more.names && keep.map(([, i]) => more.names![i]) });
  };
  const homeCells = wayHome.map(linkCell), byStairs = homeCells.length > 0 && wayHome[0].kind !== 'elevator';
  if (home) {
    const both = wayHome.length === stairs.length;
    if (byStairs) { target('exit', 'Exit Stairs', homeCells, 10, { must: true }); if (!both) target('stairs', 'Stairs', stairs.map(linkCell), 8); }
    else { target('exit', 'Exit', [...homeCells, ...ways.map(exitCell)], 10, { must: true }); target('stairs', 'Stairs', stairs.map(linkCell), 9, { must: true }); }
  } else {
    if (front) target('exit', exitName(front), [start], 10, { must: true });
    const rest = ways.filter((e) => e !== front);
    target('exit', 'Exit', rest.map(exitCell), front ? 6 : 10, { names: rest.map(exitName), must: !front });
    target('stairs', stairs.length && stairs.every((l) => l.kind === 'ramp') ? 'Ramp' : 'Stairs', stairs.map(linkCell), 9, { must: true });
  }
  const many = counter(rooms), seenName = new Set<string>();
  const places = rooms.filter((r) => r.reached).flatMap((r) => { const d = destination(r.src, r.kind, r.area, many, L, opts); return d && goalOf(r) >= 0 ? [{ r, d }] : []; }).sort((a, b) => b.d.score - a.d.score)
    .filter((p) => { const k = p.d.name.toLowerCase(); if (seenName.has(k)) return false; seenName.add(k); return true; }).slice(0, opts.few ? 3 : 5);
  places.forEach((p, i) => {
    target('place', p.d.name, [goalOf(p.r)], 8 - i * 0.8, { must: i === 0, room: p.r.i, color: wings.list[wings.of[p.r.i]]?.color });
  });
  target('elevator', 'Elevator', lifts.map(linkCell), 7.6);
  target('restroom', 'Restrooms', rooms.filter((r) => r.reached && !r.src.unit && (r.kind === 'restroom' || (r.kind === 'bathroom' && doorway(r)))).map(goalOf), 6.8);
  wings.list.slice(0, 5).forEach((w, i) => {
    if (/^centr/i.test(w.key)) return;
    const c = net.locate(w.at, -1, 14, true);
    if (c >= 0 && wings.at(...net.pt(c), net.room[c]) === i) target('wing', w.name, [c], 4.5, { wing: i, color: w.color });
  });
  const numbered = rooms.filter((r) => r.reached && !hall(r) && !isCore(r) && !['storage', 'mechanical', 'restroom'].includes(r.kind) && /\d{2,}/.test(parts(r).num) && parts(r).num.length <= 6)
    .map((r) => ({ num: parts(r).num, c: goalOf(r), r })).filter((q) => q.c >= 0);

  for (const t of wanted) { yield; targets.push({ ...t, field: net.shared(t.cells) }); }
  yield;

  const ends: [number, number][] = [];
  for (const t of targets) {
    if (t.icon === 'restroom') continue;
    const w = t.icon === 'place' ? (t.must ? 4 : 2) : t.icon === 'wing' || t.icon === 'stairs' || (home && t.must) ? 2.5 : 1.2;
    for (const c of t.cells) ends.push([c, w]);
  }
  if (ends.length < 3) for (const q of numbered.filter((_, i) => i % Math.ceil(numbered.length / 6) === 0)) ends.push([q.c, 1.5]);
  if (!ends.some(([c]) => c !== start && fromStart.goal[c] >= 0)) for (const r of rooms) if (hall(r) && r.reached) ends.push([net.locate(r.spot, r.i), 1]);
  ends.sort((a, b) => b[1] - a[1] || fromStart.cost[b[0]] - fromStart.cost[a[0]]);
  const traffic = new Float32Array(net.g.n), drawn = new Uint8Array(net.g.n), spine: number[][] = [], forks: number[] = [];
  const around = (c: number, r: number, f: (m: number) => void) => { const x = net.g.cx(c), z = net.g.cz(c); net.g.forRect({ x0: x - r, z0: z - r, x1: x + r, z1: z + r }, f); };
  for (const [c, w] of ends) {
    if (fromStart.goal[c] < 0) continue;
    const path = net.walk(fromStart, c).cells.reverse();
    for (const q of path) traffic[q] += w;
    let last = -1;
    for (let k = 0; k < path.length; k++) if (drawn[path[k]]) last = k; else if (last >= 0 && (k - last) * net.g.cell > 12) break;
    if ((path.length - last) * net.g.cell < 10) continue;
    const fresh = path.slice(Math.max(0, last)).filter((q) => net.hall[q]);
    if (fresh.length < 4) continue;
    if (spine.length) forks.push(path[Math.max(0, last - Math.round(2 / net.g.cell))]);
    spine.push(fresh);
    for (let k = 0; k < path.length; k += 2) around(path[k], 2, (m) => (drawn[m] = 1));
    yield;
  }
  const flow = (c: number, r = 3) => { let m = 0; around(c, r, (q) => { if (traffic[q] > m) m = traffic[q]; }); return m; };
  const onRoute = (c: number) => { let hit = false; around(c, 2.5, (q) => { if (traffic[q] > 0) hit = true; }); return hit; };

  const items = new Map<number, typeof plan.items>();
  for (const it of plan.items) { const l = items.get(it.room); if (l) l.push(it); else items.set(it.room, [it]); }
  const swung = new Map<Door, ReturnType<typeof leavesOf>>();
  const swungIn = (d: Door) => { let l = swung.get(d); if (!l) swung.set(d, (l = leavesOf(plan, d))); return l; };
  const blocked = (side: number, a: XZ, b: XZ, y0: number, y1: number, pad: number) => {
    const r = rooms[side];
    for (const d of r.doors) if (d.a === side && d.kind === 'door' && dist(d.at, a) < d.w / 2 + dist(a, b) + 2 && swungIn(d).some((l) => y0 < l.top + 0.05 && touch(l.a, l.b, a, b, pad + 0.2))) return true;
    return false;
  };
  const crowded = (rooms_: number[], a: XZ, b: XZ, y0: number, y1: number, pad = 0.35, others = true) => {
    if (others && taken.some((q) => q.y0 < y1 && q.y1 > y0 && segDist(q.at[0], q.at[1], a, b).d < q.r + 0.1)) return true;
    for (const ri of new Set(rooms_)) if (blocked(ri, a, b, y0, y1, Math.min(pad, 0.1))) return true;
    for (const ri of new Set(rooms_)) for (const it of items.get(ri) ?? []) {
      if (it.y > y1 || it.y + it.h < y0 || it.h < 0.15) continue;
      if (segDist(it.x, it.z, a, b).d > Math.max(it.w, it.d) / 2 + pad) continue;
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw), n = Math.max(1, Math.ceil(dist(a, b) / 0.2));
      for (let k = 0; k <= n; k++) {
        const dx = a[0] + ((b[0] - a[0]) * k) / n - it.x, dz = a[1] + ((b[1] - a[1]) * k) / n - it.z;
        if (Math.abs(dx * c - dz * s) < it.w / 2 + pad && Math.abs(dx * s + dz * c) < it.d / 2 + pad) return true;
      }
    }
    return false;
  };
  const hold = (m: Mount) => { taken.push({ at: m.at, r: m.w / 2, y0: m.y, y1: m.y + m.h }); };
  const inWay = (w: Wall, c: Cut, y0: number, y1: number, slack = 0.1) => (c.y0 < y1 + slack && c.y1 > y0 - slack) || (isPane(w, c) && y0 < c.y1 + 0.2);
  const glassy = (w: Wall) => [rooms[w.left], rooms[w.right]].some((r) => r?.src.space?.place?.enclosed === 'glass');
  const solidAt = (w: Wall, t0: number, t1: number, y0: number, y1: number, pad = 0.15) => t0 >= 0.2 && t1 <= w.len - 0.2 && !glassy(w) && !w.cuts.some((c) => c.t0 < t1 + pad && c.t1 > t0 - pad && inWay(w, c, y0, y1));
  const sitesOn = (list: PRoom[], w: number, y0: number, y1: number, near: XZ, max: number, each: (s: Site) => void) => {
    for (const r of list) for (const wall of r.walls) {
      if (wall.len < w + 0.5 || wall.gap || segDist(near[0], near[1], wall.a, wall.b).d > max) continue;
      if (r.look?.bays || r.src.space?.features?.some((q) => q.feature === 'glass_walls' || q.feature === 'mural' || q.feature === 'signage_wall' || q.feature === 'living_wall')) continue;
      const f = faceOf(plan, wall, r.i), n = Math.max(1, Math.floor((wall.len - w - 0.5) / 0.6));
      for (let k = 0; k <= n; k++) {
        const t = w / 2 + 0.25 + ((wall.len - w - 0.5) * k) / n, at = f.at(t);
        if (dist(at, near) > max || !solidAt(wall, t - w / 2, t + w / 2, y0, y1, 0.3)) continue;
        if (plan.roomAt(...add(at, f.n, 0.6)) !== r.i || crowded([r.i], f.at(t - w / 2, 0.3), f.at(t + w / 2, 0.3), y0 - 0.1, y1, 0.25)) continue;
        if (plan.links.some((l) => dist(l.spot, at) < 2 || (!isCore(rooms[l.room]) && dist(l.at, at) < 2))) continue;
        each({ at, n: f.n, room: r.i, wall, t });
      }
    }
  };

  const marks: Mark[] = [];
  const overhang = (d: Door, side: number, y0: number, y1: number) => {
    if (d.gap) return Infinity;
    const n = into(d, side), u: XZ = [-n[1], n[0]];
    let lim = Infinity;
    for (const w of rooms[side].walls) {
      if (w.len < 0.05 || Math.abs(dot([w.dx, w.dz], n)) > 0.05 || Math.abs(dot([w.a[0] - d.at[0], w.a[1] - d.at[1]], n)) > 0.05 || segDist(d.at[0], d.at[1], w.a, w.b).d > d.w + 2) continue;
      for (const c of w.cuts) {
        if (!(c.y0 < y1 + 0.08 && c.y1 > y0 - 0.08)) continue;
        const s = dot([w.dx, w.dz], u), o = dot([w.a[0] - d.at[0], w.a[1] - d.at[1]], u), p = o + s * c.t0, q = o + s * c.t1, lo = Math.min(p, q), hi = Math.max(p, q);
        if (lo < 0 && hi > 0) continue;
        if (Math.min(Math.abs(lo), Math.abs(hi)) >= d.w / 2 - 0.1) lim = Math.min(lim, Math.min(Math.abs(lo), Math.abs(hi)) - 0.1);
      }
    }
    const sameSide = (i: number) => i === side || (i >= 0 && hall(rooms[i]) && hall(rooms[side]));
    for (const k of [-1, 1]) for (let t = d.w / 2; t < Math.min(lim, d.w / 2 + 1.2); t += 0.1) {
      const p = add(add(d.at, u, k * (t + 0.2)), n, d.b < 0 ? 0.2 : 0.3);
      if (!sameSide(plan.roomAt(...p))) { lim = Math.min(lim, t); break; }
    }
    return lim;
  };
  const overDoor = (d: Door, side: number, w: number, h: number, out = 0.05): Mount | null => {
    const r = rooms[side];
    if (!r) return null;
    const n = into(d, side), off = d.b < 0 ? 0 : HALF + (d.gap ? faceGap(plan, d, side) : 0);
    const top = r.h - 0.08, room = top - d.h - 0.12;
    w = Math.min(w, Math.max(d.w + 0.6, 1));
    if (foreign.some((q) => q.y0 < d.h + h + 0.5 && q.y1 > d.h - 0.2 && dist(q.at, d.at) < q.r + 0.5)) return null;
    if (marks.some((q) => !q.blade && q.ceil === undefined && q.room === side && q.y + q.h > d.h + 0.2 && dist(q.at, add(d.at, n, off)) < 1.2)) return null;
    if (room >= 0.24) {
      const hh = Math.min(h, Math.max(0.24, room - 0.04)), y = d.h + Math.max(0.1, Math.min(0.16, (top - d.h - hh) / 2));
      const w0 = Math.min(room >= h ? w : hh * 5.2, w), lim = overhang(d, side, y, y + hh);
      return { at: add(d.at, n, off + out), n, y: Math.min(y, top - hh + 0.04), w: Math.min(w0, Math.max(d.w, 2 * lim)), h: hh, room: side };
    }
    const y = Math.max(HEADROOM, Math.min(d.h, r.h) - h - 0.12);
    if (y + h > r.h - 0.02) return null;
    const at = add(d.at, n, off + 0.35);
    return plan.roomAt(...at) === side ? { at, n, y, w, h, room: side, ceil: r.h } : null;
  };
  const lined = (side: number, p: XZ, n: XZ, half: number, y0: number, y1: number) => {
    const u: XZ = [-n[1], n[0]], got: [number, number][] = [];
    let off = -1;
    for (const w of rooms[side].walls) {
      if (w.gap || Math.abs(dot([w.dx, w.dz], n)) > 0.02 || Math.abs(dot([w.a[0] - p[0], w.a[1] - p[1]], n)) > 0.05) continue;
      const f = faceOf(plan, w, side);
      if (dot(f.n, n) < 0 || glassy(w)) continue;
      const o = dot([w.a[0] - p[0], w.a[1] - p[1]], u), s = Math.sign(dot([w.dx, w.dz], u));
      const a = Math.min(o, o + s * w.len), b = Math.max(o, o + s * w.len);
      if (b < -half - 0.2 || a > half + 0.2) continue;
      for (const c of w.cuts) {
        const c0 = Math.min(o + s * c.t0, o + s * c.t1), c1 = Math.max(o + s * c.t0, o + s * c.t1);
        const pad = isPane(w, c) ? 0.1 : 0.12;
        if (c0 < half + pad && c1 > -half - pad && inWay(w, c, y0, y1)) return -1;
      }
      const face = faceOf(plan, w, side).at(0), depth = dot([face[0] - w.a[0], face[1] - w.a[1]], n);
      if (off >= 0 && depth !== off) return -1;
      off = depth; got.push([a, b]);
    }
    let reach = -half - 0.1;
    for (const [a, b] of got.sort((m, q) => m[0] - q[0])) if (a <= reach + 0.02) reach = Math.max(reach, b);
    return reach >= half + 0.1 ? off : -1;
  };
  const sides = (d: Door, side: number, w: number): XZ[] => {
    const n = into(d, side), right: XZ = [n[1], -n[0]];
    return [0.25, 0.4, 0.2, 0.7].flatMap((g) => [1, -1].map((s) => add(d.at, right, s * (d.w / 2 + g + w / 2))));
  };
  const besideDoor = (d: Door, side: number, w: number, h: number, y: number, far = false): Mount | null => {
    if (d.gap) return null;
    const n = into(d, side), u: XZ = [-n[1], n[0]];
    for (const p of far ? [...sides(d, side, w), ...[1].flatMap((g) => [1, -1].map((k) => add(d.at, u, -k * (d.w / 2 + g + w / 2))))] : sides(d, side, w)) {
      const off = lined(side, p, n, w / 2, y, y + h);
      if (off < 0) continue;
      const at = add(p, n, off + 0.012), q = add(at, n, 0.2);
      if (!crowded([side], add(q, u, -w / 2), add(q, u, w / 2), y - 0.1, y + h, 0.12)) return { at, n, y, w, h, room: side };
    }
    return null;
  };
  const mark = (m: Mount | null, more: Omit<Mark, keyof Mount>) => { if (m) { marks.push({ ...m, ...more }); hold(m); } return !!m; };
  const blade = (d: Door, side: number, w = 0.55, s = 0.55, lift = 2.3): Mount | null => {
    const r = rooms[side], n = into(d, side), along: XZ = [-n[1], n[0]];
    if (d.gap || r.h < HEADROOM + s + 0.1) return null;
    const y = clamp(Math.min(lift, r.h - s - 0.12), HEADROOM, 2.8);
    let hung: Mount | null = null;
    const glazed = glassyFront(d);
    for (const p of sides(d, side, 0.3).slice(0, 4)) {
      const off = lined(side, p, n, 0.08, y, y + s), c0 = off < 0 ? HALF : off;
      const c = add(p, n, c0 + (off < 0 ? 0.35 : 0) + w / 2 + 0.1), q = add(p, n, 1.1);
      if (net.ray(add(p, n, 0.8), n, 3) < 0.9 || Math.max(net.ray(q, along, 6), net.ray(q, flip(along), 6)) < 4) continue;
      if (crowded([side], add(p, n, c0 + 0.1), add(c, n, w / 2), y - 0.05, y + s, 0.15, false) || foreign.some((f) => f.y1 > y && f.y0 < y + s && dist(f.at, c) < f.r + 0.4) || marks.some((m) => (m.blade || m.ceil) && dist(m.at, c) < 3)) continue;
      if (off >= 0) return { at: c, n: along, y, w, h: s, room: side };
      if (glazed && !hung && r.h - (y + s) < 2.2 && plan.roomAt(...c) === side && !taken.some((t) => t.y1 > y && t.y0 < y + s && dist(t.at, c) < t.r + 0.3)) hung = { at: c, n: along, y, w, h: s, room: side, ceil: r.h };
    }
    if (hung || s < 0.5) return hung;
    for (let t = 1.2; t < 5; t += 0.3) {
      const c = add(d.at, n, t);
      if (plan.roomAt(...c) !== side) break;
      if (Math.max(net.ray(c, along, 6), net.ray(c, flip(along), 6)) < 5) continue;
      const q = add(c, n, 0.4);
      if (marks.some((m) => (m.blade || m.ceil) && dist(m.at, q) < 3) || crowded([side], q, q, y, y + s, 0.3)) break;
      return { at: q, n: along, y, w, h: s, room: side, ceil: r.h };
    }
    return null;
  };
  const glassyFront = (d: Door) => !d.gap && d.wall.cuts.some((c) => isPane(d.wall, c));
  const frameFor = (d: Door, side: number) => {
    const n = into(d, side), u: XZ = [-n[1], n[0]];
    const posts = d.gap ? [-1, 1] : [-1, 1].filter((k) => {
      const p = add(d.at, u, k * (d.w / 2 + 0.18));
      return lined(side, p, n, 0.02, 0.2, Math.min(2, d.h)) >= 0 && !blocked(side, add(p, n, 0.1), add(p, n, 0.1), 0, d.h, 0.05);
    });
    const w = d.wall, c = cutOfDoor(d);
    let wash: [number, number] | undefined;
    if (!d.gap && c && !rooms[side].src.space?.surfaces?.wall) {
      const s = Math.sign(dot([w.dx, w.dz], u)), t = (c.t0 + c.t1) / 2;
      let lo = Math.max(0, c.t0 - 0.4), hi = Math.min(w.len, c.t1 + 0.4);
      for (const o of w.cuts) if (o !== c) { if (o.t1 <= t) lo = Math.max(lo, Math.min(c.t0, o.t1 + 0.1)); else hi = Math.min(hi, Math.max(c.t1, o.t0 - 0.1)); }
      wash = s > 0 ? [lo - t, hi - t] : [t - hi, t - lo];
    }
    return { at: add(d.at, n, HALF + (d.gap ? faceGap(plan, d, side) : 0)), w: d.w, h: d.h, door: d, posts, wash };
  };

  for (const d of plan.doors) {
    if (d.kind !== 'exit' || noExitSign(rooms[d.a])) continue;
    const w = clamp(d.w * 0.5, 0.95, 1.3);
    const low = wellsOf(plan).find((q) => q.exit.door === d);
    let m = overDoor(low && low.drop < 0 ? { ...d, h: low.head } : d, d.a, w, w / 2.8, 0.02);
    if (!m) { const r = rooms[d.a]; m = { at: add(d.at, d.n, 0.04), n: d.n, y: Math.max(2.05, r.h - 0.34), w: 0.8, h: 0.28, room: d.a }; }
    if (low && low.drop > 0) { m = { ...m, y: low.cut.y1 - low.drop + 0.1 }; delete m.ceil; }
    mark(m, { kind: 'exit', title: 'EXIT', sub: '', accent: EXIT_RED });
  }
  const marked = new Set<Door>();
  const chain = (p: XZ, room: number) => {
    const cells = net.wayOut(net.locate(p, room)), out: { d: Door; side: number }[] = [];
    for (let i = 1; i < cells.length; i++) {
      const a = net.room[cells[i - 1]], b = net.room[cells[i]];
      if (a === b) continue;
      const q = net.pt(cells[i]), d = rooms[a].doors.filter((o) => o.b >= 0 && across(o, a) === b).sort((m, n) => dist(m.at, q) - dist(n.at, q))[0];
      if (d) out.push({ d, side: b });
    }
    return out;
  };
  const coreDoor = (d: Door, side: number, l: PLink, name: string) => {
    if (marked.has(d)) return;
    marked.add(d);
    const lift = l.kind === 'elevator', kind: MarkKind = lift ? 'elevator' : 'stairs', accent = lift ? LIFT : STAIR;
    const title = lift ? 'Elevator' : name, sub = heading(plan, L, l), exitHere = !!home && l[home] && !lift;
    if (isLiftFront(d)) { if (!mark(besideDoor(d, side, 0.44, 0.44, 1.35, true), { kind, title, sub, accent, floor: floorShort(plan.floor) }) && hall(rooms[side])) mark(blade(d, side), { kind, title: '', sub: '', accent, blade: true }); return; }
    mark(overDoor(d, side, clamp(d.w + 0.4, 1.7, 2.8), 0.46), { kind, title: title.toUpperCase(), sub, accent, frame: d.w < 3.2 ? frameFor(d, side) : undefined });
    mark(besideDoor(d, side, 0.62, 0.62, 1.25, true) ?? besideDoor(d, side, 0.44, 0.44, 1.35), { kind, title: exitHere ? 'EXIT' : title, sub, accent, floor: floorMark(plan.floor, floorShort(plan.floor), L.floors) });
    if (hall(rooms[side])) mark(blade(d, side), { kind, title: '', sub: '', accent, blade: true });
  };
  for (const { link: l, name } of links) {
    yield;
    const r = coreOf(l), lift = l.kind === 'elevator';
    if (hall(r)) {
      const y = clamp(r.h - 1.1, HEADROOM, 3);
      if (y + 0.62 < r.h) { const c = net.centre(l.spot, 1.5); mark({ at: c >= 0 ? net.pt(c) : l.spot, n: cardinal(unit(l.n)), y, w: 0.62, h: 0.62, room: r.i, ceil: r.h }, { kind: lift ? 'elevator' : 'stairs', title: '', sub: '', accent: lift ? LIFT : STAIR, blade: true }); }
      continue;
    }
    const direct = r.doors.filter((d) => d.b >= 0 && d.kind !== 'exit' && hall(rooms[across(d, r.i)]) && rooms[across(d, r.i)].reached).slice(0, 2);
    if (direct.length) for (const d of direct) coreDoor(d, across(d, r.i), l, name);
    else for (const { d, side } of chain(l.spot, l.room).slice(-3)) coreDoor(d, side, l, name);
  }

  let directory: Directory | null = null;
  if (front && targets.length >= 2) {
    const y = 0.9, list = rooms.filter((r) => hall(r) && r.reached);
    const walkFrom = (p: XZ) => net.metres(fromStart, net.locate(p, -1, 2, true));
    for (const [ww, hh] of [[2.1, 1.4], [1.3, 1.15]]) {
      let bs = Infinity, site = null as Site | null;
      sitesOn(list, ww, y, y + hh, startAt, 22, (s) => {
        const p = add(s.at, s.n, 1.1), walk = walkFrom(p);
        if (walk > 32 || net.ray(add(s.at, s.n, 0.6), s.n, 3) < 1.4) return;
        const sc = Math.abs(walk - 4) + (net.sees(startAt, p) ? 0 : 6) - dot(s.n, between(s.at, startAt)) * 3 - (rooms[s.room].kind === 'lobby' ? 2 : 0);
        if (sc < bs) { bs = sc; site = s; }
      });
      if (site) { directory = { at: add(site.at, site.n, 0.02), n: site.n, y, w: ww, h: hh, room: site.room, title: L.name || 'Directory', floor: floorLabel(plan.floor), rows: [] }; break; }
    }
    const main = spine[0];
    if (!directory && main && main.length * net.g.cell > 6) {
      const c = main[Math.round(5 / net.g.cell)], at = net.pt(c), r = rooms[net.room[c]];
      if (r.h > HEADROOM + 1.2) directory = { at, n: cardinal(between(at, startAt)), y: HEADROOM + 0.05, w: 1.8, h: 1.05, room: r.i, ceil: r.h, title: L.name || 'Directory', floor: floorLabel(plan.floor), rows: [] };
    }
    if (directory) {
      directory.rows = listing(plan, L, opts, places.map((p) => ({ name: p.d.name, r: p.r })), wings);
      hold(directory);
    }
  }

  yield;
  const finder = memo?.finder ?? new Finder(net), step = (m: number) => Math.max(1, Math.round(m / net.g.cell));
  const backFrom = (c: number): XZ => { const { cells } = net.walk(fromStart, c, 4); const e = cells[cells.length - 1]; return e === undefined || e === c ? [0, 0] : between(net.pt(c), net.pt(e)); };
  const found: Junction[] = [];
  const offer = (c: number, arms: XZ[], bonus = 0) => {
    if (c < 0 || fromStart.goal[c] < 0) return;
    const from = backFrom(c);
    if (!from[0] && !from[1]) return;
    found.push({ c, at: net.pt(c), arms, from, weight: flow(c) + arms.length + bonus });
  };
  for (const h of yield* finder.all()) offer(h.c, h.arms, onRoute(h.c) ? 20 : 0);
  for (const c of forks) { const m = net.centre(net.pt(c), 2.5); if (m >= 0) offer(m, finder.arms(m), 30); }
  for (const path of spine) for (let i = step(6); i < path.length - step(4); i += step(2)) {
    const p = net.pt(path[i]), a = between(p, net.pt(path[i - step(6)])), b = between(p, net.pt(path[i + step(4)]));
    if (dot(a, b) > -0.3) { offer(path[i], finder.arms(path[i]), 14); yield; }
  }
  found.sort((a, b) => b.weight - a.weight);
  const hallArea = rooms.reduce((s, r) => s + (hall(r) ? r.area : 0), 0);
  const cap = clamp(Math.round(hallArea / 70), 3, opts.few ? 8 : 18), spacing = clamp(9 + Math.sqrt(hallArea) * 0.1, 9, 16);
  const directions: Direction[] = [], junctions: Junction[] = [], fixtures = opts.hanging ?? [];
  const look = (c: number) => clamp(net.clear[c] + 4, 5.5, 9);

  const key = numbered.map((q) => q.c).join();
  if (memo) memo.goals ??= key;
  const walks: Map<number, Reach[]> = memo?.goals === key ? memo.walks : new Map();
  const walksFrom = (D: number) => {
    let list = walks.get(D);
    if (list) return list;
    walks.set(D, (list = []));
    const f = net.field([D], true, Math.round((70 / net.g.cell) * 5));
    numbered.forEach((q, i) => {
      const m = net.metres(f, q.c);
      if (m >= 3 && m <= 60) list.push({ i, m, cells: net.walk(f, q.c).cells.reverse().slice(0, step(40) + step(16)) });
    });
    return list;
  };

  const ranges = (D: number, fwd: XZ, L0: number) => {
    const out = new Map<Turn, { text: string; n: number; color: number }>();
    if (numbered.length < 3) return out;
    const by = new Map<Turn, typeof numbered>(), near = new Set<number>();
    for (const { i, m, cells } of walksFrom(D)) {
      const q = numbered[i], o = net.pt(D), right: XZ = [-fwd[1], fwd[0]];
      if (m < 28) near.add(q.c);
      let v: XZ = [0, 0];
      for (const c of cells) { v = [net.g.cx(c) - o[0], net.g.cz(c) - o[1]]; if (Math.hypot(v[0], v[1]) >= L0 || Math.abs(dot(v, right)) > Math.min(L0 * 0.7, 4)) break; }
      const a = dot(v, fwd), s = dot(v, right);
      if (a < 0 && Math.abs(s) < -a * 1.2) continue;
      const t: Turn = Math.abs(s) > Math.max(a, 0) * 0.85 && !drifts(net, o, net.pt(cells[Math.min(cells.length - 1, step(16))]), fwd, a, s) ? (s > 0 ? 'right' : 'left') : 'ahead';
      by.set(t, [...(by.get(t) ?? []), q]);
    }
    for (let [t, list] of by) {
      if (list.length < 2) continue;
      if (list.length > numbered.length * 0.6 && numbered.length > 8) { list = list.filter((q) => near.has(q.c)); if (list.length < 2) continue; by.set(t, list); }
      const nums = list.map((q) => q.num).sort(byNum);
      out.set(t, { text: `${nums[0]}–${nums[nums.length - 1]}`, n: nums.length, color: accentAt(list[0].r.spot, list[0].r.i) });
    }
    const spans = [...out].map(([t]) => by.get(t)!.map((q) => val(q.num)));
    [...out.keys()].forEach((t, i) => {
      const lo = Math.min(...spans[i]), hi = Math.max(...spans[i]), inside = spans.filter((_, j) => j !== i).flat().filter((v) => v > lo && v < hi).length;
      if (lo === hi || inside > spans[i].length * 0.5) out.delete(t);
    });
    return out;
  };

  const exitMain = targets.findIndex((t) => t.icon === 'exit' && t.must), exitAlt = targets.findIndex((t) => t.icon === 'exit' && !t.must);
  const rowsFor = (D: number, fwd: XZ, max: number): Row[] => {
    if (D < 0) return [];
    const L0 = look(D), here = wings.at(...net.pt(D), net.room[D]);
    type C = { i: number; t: Target; turn: Turn; rank: number; text: string; far: number };
    const cand: C[] = [];
    targets.forEach((t, i) => {
      const far = net.metres(t.field, D);
      if (far === Infinity || far < (t.must ? 2.5 : 5) || (t.wing !== undefined && t.wing === here)) return;
      if (!t.must && t.icon !== 'place' && t.icon !== 'wing' && far > (t.icon === 'exit' ? 25 : 60)) return;
      const turn = turnOf(net, t.field, D, fwd, L0);
      if (!turn) return;
      cand.push({ i, t, turn, far, text: t.names?.[t.field.goal[D]] ?? t.text, rank: t.rank + (turn !== 'ahead' ? 1.5 : 0) - (t.icon === 'place' ? Math.max(0, far - 60) / 25 : 0) });
    });
    const main = cand.find((q) => q.i === exitMain), alt = cand.find((q) => q.i === exitAlt);

    if (alt && net.metres(fromStart, D) < 28 && !main) cand.splice(cand.indexOf(alt), 1);
    else if (alt && (!main || alt.far < 12)) alt.rank = 8.5;
    cand.sort((a, b) => +!!b.t.must - +!!a.t.must || b.rank - a.rank);
    const rows: Row[] = [], row = (q: C): Row => ({ icon: q.t.icon, text: q.text, turn: q.turn, color: q.t.color, also: [], to: [q.i] });
    const range = ranges(D, fwd, L0);
    const rangeRow = (t: Turn): Row => ({ icon: 'rooms', text: range.get(t)!.text, turn: t, color: range.get(t)!.color, also: [], to: [] });
    const service = (k: Icon) => k === 'stairs' || k === 'elevator' || k === 'restroom' || k === 'exit';
    const musts = cand.filter((q) => q.t.must);
    for (const q of musts) {
      const twin = rows.find((r) => r.turn === q.turn && service(r.icon) && service(q.t.icon));
      if (twin && musts.length > max) { twin.also.push(q.t.icon); twin.to.push(q.i); }
      else if (rows.length < max) rows.push(row(q));
    }
    const bestRange = [...range].filter(([t]) => t !== 'ahead' || range.size === 1).sort((a, b) => b[1].n - a[1].n)[0];
    let ranged = false;
    const rest = cand.filter((q) => !q.t.must);
    const solo: C[] = [];
    for (const q of rest) {
      const host = service(q.t.icon) ? rows.find((r) => r.turn === q.turn && service(r.icon) && r.also.length < 2) : undefined;
      if (host && (q.t.icon === 'exit' || rows.length + solo.length >= max - (bestRange ? 1 : 0) || q.t.icon === 'restroom')) { if (q.t.icon !== 'exit' && !host.also.includes(q.t.icon)) host.also.push(q.t.icon); host.to.push(q.i); }
      else solo.push(q);
    }
    if (bestRange && rows.length < max && (rows.length < max - 1 || !solo.some((q) => q.rank > 8))) { rows.push(rangeRow(bestRange[0])); ranged = true; }
    for (const q of solo) {
      if (q.t.icon === 'wing' && rows.some((r) => r.icon === 'wing')) continue;
      if (rows.length < max) rows.push(row(q));
      else if (service(q.t.icon) && q.t.icon !== 'exit') { const host = rows.find((r) => r.turn === q.turn && r.also.length < 1); if (host) { host.also.push(q.t.icon); host.to.push(q.i); } }
    }
    if (!ranged && bestRange && rows.length === max) {
      const last = rows[rows.length - 1];
      if (!targets[last.to[0]]?.must && !rows.some((r) => r.turn === bestRange[0])) rows[rows.length - 1] = rangeRow(bestRange[0]);
    } else if (ranged && rows.length < max) for (const [t] of [...range].sort((a, b) => b[1].n - a[1].n)) if (t !== bestRange[0] && rows.length < max) rows.push(rangeRow(t));
    const ord = { left: 0, ahead: 1, right: 2 };
    return rows.sort((a, b) => ord[a.turn] - ord[b.turn]);
  };

  const lintels = plan.doors.filter((d) => d.b >= 0 && hall(rooms[d.a]) && hall(rooms[d.b]) && d.h < Math.max(rooms[d.a].h, rooms[d.b].h) - 0.05);
  const lowLid = (A: PRoom, B: PRoom, a: XZ, b: XZ, r: PRoom) => {
    let h = Math.min(A.h, B.h, r.h);
    for (const d of lintels) if (d.h < h && dist(a, d.at) < d.w / 2 + 4.5 && touch(a, b, add(d.at, [d.wall.dx, d.wall.dz], -d.w / 2), add(d.at, [d.wall.dx, d.wall.dz], d.w / 2), 0.2)) h = Math.min(h, d.h);
    return h;
  };
  const idleAt = (p: XZ) => { const w = wings.list[wings.at(p[0], p[1])]; return w && !/^centr/i.test(w.key) ? w.name : floorLabel(plan.floor).slice(0, 24); };
  const keepClear = targets.filter((t) => t.must && t.icon === 'place').flatMap((t) => t.cells.map((c) => net.pt(c)));
  function hang(J: Junction, mate?: Direction): Direction | null {
    const axes = mate ? [J.from] : ([[1, 0], [0, 1], [-1, 0], [0, -1]] as XZ[]).filter((a) => dot(a, J.from) > -0.1);
    if (!axes.length) axes.push(cardinal(J.from));
    if (!mate && axes.every((a) => net.view(J.at, a, 8) < 4 && net.view(J.at, flip(a), 8) < 4)) axes.push(J.from);
    let best: { at: XZ; n: XZ; span: number; aft: number; s: number } | null = null;
    for (const n of axes) for (const o of mate ? [2.4, 3.2, 4.2] : [0, 0.8, 1.6, 2.6, -0.8, -1.6]) {
      let at = add(J.at, n, o);
      if (!net.isHall(...at) || !net.sees(J.at, at)) continue;
      const side: XZ = [-n[1], n[0]], l = net.ray(at, side, 10), r = net.ray(at, flip(side), 10), span = l + r + 0.9;
      if (span < 1.9 || directions.some((d) => dist(d.at, at) < (d === mate ? 2 : 5))) continue;
      if (l < 5 && r < 5) at = add(at, side, (l - r) / 2);
      else if (l < 1.5 || r < 1.5) at = add(at, side, l < r ? 1.5 - l : r - 1.5);
      const room = rooms[plan.roomAt(...at)];
      if (!room || !hall(room) || room.h < HEADROOM + 2 * SNUG + BAND + 0.08) continue;
      if (mate && (span > 12 || keepClear.some((q) => dist(q, at) < 4) || marks.some((m) => m.w > 1.2 && dist(m.at, at) < 2.5))) continue;
      const fore = net.view(at, n, 12), aft = net.view(at, flip(n), 12);
      if (fore < 2.5) continue;
      const w = Math.min(span - 0.6, 2.8 * clamp(room.h / 4.8, 1, 1.4)), a = add(at, side, w / 2), b = add(at, side, -w / 2);
      const ra = rooms[plan.roomAt(...a)], rb = rooms[plan.roomAt(...b)];
      if (!ra || !rb || !hall(ra) || !hall(rb) || lowLid(ra, rb, a, b, room) < HEADROOM + 2 * SNUG + BAND + 0.08) continue;
      let sc = Math.min(fore, 10) * 1.5 + Math.min(aft, 10) * (J.inline ? 1.2 : 0.8) + dot(n, J.from) * 8 - Math.abs(o) * 1.2 + Math.min(span, 3.2);
      if (lowLid(ra, rb, a, b, room) < Math.max(ra.h, rb.h) - 0.1) sc -= 4;
      if (fixtures.some((f) => segDist(f[0], f[1], a, b).d < 1)) sc -= 8;
      if (taken.some((q) => q.y1 > HEADROOM && segDist(q.at[0], q.at[1], a, b).d < q.r + 0.8)) sc -= 10;
      if ((!best || sc > best.s) && crowded([room.i], a, b, HEADROOM, HEADROOM + 1, 0.15, false)) sc -= 12;
      if (!best || sc > best.s) best = { at, n, span, aft, s: sc };
    }
    if (!best) return null;
    const { at, n, span } = best, ri = plan.roomAt(...at), room = rooms[ri];
    const tall = clamp(room.h / 4.8, 1, 1.4), w = Math.min(span - 0.6, 2.8 * tall), edge: XZ = [-n[1], n[0]];
    const ea = add(at, edge, w / 2), eb = add(at, edge, -w / 2), lid = lowLid(rooms[plan.roomAt(...ea)] ?? room, rooms[plan.roomAt(...eb)] ?? room, ea, eb, room), air = lid - HEADROOM - 0.08 - BAND;
    const fit = air >= 3 * SNUG ? 3 : 2, rh = Math.min(ROW * tall, Math.max(SNUG, air / fit));
    const under = net.locate(at, ri, 1.5, true), D = J.inline && under >= 0 ? under : J.c;
    const front = rowsFor(D, flip(n), fit), back = best.aft > (mate ? 4 : 2.5) ? rowsFor(D, n, fit) : [];
    if (front.length + back.length < 2) return null;
    const h = BAND + Math.max(front.length, back.length) * rh;
    const y = clamp(lid - h - 0.2, HEADROOM, 2.6 + Math.max(0, room.h - 5) * 0.25);
    return { at, n, y, w, h, room: ri, ceil: room.h, front, back, accent: accentAt(J.at), hub: J.at, idle: front.length && back.length ? undefined : idleAt(J.at) };
  }

  function onWall(J: Junction): Direction | null {
    const w = 2, hh = BAND + 3 * ROW, y = Math.min(1.3, plan.height - hh - 0.1);
    let bs = Infinity, site = null as Site | null;
    sitesOn(rooms.filter((r) => hall(r)), w, y, y + hh, J.at, 7, (s) => {
      const p = add(s.at, s.n, 0.8), facing = dot(s.n, J.from);
      if (facing < 0.6 || !net.sees(J.at, p)) return;
      const sc = dist(s.at, J.at) - facing * 2;
      if (sc < bs) { bs = sc; site = s; }
    });
    if (!site) return null;
    const rows = rowsFor(J.c, flip(site.n), 3).filter((r) => r.turn !== 'ahead');
    return rows.length ? { at: add(site.at, site.n, 0.012), n: site.n, y, w, h: BAND + rows.length * ROW, room: site.room, front: rows, back: [], accent: accentAt(J.at), hub: J.at } : null;
  }
  const place = (J: Junction) => {
    const b = hang(J) ?? onWall(J);
    if (b) { directions.push(b); junctions.push(J); hold(b); }
    return !!b;
  };
  const free = (p: XZ, k = 1) => directions.every((d) => dist(d.hub, p) > spacing * k && dist(d.at, p) > spacing * k * 0.8);
  const straight = (path: number[], i: number): Junction => {
    const c = path[i], at = net.pt(c);
    return { c, at, arms: [], from: cardinal(between(at, net.pt(path[Math.max(0, i - step(3))]))), weight: 0, inline: true };
  };
  const first = spine[0];
  if (first && first.length > step(12) && !found.some((J) => J.weight >= 14 && dist(J.at, startAt) < 13)) {
    for (const m of [6, 5, 7, 8, 4]) { if (first[step(m)] !== undefined && place(straight(first, step(m)))) break; yield; }
  }
  let tried = 0;
  for (const J of found.filter((q) => q.weight >= 14)) {
    if (directions.length >= cap || tried > cap * 3) break;
    if (free(J.at)) { tried++; place(J); yield; }
  }
  for (const path of spine) for (let i = step(8); i < path.length - step(8) && directions.length < cap; i += step(3)) { if (free(net.pt(path[i]), 1.7)) { place(straight(path, i)); yield; } }
  let more = Math.ceil(cap / 4);
  for (const J of junctions) {
    const main = directions.find((d) => d.hub === J.at);
    if (!more) break;
    if (!main || J.inline || main.ceil === undefined) continue;
    const across_: XZ = [-main.n[1], main.n[0]];
    const arrive = [across_, flip(across_)].map((a) => ({ a, f: flow(net.locate(add(J.at, a, 6), -1, 2), 2), v: net.view(J.at, a, 10) })).filter((q) => q.f > 0 && q.v > 5).sort((p, q) => q.f + q.v / 4 - p.f - p.v / 4)[0];
    if (!arrive || keepClear.some((q) => dist(q, J.at) < 6) || !targets.some((t) => t.must && net.metres(t.field, J.c) > 6 && turnOf(net, t.field, J.c, flip(arrive.a), look(J.c)))) continue;
    const b = hang({ ...J, from: arrive.a }, main);
    if (b) { directions.push(b); hold(b); more--; }
    yield;
  }
  let extra = 0;
  for (const J of found.filter((q) => q.weight < 14 && q.arms.length >= 3)) {
    if (directions.length >= cap || extra >= 3) break;
    if (free(J.at, 1.5)) { if (place(J)) extra++; yield; }
  }

  const plated = new Set<number>();
  const order = plan.doors.filter((d) => d.b >= 0).map((d) => {
    const A = rooms[d.a], B = rooms[d.b];
    if (hall(B) && !hall(A)) return { d, r: A, side: d.b };
    if (hall(A) && !hall(B)) return { d, r: B, side: d.a };
    return null;
  }).filter((q): q is { d: Door; r: PRoom; side: number } => !!q).sort((a, b) => weightOf(b.r) - weightOf(a.r));
  for (const { d, r, side } of order) {
    if (plated.size >= (opts.few ? 60 : 150)) break;
    yield;
    if (signed.has(d)) { plated.add(r.i); continue; }
    if (plated.has(r.i) || marked.has(d) || isCore(r) || r.kind === 'reserved' || opts.skip?.(d) || authored(r) || d === r.faces?.door) continue;
    const { num, name } = parts(r), accent = accentAt(r.spot, r.i);
    if (r.kind === 'restroom' || (r.kind === 'bathroom' && !r.src.unit)) {
      const t = /\bwomen|ladies/i.test(r.src.name ?? '') && !/\bmen\b/i.test(r.src.name ?? '') ? 'Women' : /\bmen\b|men's/i.test(r.src.name ?? '') ? 'Men' : /gender|all.gender|unisex|family|single/i.test(r.src.name ?? '') ? 'All Gender' : 'Restroom';
      const okay = mark(besideDoor(d, side, 0.5, 0.62, 1.25) ?? overDoor(d, side, 1.2, 0.3), { kind: 'restroom', title: t, sub: num, accent: WET });
      mark(blade(d, side), { kind: 'restroom', title: '', sub: '', accent: WET, blade: true });
      if (okay) plated.add(r.i);
      continue;
    }
    const plate = fillPlate(plan, r);
    if (plate !== undefined) {
      plated.add(r.i);
      if (plate) mark(besideDoor(d, side, clamp(0.1 + plate.length * 0.07, 0.3, 0.42), 0.18, 1.45) ?? overDoor(d, side, 0.36, 0.18), { kind: 'room', title: plate, sub: '', accent: 0x3a3632, plain: true });
      continue;
    }
    if (!num && !name) continue;
    if (num && !name && (SLEEPS.has(r.kind) || (r.src.unit && (r.kind === 'living' || isCirculation(r.kind))))) {
      plated.add(r.i);
      mark(besideDoor(d, side, clamp(0.1 + num.length * 0.07, 0.3, 0.42), 0.18, 1.45), { kind: 'room', title: num, sub: '', accent: 0x3a3632, plain: true });
      continue;
    }
    if (['storage', 'mechanical'].includes(r.kind) && !num) continue;
    const owner = (L.name ?? '').split(' ')[0];
    const label = (num && owner.length > 2 && name.startsWith(`${owner} `) && WORTH[r.kind]! >= 6 ? name.slice(owner.length + 1) : name) || KINDS[r.kind].label;
    plated.add(r.i);
    const chief = places.findIndex((p) => p.r === r);
    const m = besideDoor(d, side, 0.66, 0.44, 1.3) ?? besideDoor(d, side, 0.5, 0.4, 1.32) ?? (glassyFront(d) ? besideDoor(d, side, 0.36, 0.36, 1.35) : null) ?? (d.w > 1.6 || WORTH[r.kind]! >= 6 ? overDoor(d, side, clamp(d.w, 1.4, 2.6), 0.34) : null);
    if (chief >= 0 || (d.w > 1.8 && name)) mark(overDoor(d, side, clamp(d.w + 0.4, 1.8, 3), 0.42), { kind: 'room', title: num || label, sub: num ? label : '', accent });
    mark(m, { kind: 'room', title: num || label, sub: num ? label : '', accent });
    if (num && num.length <= 5 && (!opts.few || chief >= 0)) { const c = outside(d, r.i); if (c >= 0 && onRoute(c)) mark(blade(d, side, 0.62, 0.34, 2.2), { kind: 'room', title: num, sub: '', accent, blade: true }); }
  }

  const dressed = (r: PRoom) => hall(r) && r.kind !== 'hall' && wings.list.length > 1;
  return { plan, layout: L, net, wings, targets, junctions, directions, marks, directory, links, dressed };
}
const SLEEPS = new Set<Kind>(['dorm', 'bedroom', 'apartment']);
function weightOf(r: PRoom) { return (r.kind === 'restroom' ? 1000 : 0) + (WORTH[r.kind] ?? 0) * 20 + Math.min(r.area, 200) / 10; }

function faceGap(plan: Plan, d: Door, side: number) {
  const n = into(d, side);
  for (const w of plan.rooms[side].walls) {
    if (w === d.wall || !w.gap || Math.abs(w.dx * d.wall.dx + w.dz * d.wall.dz) < 0.95) continue;
    const s = ((w.a[0] - d.at[0]) * n[0] + (w.a[1] - d.at[1]) * n[1]);
    if (s > 0.01 && s < d.gap + 0.3 && segDist(d.at[0], d.at[1], w.a, w.b).d < d.gap + 0.3) return s;
  }
  return 0;
}

function listing(plan: Plan, L: InteriorLayout, opts: WayOpts, here: { name: string; r: PRoom }[], wings: Wings): Listing[] {
  const rows: Listing[] = [];
  for (const w of wings.list.slice(0, 5)) {
    const nums = w.rooms.map((i) => (isCore(plan.rooms[i]) || hall(plan.rooms[i]) ? '' : parts(plan.rooms[i]).num)).filter((n) => /\d{2}/.test(n)).sort(byNum);
    const heart = /^centr/i.test(w.key), hub = heart ? w.rooms.map((i) => plan.rooms[i]).filter((r) => r.kind === 'lobby' && parts(r).name).sort((a, b) => b.area - a.area)[0] : undefined;
    const text = hub ? (/atrium/i.test(parts(hub).name) ? 'Atrium' : 'Main Lobby') : heart ? 'Center' : w.name;
    if (heart && !hub && nums.length < 2) continue;
    rows.push({ text, where: nums.length > 1 ? `${nums[0]}–${nums[nums.length - 1]}` : nums[0] ?? '', color: w.color, wing: true });
  }
  const cap = 8, lead = rows.length, own = L.floors.length > 1 ? Math.max(3, Math.floor((cap - lead) * 0.5)) : cap - lead;
  for (const p of here.slice(0, own)) { const n = parts(p.r).num; rows.push({ text: p.name, where: !n || p.name.includes(n) ? shortFloor(plan.floor) : n, color: wings.list[wings.of[p.r.i]]?.color }); }
  const names = new Set(rows.map((r) => r.text.toLowerCase()));
  const other = L.floors.flatMap((f, i) => {
    if (i === plan.index || fillShuts(plan, f)) return [];
    const list = f.rooms.filter((r) => r?.polygon?.[0]?.length > 2 && r.kind !== 'void').map((src) => ({ src, kind: normKind(src.kind, L.kind) })), many = counter(list);
    return list.map((q) => ({ f, i, d: destination(q.src, q.kind, polyArea(q.src.polygon), many, L, opts) })).filter((q) => q.d).sort((a, b) => b.d!.score - a.d!.score).slice(0, 2);
  }).sort((a, b) => b.d!.score - a.d!.score).filter((q) => !names.has(q.d!.name.toLowerCase()) && names.add(q.d!.name.toLowerCase())).slice(0, cap - rows.length).sort((a, b) => b.i - a.i);
  for (const q of other) rows.push({ text: q.d!.name, where: shortFloor(q.f) });
  return rows;
}
