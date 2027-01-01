import { allows } from '../peaceful.ts';
import { friendly, offered, running, type Mission } from './missions.ts';
import { theftInPlay, theftWords } from './words.ts';
import { readFrom, sharedRun } from './copies.ts';

export interface Deed {
  label: string | (() => string);
  theft?: boolean | (() => boolean);
  play?: boolean;
  mission?: string | Mission | (() => string | Mission | null | undefined);
}
interface Prompt extends Deed { enabled?: () => boolean; run?: () => void }

const OFFER = /^(?:Start|Replay|Retry|Next|Again): /;

const labelOf = (d: Deed) => String((typeof d.label === 'function' ? d.label() : d.label) ?? '');
const missionOf = (d: Deed, l: string) => (typeof d.mission === 'function' ? d.mission() : d.mission) ?? offered(l) ?? (d.play ? running() : undefined);

export function isTheft(d: Deed): boolean {
  const t = typeof d.theft === 'function' ? d.theft() : d.theft;
  if (t !== undefined) return t;
  const l = labelOf(d), ok = friendly(missionOf(d, l));
  if (ok !== undefined) return !ok && theftWords(l);
  return d.play || OFFER.test(l) ? theftInPlay(l) : theftWords(l);
}

export const theftRefused = (d: Deed): boolean => !allows('theft') && isTheft(d);

let refused: (d: Deed) => boolean = theftRefused;
export function widenGuard(f: (d: Deed) => boolean) { refused = f; }

const friendlyStep = (d: Deed) => {
  const l = labelOf(d), m = missionOf(d, l);
  return friendly(m) ?? (!!d.play || !!m);
};
let stepping = 0;
export const inFriendlyStep = () => stepping > 0;

export const theftBlocked = (d: Deed): boolean => refused(d);

export function commitTheft<T>(act: () => T): T | undefined {
  return allows('theft') ? act() : undefined;
}

const guarded = new WeakSet<Deed>();

const origins = new WeakMap<() => void, () => void>();
export const runOf = (i: { run: () => void }) => origins.get(i.run) ?? i.run;

const enablers = new WeakMap<() => boolean, () => (() => boolean) | undefined>();

type Mark = () => boolean | undefined;
const unmarked = new WeakMap<Mark, Deed['theft']>();

function markFriendly(i: Prompt & { action?: string }) {
  const was = Object.getOwnPropertyDescriptor(i, 'theft');
  if (was?.configurable === false || was?.get || was?.set) return;
  const plain = (t: Deed['theft']) => (typeof t === 'function' && unmarked.has(t) ? unmarked.get(t) : t);
  let mark = plain(i.theft);
  const now: Mark = () => {
    const t = typeof mark === 'function' ? mark() : mark;
    if (t !== undefined) return t;
    return i.action !== 'vehicle' && friendly(missionOf(i, labelOf(i))) === true ? false : undefined;
  };
  unmarked.set(now, mark);
  Object.defineProperty(i, 'theft', {
    configurable: true, enumerable: true, get: () => now,
    set: (t: Deed['theft']) => { if ((t as Mark) === now) return; mark = plain(t); unmarked.set(now, mark); },
  });
}

export function guardTheft(i: Prompt): void {
  if (allows('theft') || guarded.has(i) || !Object.isExtensible(i)) return;
  const enabled = Object.getOwnPropertyDescriptor(i, 'enabled'), run = Object.getOwnPropertyDescriptor(i, 'run');
  if (enabled?.configurable === false || run?.configurable === false) return;
  guarded.add(i);
  markFriendly(i);
  const plain = (f: (() => boolean) | undefined) => { const o = f && enablers.get(f); return o ? o() : f; };
  const guard = (may: () => (() => boolean) | undefined) => {
    const allowed = () => { const f = may(); return (!f || f.call(i)) && !theftBlocked(i); };
    enablers.set(allowed, may);
    return allowed;
  };
  const first = enabled?.get ? undefined : plain(i.enabled);
  let allowed = guard(enabled?.get ? () => plain(enabled.get!.call(i)) : () => first);
  Object.defineProperty(i, 'enabled', {
    configurable: true, enumerable: true, get: () => allowed,
    set: (f: (() => boolean) | undefined) => {
      if (f === allowed) return;
      if (enabled?.set) { enabled.set.call(i, f); return; }
      const may = plain(f);
      allowed = guard(() => may);
    },
  });
  const bare = (f: (() => void) | undefined) => f && runOf({ run: f });
  const share = (f: () => void) => sharedRun(f, i, wrap(i, f), (g) => { origins.set(g, f); });
  let act = bare(i.run), go = act && share(act);
  const follow = (f: (() => void) | undefined) => { if (f !== act) { act = f; go = f && share(f); } };
  Object.defineProperty(i, 'run', {
    configurable: true, enumerable: true,
    get: () => { if (run?.get) follow(bare(run.get.call(i))); if (act) readFrom(act, i); return go; },
    set: (f: () => void) => { if (f === go) return; if (run?.set) run.set.call(i, f); else follow(bare(f)); },
  });
}

function wrap(i: Prompt, act: () => void): () => void {
  const go = function (this: unknown, ...x: unknown[]) {
    if (theftBlocked(i)) return;
    if (!friendlyStep(i)) return (act as (...x: unknown[]) => void).apply(this ?? i, x);
    stepping++;
    try { return (act as (...x: unknown[]) => void).apply(this ?? i, x); } finally { stepping--; }
  };
  origins.set(go, act);
  return go;
}

export function lawfulRows<T extends Prompt>(rows: T[], play = false): T[] {
  if (allows('theft')) return rows;
  const out: T[] = [];
  for (const r of rows) {
    if (play && Object.isExtensible(r)) r.play ??= true;
    if (Object.isExtensible(r) && !guarded.has(r)) markFriendly(r);
    if (theftBlocked(r)) continue;
    guardTheft(r);
    out.push(r);
  }
  return out;
}
