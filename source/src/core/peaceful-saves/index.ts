
import type { XZ } from '../data.ts';
import { allows } from '../peaceful.ts';
import { lawfully } from '../peaceful-theft/ledger.ts';
import { isModeKey, isRec, stripMode, type Rec } from './mode.ts';
import { addParkRule, isParkedFlag, isTempFlag, isTempName, type Flag, type SaveRule } from './rules.ts';

export { clearTemp, clearWhen, type SaveRule } from './rules.ts';
export { settingsText, stripMode } from './mode.ts';

export type Flags = Record<string, Flag>;
interface Holder { flags: Flags; money: number; waypoint: XZ | null; health: number; stamina: number }

const ASIDE = 'aside.';
const KEPT = ['money', 'waypoint', 'flags', 'position', 'interior'];
const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);
const START = 250;

interface Lot { flags: Map<string, Flag>; shared: Set<string>; order: string[] }
const lots = new WeakMap<object, Lot>();
const live = new Set<WeakRef<Holder>>();
const sharedKeys = new Set<string>();

const lotOf = (s: object): Lot => {
  let l = lots.get(s);
  if (!l) lots.set(s, (l = { flags: new Map(), shared: new Set(), order: [] }));
  return l;
};

export const calms = () => !allows('police') || !allows('fight') || !allows('harm') || !allows('theft') || !allows('mission');

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function moneyOf(v: unknown) {
  if (num(v)) return v;
  if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  return START;
}

export const waypointOf = (v: unknown): XZ | null => (Array.isArray(v) && num(v[0]) && num(v[1]) ? [v[0], v[1]] : null);

function cleanFlags(v: unknown): Flags {
  const out: Flags = {};
  if (!isRec(v)) return out;
  for (const k of Object.keys(v)) {
    const f = v[k] as Flag;
    if (UNSAFE.has(k) || isModeKey(k) || f === null || f === undefined || (typeof f === 'number' && !num(f))) continue;
    if (isTempFlag(k.startsWith(ASIDE) ? k.slice(ASIDE.length) : k, f)) continue;
    out[k] = f;
  }
  return out;
}

export function readSave(raw: unknown): { save: Rec; changed: boolean } {
  const had = isRec(raw) ? stripMode(raw) : false;
  if (!calms()) {
    if (!isRec(raw)) return { save: raw as Rec, changed: false };
    if (isRec(raw.flags)) settleAside(raw.flags as Flags);
    return { save: raw, changed: had };
  }
  if (!isRec(raw)) return { save: {}, changed: false };
  const save: Rec = {};
  if ('money' in raw) save.money = moneyOf(raw.money);
  if ('waypoint' in raw) save.waypoint = waypointOf(raw.waypoint);
  if ('flags' in raw) save.flags = cleanFlags(raw.flags);
  if ('position' in raw) save.position = raw.position;
  if ('interior' in raw) save.interior = raw.interior;
  const changed = had || Object.keys(raw).some((k) => !KEPT.includes(k)) || JSON.stringify(raw.flags) !== JSON.stringify(save.flags) ||
    JSON.stringify(raw.money) !== JSON.stringify(save.money) || JSON.stringify(raw.waypoint) !== JSON.stringify(save.waypoint);
  return { save, changed };
}

function settleAside(flags: Flags) {
  for (const k of Object.keys(flags)) {
    if (!k.startsWith(ASIDE)) continue;
    const key = k.slice(ASIDE.length);
    if (flags[key] !== undefined) continue;
    flags[key] = flags[k];
    delete flags[k];
  }
}

function parkKnown(s: Holder) {
  const lot = lotOf(s);
  for (const k of Object.keys(s.flags)) {
    if (!k.startsWith(ASIDE)) continue;
    const key = k.slice(ASIDE.length);
    lot.flags.set(key, s.flags[k]);
    lot.shared.add(key);
    delete s.flags[k];
  }
  for (const k of Object.keys(s.flags)) {
    const v = s.flags[k];
    if (lot.flags.has(k) || !isParkedFlag(k, v) || isTempFlag(k, v)) continue;
    lot.flags.set(k, v);
    if (sharedKeys.has(k)) lot.shared.add(k);
    delete s.flags[k];
  }
}

