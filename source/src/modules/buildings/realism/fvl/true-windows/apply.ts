import type { Building, Facade } from '../../../../../core/data.ts';
import type { Surf } from '../../../mesh.ts';
import { appliedTo } from '../../../fixes/blocks-fix.ts';
import { owned } from '../../../sites/_owned.ts';
import { MODE, TRIM, features, overlay, type Style, type StyleIn, type Win } from '../../../style.ts';
import { redress, chosenBy } from './dress.ts';
import { DRESS, FACTS } from './facts.ts';
import type { Kind, TrueLayout } from './layout.ts';

type F = Partial<Facade>;
type Zone = '' | 'ground' | 'top';
interface Fact { side: string; zone: Zone; was: string; want: string }

const STYLE: Record<string, string> = { punched: 'p', paired: 'd', grouped: 'g', sparse: 's', irregular: 'i', vertical: 'v', ribbon: 'r', storefront: 'f', arched: 'a', pointed: 'o', round: 'c' };
const ZONE: Record<string, Zone> = { '': '', g: 'ground', t: 'top' };
const KIND: Record<string, Kind> = { p: 'even', h: 'hung', s: 'slide', n: 'slide', t: 'high', l: 'low', u: 'uneven' };
const CHOSEN = ['muntins', 'windowStyle', 'groupSize'];

export const signature = (f: F) => `${STYLE[f.windowStyle ?? ''] ?? '?'}${f.groupSize && f.groupSize > 1 ? f.groupSize : ''}:${Array.isArray(f.muntins) ? `${f.muntins[0]}x${f.muntins[1]}` : '-'}`;

let table: Record<string, string> = FACTS, dresses: Record<string, string> = DRESS;
const parsed = new Map<string, Fact[]>();
export function useFacts(t: Record<string, string> = FACTS, d: Record<string, string> = t === FACTS ? DRESS : {}) { table = t; dresses = d; parsed.clear(); }
type Hear = (id: string, want: string, before: Win, after: Win) => void;
export const heard: { fn?: Hear; dress?: Hear } = {};

function factsOf(id: string, from = table): Fact[] | undefined {
  if (!Object.hasOwn(from, id)) return undefined;
  let list = parsed.get(from[id]);
  if (!list) parsed.set(from[id], (list = from[id].split(';').map((e) => {
    const [where, was, want] = e.split(' '), [side, z = ''] = where.split('.');
    return { side, zone: ZONE[z], was, want };
  })));
  return list;
}

function find(list: Fact[], side: string, zone: Zone, was: string): Fact | undefined {
  const own = list.find((x) => x.side === side && x.zone === zone && x.was === was);
  if (own) return own;
  const alike = list.filter((x) => x.side === side && x.was === was);
  return alike.length && alike.every((x) => x.want === alike[0].want) ? alike[0] : undefined;
}

function chosen(b: Building, body: F, sides: string[], zone: Zone, keys: string[]) {
  const done = b.provenance?.overridden;
  if (!Array.isArray(done) || !done.length) return false;
  for (const r of ['facade', ...sides.map((k) => `facade.sides.${k}`)]) {
    if (done.includes(r) || (r !== 'facade' && done.includes('facade.sides'))) return true;
    if (zone && done.includes(`${r}.${zone}`)) return true;
    if (keys.some((k) => done.includes(`${r}.${k}`) || (zone && done.includes(`${r}.${zone}.${k}`)))) return true;
  }
  if (body !== b.facade && done.includes('parts')) {
    for (const p of b.parts ?? []) {
      const own = p?.facade;
      if (!own || JSON.stringify(overlay(b.facade ?? {}, own)) !== JSON.stringify(body)) continue;
      for (const f of [own, ...sides.map((k) => own.sides?.[k])] as (F | undefined)[]) for (const g of [f, zone ? f?.[zone] : undefined]) if (g && keys.some((k) => (g as Record<string, unknown>)[k] !== undefined)) return true;
    }
  }
  return false;
}

const pair = (s: string | undefined): [number, number] | undefined => { const m = /^(\d+)x(\d+)$/.exec(s ?? ''); return m ? [+m[1], +m[2]] : undefined; };

