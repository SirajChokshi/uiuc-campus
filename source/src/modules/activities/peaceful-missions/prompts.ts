import type { Ctx } from '../../../core/types.ts';
import { borrowPrompt } from './borrow.ts';
import { over } from './over.ts';
import { allows } from '../../../core/peaceful.ts';
import { OFFER_WORDS } from './offers.ts';

interface Prompt { label: string | (() => string); action?: string; enabled?: () => boolean; run: () => void }
interface Row { label: string; detail?: string }
interface Mark { id: string; label: string }
interface Pack { kinds?: Record<string, unknown>; shop?(s: never, h: never): Row[] }
interface Where { interactions?: { add(p: never): () => void; items?: Set<Prompt> }; hud?: { addMarker?(m: never): () => void }; ctx?: Ctx }

const base = (name: string) => name.split(' · ')[0].trim().toLowerCase();
let removed: readonly { name?: string }[] = [], names: string[] = [], counted = -1, kept: () => readonly { name?: string }[] = () => [];
const seen = new Map<string, boolean>();

export function offerAllowed(text: string | undefined): boolean {
  if (allows('mission') || !text) return true;
  const all = removed;
  if (all.length !== counted) {
    counted = all.length; seen.clear();
    const own = kept().map((m) => base(m.name ?? ''));
    names = all.map((m) => base(m.name ?? '')).filter((n) => n.length >= 6 && !own.some((o) => o.includes(n)));
  }
  let ok = seen.get(text);
  if (ok !== undefined) return ok;
  const t = text.toLowerCase();
  ok = !names.some((n) => t.includes(n));
  if (ok) {
    const w = OFFER_WORDS.find((q) => q.verdict === 'friendly' && q.match.test(text)) ?? OFFER_WORDS.find((q) => q.match.test(text));
    ok = !w || w.verdict === 'friendly';
  }
  if (seen.size > 400) seen.clear();
  seen.set(text, ok);
  return ok;
}

const sealed = new WeakSet<object>();
let world: Ctx | undefined;
function seal(p: Prompt) {
  if (sealed.has(p)) return;
  sealed.add(p);
  const ok = () => {
    const l = typeof p.label === 'function' ? p.label() : p.label;
    return offerAllowed(l) || (p.action === 'vehicle' && !!world && borrowPrompt(world, l));
  };
  over<() => boolean>(p, 'enabled', (f) => () => (f()?.call(p) ?? true) && ok());
  over<() => void>(p, 'run', (f) => () => { if (ok()) f()?.call(p); });
}

export function guardPrompts(w: Where, gone: readonly { name?: string }[], open: () => readonly { name?: string }[]) {
  removed = gone; kept = open; counted = -1; world = w.ctx;
  const I = w.interactions;
  if (I && !sealed.has(I)) {
    sealed.add(I);
    for (const p of I.items ?? []) seal(p);
    const add = I.add.bind(I);
    I.add = (p: never) => { seal(p); return add(p); };
  }
  const H = w.hud;
  if (H?.addMarker && !sealed.has(H)) {
    sealed.add(H);
    const add = H.addMarker.bind(H);
    H.addMarker = (m: never) => (offerAllowed((m as Mark).label) ? add(m) : () => {});
  }
}

export const allowedRows = <T extends Row>(rows: T[]): T[] => (allows('mission') ? rows : rows.filter((r) => offerAllowed(r.label)));

export function guardPacks(packs: Pack[], gone: ReadonlySet<string>, kept: ReadonlySet<string>): Pack[] {
  return packs.filter((p) => {
    const kinds = Object.keys(p.kinds ?? {});
    if (kinds.length && kinds.some((k) => gone.has(k)) && !kinds.some((k) => kept.has(k))) return false;
    if (p.shop && !sealed.has(p)) {
      sealed.add(p);
      const shop = p.shop.bind(p);
      p.shop = (s, h) => allowedRows(shop(s, h));
    }
    return true;
  });
}
