import type { Ctx } from '../../../../core/types.ts';
import type { Actor } from '../../../pedestrians/api.ts';

export const AWAY = 45;

export interface Post {
  keeps(a: Actor): boolean;
  release(a: Actor): void;
  id(a: Actor): string;
}

interface Book { posts: Post[]; until: Map<string, number> }
const books = new WeakMap<Ctx, Book>();
const book = (ctx: Ctx) => { let b = books.get(ctx); if (!b) books.set(ctx, (b = { posts: [], until: new Map() })); return b; };

export function away(ctx: Ctx, id: string, watched?: () => boolean) {
  const u = books.get(ctx)?.until;
  if (!u?.size) return false;
  const t = u.get(id);
  if (t === undefined) return false;
  if (ctx.time < t || (watched && ctx.time < t + AWAY && watched())) return true;
  u.delete(id);
  return false;
}

export function watchHosts(ctx: Ctx, owner: object) {
  const hosts = owner as { live: Map<string, { a: { id: string }; who: Actor }>; offered(a: { id: string }): boolean };
  const { live } = hosts, offered = hosts.offered.bind(hosts);
  hosts.offered = (a) => !away(ctx, a.id) && offered(a);
  const find = (a: Actor) => { for (const l of live.values()) if (l.who === a) return l; return undefined; };
  book(ctx).posts.push({ keeps: (a) => !!find(a), id: (a) => find(a)?.a.id ?? '', release: (a) => { const l = find(a); if (l) live.delete(l.a.id); } });
}

export function watchStoryHost(ctx: Ctx, now: () => { id: string; spot: readonly [number, number] } | null, name: (id: string) => string | undefined, forget: () => void) {
  const keeps = (a: Actor) => { const w = now(); return !!w && !!a.ped?.name && a.ped.name === name(w.id) && Math.hypot(a.position.x - w.spot[0], a.position.z - w.spot[1]) < 15; };
  book(ctx).posts.push({ keeps, id: () => now()?.id ?? '', release: forget });
}

export function excuse(ctx: Ctx, a: Actor, send: () => boolean) {
  const b = books.get(ctx);
  const post = b?.posts.find((q) => q.keeps(a));
  if (!b || !post) return false;
  const id = post.id(a);
  if (!send()) return false;
  post.release(a);
  b.until.set(id, ctx.time + AWAY);
  return true;
}