export function settle(s: Holder) {
  forget(s);
  if (!calms()) {
    if (isRec(s.flags)) settleAside(s.flags);
    return;
  }
  const lot = lotOf(s);
  lot.order = [...new Set(Object.keys(s.flags).map((k) => (k.startsWith(ASIDE) ? k.slice(ASIDE.length) : k)))];
  parkKnown(s);
  for (const r of live) if (!r.deref()) live.delete(r);
  live.add(new WeakRef(s));
}

function forget(s: object) {
  lots.delete(s);
  for (const r of live) { const h = r.deref(); if (!h || h === s) live.delete(r); }
}

export function parkWhen(rule: SaveRule, shared = false) {
  const off = addParkRule(shared ? (k, v) => { const w = rule(k, v); if (w) sharedKeys.add(k); return w; } : rule);
  if (calms()) for (const r of live) { const s = r.deref(); if (s) parkKnown(s); }
  return off;
}

export function park(s: Holder, key: string, { shared = false }: { shared?: boolean } = {}) {
  if (!calms() || !isRec(s.flags)) return false;
  const v = s.flags[key], lot = lotOf(s);
  if (v === undefined || lot.flags.has(key)) return false;
  if (isModeKey(key) || isTempFlag(key, v)) { delete s.flags[key]; return false; }
  lot.flags.set(key, v);
  if (shared) lot.shared.add(key);
  if (!lot.order.includes(key)) lot.order.push(key);
  delete s.flags[key];
  return true;
}

export const parked = (s: object, key: string) => lots.get(s)?.flags.get(key);
export const parkedFlags = (s: object): Flags => Object.fromEntries(lots.get(s)?.flags ?? []);
export const hasParked = (s: object) => !!lots.get(s)?.flags.size;

export function flagsToSave(s: Holder): Flags {
  if (!calms()) {
    if (!isRec(s.flags)) return s.flags;
    stripMode(s.flags);
    settleAside(s.flags);
    return s.flags;
  }
  const flags = s.flags;
  if (!isRec(flags)) s.flags = {};
  else {
    stripMode(flags);
    for (const k of Object.keys(flags)) if (UNSAFE.has(k) || isTempFlag(k, flags[k])) delete flags[k];
  }
  const lot = lotOf(s);
  const out: Flags = {};
  const put = (k: string) => {
    const kept = lot.flags.get(k), now = s.flags[k];
    if (kept === undefined) { if (now !== undefined) out[k] = now; }
    else if (now !== undefined && lot.shared.has(k)) { out[k] = now; out[ASIDE + k] = kept; }
    else out[k] = kept;
  };
  for (const k of lot.order) put(k);
  for (const k of Object.keys(s.flags)) put(k);
  for (const k of lot.flags.keys()) put(k);
  stripMode(out);
  return out;
}

export function takeProgress(s: Holder, p: { money: number; waypoint: XZ | null; flags: Flags }) {
  stripMode(p);
  if (!calms()) { Object.assign(s, p); settle(s); return; }
  lawfully(() => {
    s.money = moneyOf(p.money);
    s.waypoint = waypointOf(p.waypoint);
    s.flags = cleanFlags(p.flags);
    settle(s);
  });
}

export function progressOf(s: Holder) {
  const flags = flagsToSave(s);
  return calms() ? { money: moneyOf(s.money), waypoint: waypointOf(s.waypoint), flags } : { money: s.money, waypoint: s.waypoint, flags };
}

export function clearLive(s: Holder) {
  const r = s as unknown as Rec;
  for (const k of Object.keys(r)) {
    if (isModeKey(k)) delete r[k];
    else if (!KEPT.includes(k) && k !== 'health' && k !== 'stamina' && isTempName(k)) delete r[k];
  }
  if (isRec(s.flags)) {
    stripMode(s.flags);
    for (const k of Object.keys(s.flags)) if (isTempFlag(k, s.flags[k])) delete s.flags[k];
  }
}
