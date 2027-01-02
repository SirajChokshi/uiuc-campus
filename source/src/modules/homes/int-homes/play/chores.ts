import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character } from '../../../characters/api.ts';
import { yawForward } from '../../../../core/geo.ts';
import { watches } from '../../arrival.ts';
import { toWorld2, type Frame2 } from '../../fit.ts';
import type { P3 } from '../../meta.ts';
import { leanBack, seatedAt } from '../seat/clear.ts';

export const COOK = 'home_cook' as Anim, WATCH = 'home_tv' as Anim;

export function recordedLength(ctx: Ctx, clip: Anim) {
  const length = ctx.services.characters?.clipInfo?.(clip)?.duration ?? 0;
  return length && ctx.assets.find('animations').some((a) => { const c = a.extra?.clips; return !!c && typeof c === 'object' && clip in c; }) ? length : 0;
}

interface Spot { act: string; x: number; z: number; target: P3; yaw?: number; room?: string }
interface Set { estate?: unknown; f: Frame2; y: number; spots?: Spot[]; watching?: Spot; channel?: number; off?: (() => void)[] }
interface Host { ctx: Ctx; busy: boolean; dead: boolean; unit: Set | null }
interface Watcher { ch: Character; seat: Spot; since: number; until: number; channel: number }

const MOST = 60;
const watchers = new WeakMap<Host, Watcher>(), hooked = new WeakSet<Set>();

function seatUnder(u: Set, x: number, y: number, z: number) {
  return u.spots?.find((s) => {
    if (s.act !== 'sit' || Math.abs(u.y + s.target[1] - y) > 1.2) return false;
    const [x0, , z0] = seatedAt(s), [sx, sz] = toWorld2(u.f, x0, z0);
    const [dx, dz] = yawForward(u.f.yaw + (s.yaw ?? 0)), back = leanBack(s);
    return Math.hypot(sx - x, sz - z) < 0.05 || (back > 0 && Math.hypot(sx - dx * back - x, sz - dz * back - z) < 0.05);
  });
}

function stop(w: Watcher, dead: boolean) {
  if (w.until && !dead) w.ch.oneShot?.(null);
  w.until = 0;
}

export function watchTV(h: Host) {
  const { ctx } = h, u = h.unit, pl = ctx.services.player, ch = pl?.character;
  let w = watchers.get(h);
  const seated = !!u?.estate && !h.busy && !h.dead && !pl.dead && pl.mode === 'locked' && !!ch?.oneShot && !!ch.object;
  if (!seated && !w) return;
  const o = ch?.object?.position, seat = seated && o ? seatUnder(u!, o.x, o.y, o.z) : undefined;
  if (w && (w.ch !== ch || w.seat !== seat)) { stop(w, !!pl.dead); watchers.delete(h); w = undefined; }
  if (!seat) return;
  const info = (a: Anim) => ctx.services.characters?.clipInfo?.(a)?.duration ?? 0;
  if (!w) watchers.set(h, (w = { ch, seat, since: ctx.time + info('sit_down' as Anim), until: 0, channel: -1 }));
  if (!hooked.has(u!)) {
    hooked.add(u!);
    u!.off?.push(() => { const q = watchers.get(h); if (q) { stop(q, !!pl.dead); watchers.delete(h); } });
  }
  const tv = u!.watching, channel = u!.channel ?? -1;
  if (!tv || channel < 0 || !watches(seat, tv)) { stop(w, false); return; }
  if (ctx.time < w.since || (ctx.time < w.until && w.channel === channel)) return;
  const length = recordedLength(ctx, WATCH);
  if (!length) { w.since = Infinity; return; }
  const hold = length * Math.max(1, Math.floor(MOST / length));
  w.channel = channel;
  if (ch.oneShot?.(WATCH, { seconds: hold, upper: false })) w.until = ctx.time + hold - 0.05;
  else { w.until = 0; w.since = ctx.time + 0.5; }
}

export function poseWatcher(h: Host) {
  const w = watchers.get(h);
  if (!w?.until) return;
  const back = leanBack(w.seat);
  if (!back) return;
  const o = w.ch.object, [dx, dz] = yawForward(o.rotation.y);
  o.position.x -= dx * back; o.position.z -= dz * back;
}
