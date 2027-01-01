import { peaceful } from '../../../core/peaceful.ts';
import { borrowOffer, borrowRefused } from '../../../core/peaceful-keys/borrow.ts';
import { noticeShown, promptShown, shownServices, watchKeys } from './block.ts';

type Acts = Parameters<typeof noticeShown>[1];
let acts: () => Acts = () => null;

export const watchActs = (read: () => Acts) => { acts = read; watchKeys(read); };
const LEVELS = /\b(cruiser is on the way|backup is rolling|trying to stop you|precinct is out|brought the helicopter)\b/i;
export const noticeFits = (text: string) => noticeShown(text, acts()) && !(peaceful() && LEVELS.test(text));
export const promptFits = (p: { action?: string; label?: string; item?: object }) => !borrowRefused(p.item as never, p.label ?? '') && borrowOffer(p.label ?? '', p.action) !== false && promptShown(p, acts());

const CALM = Object.freeze({ level: 0, searching: false, escape: 0, arrest: 0 });
const views = new WeakMap<object, object>();

export function overlayServices<T extends Parameters<typeof shownServices>[0]>(S: T): T {
  if (!peaceful()) return S;
  let v = views.get(S) as T | undefined;
  if (!v) { v = new Proxy(shownServices(S), { get: (t, k) => (k === 'police' ? CALM : Reflect.get(t, k)) }); views.set(S, v); }
  return v;
}