export function reglaze(w: Win, want: string, f: F): boolean {
  const kind = KIND[want[0]], arg = want.slice(1);
  if (!kind || w.mulled || w.frameW < 0) return false;
  if (w.mode !== MODE.punched && !(w.mode === MODE.store && kind === 'high')) return false;
  if (kind !== 'high' && Array.isArray(f.surround) && f.surround.includes('transom')) return false;
  const light = w.group > 1 ? w.w / w.group - 0.24 : w.w;
  let cols = w.cols, rows = w.rows, bits = w.trimBits & ~(TRIM.transom | TRIM.rail), up: [number, number] = [1, 1], down: [number, number] = [1, 1];
  switch (kind) {
    case 'even':
      [cols, rows] = pair(arg) ?? [cols, rows];
      if (rows === 1 && w.trimBits & (TRIM.transom | TRIM.rail)) return false;
      break;
    case 'hung':
      [cols, rows] = pair(arg) ?? [cols, rows];
      if (rows % 2 || light > 2) return false;
      bits |= w.trimBits & TRIM.rail; break;
    case 'slide':
      if (light < 0.8 || light > 3.2 || (want[0] === 'n' && w.h > light * 1.25)) return false;
      cols = 2; rows = 1; break;
    case 'high':
      if (w.h < 1.2) return false;
      cols = +arg || cols; rows = 1; bits |= TRIM.transom; break;
    case 'low':
      if (w.h < 1.2) return false;
      cols = +arg || 1; rows = 2; up = down = [cols, 1]; break;
    case 'uneven': {
      const [a, b] = arg.split('/').map(pair);
      if (!a || !b) return false;
      up = a; down = b; cols = Math.max(a[0], b[0]); rows = a[1] + b[1]; bits |= w.trimBits & TRIM.rail; break;
    }
    default: { const never: never = kind; return never; }
  }
  const L: TrueLayout = { kind, cols, rows, group: w.group, seed: w.seed, up, down };
  w.cols = cols; w.rows = rows; w.trimBits = bits; w.barred = true; w.verified = L;
  return true;
}

const from = new WeakMap<F, { body: F; o: F }>();
export function noteSide(f: F, body: F, o: F): F { from.set(f, { body, o }); return f; }

export function trueWindows(i: StyleIn, st: Style): Style {
  if (i.zone || i.shopOnly) return st;
  const { b, f } = i, list = factsOf(b.id), dress = factsOf(b.id, dresses);
  if ((!list && !dress) || !b.provenance || b.provenance.status === 'fixture' || owned(b.id) || appliedTo(b)) return st;
  const src = from.get(f), body = src?.body ?? f, o = src?.o;
  let sides: string[] = [];
  if (o) {
    const main = b.facade ?? {};
    const own = body === main ? main.sides : (b.parts ?? []).map((p) => p?.facade?.sides).find((x) => x && Object.values(x).includes(o)) ?? main.sides;
    const all = Object.entries((own ?? {}) as Record<string, F>);
    const twin = JSON.stringify(o);
    sides = all.filter(([, x]) => x === o || JSON.stringify(x) === twin).map(([k]) => k);
    if (!sides.length) return st;
  }
  const keys = o && (o.windowStyle || o.muntins || o.ground?.windowStyle) ? sides : ['*'];
  const wantOf = (l: Fact[] | undefined, zone: Zone, was: string) => {
    const want = l && find(l, keys[0], zone, was)?.want;
    return want && want !== '-' && keys.every((k) => find(l!, k, zone, was)?.want === want) ? want : undefined;
  };
  const one = (w: Win | undefined, zone: Zone, wall: Surf) => {
    if (!w?.mode) return;
    const z = zone ? f[zone] : f;
    if (!z) return;
    const eff = zone ? overlay({ ...f }, z) : f, was = signature(eff);
    const want = wantOf(list, zone, was);
    if (want && !chosen(b, body, sides, zone, want[0] === 't' ? [...CHOSEN, 'surround'] : CHOSEN)) {
      const before = heard.fn && { ...w };
      if (reglaze(w, want, eff) && before) heard.fn!(b.id, want, before, w);
    }
    const fit = wantOf(dress, zone, was)?.split(',').filter((t) => !chosen(b, body, sides, zone, chosenBy(t).filter((k) => k !== 'features' || t[0] === '+' || [...features(eff.features)].some((x) => /^(?:lintel|keystone|surround|shutters)$/.test(x))))).join(',');
    if (fit) {
      const before = heard.dress && { ...w };
      if (redress(w, fit, wall) && before) heard.dress!(b.id, fit, before, w);
    }
  };
  one(st.win, '', st.wall);
  if (st.ground) one(st.ground.win, 'ground', st.ground.wall);
  if (st.top) one(st.top.win, 'top', st.top.wall);
  return st;
}
