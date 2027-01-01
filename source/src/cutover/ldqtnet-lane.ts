
import { inTransit } from '../core/seamless/lock.ts';
import type { Ctx } from '../core/types.ts';
import { NEARBY } from '../modules/homes/seamless/popfix-near.ts';
import { cut, type Any, type Lane } from './api.ts';
import { landing } from './build-bounds.ts';
import { beginTrip, tripLeft } from './ldq-trip.ts';
import { holdAtMost, holdFor, holdPacks, releaseTrip, tnetStats, tripClear, tripHolds } from './ldqtnet-hold.ts';
import { links } from './play-links.ts';

const FAR = 150, HOME = 60;
const HOMES = /home|estate|furn|interior|indoor|int_/i;

const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);

function neededAt(ctx: Ctx, x: number, z: number) {
  const dirs = new Set<string>();
  for (const o of ctx.scene.children as Any[]) {
    const h = o.detailOf;
    if (!h?.entry || !o.name?.startsWith('home:')) continue;
    const at = h.spec?.origin ?? [o.position.x, 0, o.position.z];
    const near = h.detail?.arrivesAt?.(x, z, HOME) || h.detail?.wantsAt?.(x, z) || Math.hypot(at[0] - x, at[2] - z) < HOME || h.away?.(x, z) < NEARBY.reach;
    if (!near) continue;
    for (const p of [h.entry.path, ...(h.entry.lods ?? []).map((l: Any) => l.path)]) if (p) dirs.add(dirOf(p));
  }
  if (!dirs.size) return () => false;
  const list = [...dirs];
  return (p: string) => HOMES.test(p) || list.some((d) => p.startsWith(d));
}

export const lane: Lane = {
  start(ctx) {
    if (ctx.config.capture) return;
    const E: Any = cut.engine;
    holdPacks(ctx.assets?.packed);
    cut.notes.ldqtnet = tnetStats;
    let to: [number, number] | null = null, turn = 0, watch: ReturnType<typeof setInterval> | undefined;
    const end = (why: string) => {
      clearInterval(watch); to = null; turn++;
      releaseTrip(why);
    };
    const inside = () => !!(ctx.services.interiors as Any)?.inside || !!(ctx.services.homes as Any)?.current;
    const hold = (x: number, z: number) => {
      beginTrip(x, z);
      holdFor(neededAt(ctx, x, z), tripLeft() ?? undefined);
      const t = turn;
      void tripClear().then(() => { if (t === turn) end('limit'); });
    };
    const begin = (x: number, z: number) => {
      const from = ctx.services.player?.position;
      if (!from || !Number.isFinite(x + z) || !(globalThis as Any).game?.ready) return;
      [x, z] = landing(x, z) ?? [x, z];
      if (Math.hypot(x - from.x, z - from.z) <= FAR) return;
      to = [x, z];
      const t = ++turn, t0 = performance.now(), locked = inTransit(ctx);
      if (!inside()) hold(x, z);
      clearInterval(watch);
      watch = setInterval(() => {
        if (t !== turn) return;
        if (!tripHolds() && !inside()) hold(x, z);
        if (ctx.chunks.settling || (ctx.services.player as Any).moving) return;
        if (locked ? !inTransit(ctx) : performance.now() - t0 > 4000) end('given up');
      }, 250);
    };
    const before = links.expectArrival;
    links.expectArrival = (find) => {
      try { const { at } = find(); begin(at[0], at[1]); } catch {   }
      before?.(find);
    };
    const hud: Any = ctx.services.hud, trip = hud?.trip;
    if (typeof trip === 'function') hud.trip = (t: Any) => {
      if (to && (t?.kind === 'home' || t?.kind === 'recover')) end('home');
      return trip.call(hud, t);
    };
    const settle = ctx.chunks.settle.bind(ctx.chunks);
    ctx.chunks.settle = (x = ctx.chunks.focus.x, z = ctx.chunks.focus.z, onProgress) => {
      if (to && (ctx.services.homes as Any)?.busy) end('home');
      if (to && Math.hypot(x - to[0], z - to[1]) < FAR && !tripHolds()) hold(to[0], to[1]);
      if (to && Math.hypot(x - to[0], z - to[1]) < FAR) beginTrip(to[0], to[1]);
      const p = settle(x, z, onProgress);
      if (to && Math.hypot(x - to[0], z - to[1]) < FAR) {
        clearInterval(watch);
        const left = tripLeft();
        if (left !== null) holdAtMost(left);
        const t = turn, done = () => { if (t === turn) end('arrived'); };
        p.then(done, done);
      }
      return p;
    };
    if (E?.settle) {
      const inner = E.settle.bind(E);
      E.settle = (x: number, z: number) => {
        const p = inner(x, z);
        if (to && Math.hypot(x - to[0], z - to[1]) < FAR) {
          const t = turn, done = () => { if (t === turn && tripHolds()) end('arrived'); };
          p.then(done, done);
        }
        return p;
      };
    }
  },
};
