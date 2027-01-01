import { allows } from '../peaceful.ts';
import { friendly, offered, running } from './missions.ts';
import { borrowCharge } from './borrow.ts';
import { theftProceeds } from './words.ts';

type Flags = Record<string, number | string | boolean>;
interface Purse { money: number; flags: Flags }
export interface Economy {
  earn(a: number, reason: string): void;
  pay?(a: number, reason: string): boolean;
  set?(k: string, v: number | string | boolean | undefined): void;
  bump?(k: string, by?: number): number;
}

type Inner = Economy & { change?(delta: number, reason: string): void };

const ITEM = /^(?:activities\.)?(?:item|inventory|inv|backpack|loot)\./;
const EARNED = 'activities.earned';
const STOLEN = /(?:^|[._])(?:stolen|shoplift\w*|pickpocket\w*|loot|looted|contraband|fenced)(?:[._]|$)/i;
const REFUND = /\b(?:refund\w*|reimburs\w*|money back|deposit|returned|rebate|cash ?back)\b/i;

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : v ? 1 : 0);
const guarded = (k: string) => k === EARNED || ITEM.test(k);

let open = 0;
export function lawfully<T>(f: () => T): T {
  open++;
  try { return f(); } finally { open--; }
}

const purses = new WeakMap<object, { armed: boolean }>();
const proxies = new WeakMap<object, Flags>(), raws = new WeakMap<object, Flags>();

export function keepPurse(s: Purse) {
  if (allows('theft') || purses.has(s) || !Object.isExtensible(s)) return;
  const g = { armed: false };
  purses.set(s, g);
  const shut = () => { if (!g.armed && !open) late?.(); return g.armed && !open && !allows('theft'); };
  const refuses = (k: string | symbol, was: unknown, v: unknown) => typeof k === 'string' && shut() && guarded(k) && count(v) > count(was);
  const wrap = (f: Flags): Flags => {
    if (!f || typeof f !== 'object' || raws.has(f)) return f;
    const had = proxies.get(f);
    if (had) return had;
    const p = new Proxy(f, {
      set(t, k, v) {
        if (refuses(k, Reflect.get(t, k), v)) return true;
        return Reflect.set(t, k, v);
      },
      defineProperty(t, k, d) {
        if (refuses(k, Reflect.get(t, k), d.value)) return true;
        return Reflect.defineProperty(t, k, d);
      },
    });
    proxies.set(f, p); raws.set(p, f);
    return p;
  };
  let money = s.money, flags = wrap(s.flags);
  Object.defineProperty(s, 'money', {
    configurable: false, enumerable: true, get: () => money,
    set: (v: number) => { if (shut() && (!(v <= money) || (v < money && !paying && driving()))) return; money = v; },
  });
  Object.defineProperty(s, 'flags', {
    configurable: false, enumerable: true, get: () => flags,
    set: (v: Flags) => {
      if (v === flags) return;
      if (shut() && v && typeof v === 'object') {
        const raw = raws.get(v) ?? v;
        for (const k of Object.keys(raw)) if (refuses(k, flags[k], raw[k])) {
          if (flags[k] === undefined) delete raw[k]; else raw[k] = flags[k];
        }
      }
      flags = wrap(v);
    },
  });
}

let late: (() => void) | null = null;
export const seekEconomy = (f: () => void) => { late = f; };

export function armPurse(s: Purse) {
  keepPurse(s);
  const g = purses.get(s);
  if (g) g.armed = true;
}

export function earningsRefused(reason: string): boolean {
  if (allows('theft') || REFUND.test(reason) || !theftProceeds(reason)) return false;
  return !friendly(offered(reason) ?? running());
}

let near = () => false, driving = () => false, paying = 0;
export const watchBorrowPurse = (n: () => boolean, d: () => boolean) => { near = n; driving = d; };
export const chargeWaived = (reason: string) => borrowCharge(reason, near()) && !friendly(running());

function lawfullyPaid<T>(f: () => T) { paying++; try { return f(); } finally { paying--; } }

const itemRefused = (k: string) => !allows('theft') && ITEM.test(k) && STOLEN.test(k) && !friendly(running());

const ecos = new WeakSet<object>();
export function keepEconomy(e: Economy, s?: Purse) {
  if (allows('theft')) return;
  if (!ecos.has(e)) {
    ecos.add(e);
    const wrap = <K extends keyof Inner>(k: K, f: (was: NonNullable<Inner[K]>) => Inner[K]) => {
      const was = (e as Inner)[k];
      if (typeof was !== 'function') return;
      let now = f(was as NonNullable<Inner[K]>);
      Object.defineProperty(e, k, { configurable: true, enumerable: true, get: () => now, set: (g: NonNullable<Inner[K]>) => { if (g !== now) now = f(g); } });
    };
    wrap('earn', (earn) => (a, reason) => { if (!earningsRefused(String(reason ?? ''))) lawfully(() => earn.call(e, a, reason)); });
    wrap('pay', (pay) => (a, reason) => chargeWaived(String(reason ?? '')) || lawfullyPaid(() => pay.call(e, a, reason)));
    wrap('change', (change) => (d, reason) => { if (d < 0 && chargeWaived(String(reason ?? ''))) return; if (d <= 0 || !earningsRefused(String(reason ?? ''))) lawfully(() => change.call(e, d, reason)); });
    wrap('set', (set) => (k, v) => { if (!itemRefused(k) || count(v) <= count(s?.flags[`activities.${k}`])) lawfully(() => set.call(e, k, v)); });
    wrap('bump', (bump) => (k, by) => (itemRefused(k) && (by ?? 1) > 0 ? count(s?.flags[`activities.${k}`]) : lawfully(() => bump.call(e, k, by))));
  }
  if (s && e.set) armPurse(s);
}

export function keepAccounts(a: (Economy & { eco?: Economy }) | { eco: Economy } | undefined, s: Purse | undefined) {
  const e = a?.eco ?? a;
  if (e && 'earn' in e) keepEconomy(e, s);
}
