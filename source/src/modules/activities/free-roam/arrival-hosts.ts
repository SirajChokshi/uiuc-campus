import type { XZ } from '../../../core/data.ts';
import { admits, admitsAt, arriving } from './arrival.ts';

const CHOSEN = 10;

interface World { services?: { player?: { position?: { x: number; z: number } }; activities?: { list?: readonly { id: string; at: XZ }[] } }; state?: { waypoint?: XZ | null } }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const key = (id: string) => `host:${id}`;
const isCasey = (name: string) => /^casey\b/i.test(name);

export function hostChosen(ctx: object, start: XZ, post: XZ = start) {
  const w = (ctx as World).state?.waypoint;
  return !!w && (gap(w, start) < CHOSEN || gap(w, post) < CHOSEN);
}

export function hostArrives(ctx: object, id: string, start: XZ, post: XZ = start, name = '') {
  if (!arriving(ctx) || isCasey(name)) return true;
  const { services, state } = ctx as World, w = state?.waypoint, p = services?.player?.position;
  const here: XZ = p ? [p.x, p.z] : start;
  const at = w && gap(w, start) < CHOSEN ? start : w && gap(w, post) < CHOSEN ? post : gap(here, start) < gap(here, post) ? start : post;
  return admitsAt(ctx, 'host', key(id), at);
}

export function hostStays(ctx: object, id: string) {
  if (arriving(ctx)) admits(ctx, 'host', key(id), 0);
}

const stories = new WeakMap<object, (id: string) => { at: XZ; host: XZ; name: string } | undefined>();

export function storyHosts(ctx: object, chapters: readonly { id: string; host?: string }[], bases: readonly { at?: XZ; host?: XZ }[], name: (host: string) => string | undefined) {
  stories.set(ctx, (id) => {
    const i = chapters.findIndex((c) => c.id === id), b = bases[i];
    if (!b?.at || !b.host) return undefined;
    const who = chapters[i].host ?? '';
    return { at: b.at, host: b.host, name: name(who) ?? who };
  });
}

export function storyHostArrives(ctx: object, id: string, name = '') {
  if (!arriving(ctx)) return true;
  const s = stories.get(ctx)?.(id);
  if (s) return hostArrives(ctx, id, s.at, s.host, s.name);
  const at = (ctx as World).services?.activities?.list?.find((a) => a.id === id)?.at;
  return !at || hostArrives(ctx, id, at, at, name);
}
