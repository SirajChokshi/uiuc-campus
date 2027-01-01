import type { TransitRoute, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Trip } from '../../hud/api.ts';
import type { LiveBus } from '../fleet.ts';
import { normColor, textOn, type Pattern } from '../network.ts';
import { pose, type Path } from '../path.ts';
import { rideTime, type Arrival } from '../sim.ts';

type Rider = Pick<LiveBus, 'toCall' | 'trip' | 'pattern'>;

export function stretch(path: Path, s0: number, len: number): XZ[] {
  const n = Math.max(1, Math.min(400, Math.ceil(len / 8))), q = pose(), out: XZ[] = [];
  for (let i = 0; i <= n; i++) {
    const s = s0 + (len * i) / n;
    path.at(path.loop ? s : Math.max(0, Math.min(path.length, s)), q);
    out.push([q.x, q.z]);
  }
  return out;
}

const call = (p: Pattern, i: number) => ({ name: p.calls[i].stop.data.name, at: p.calls[i].stop.data.at });

function base(r: TransitRoute, p: Pattern): Pick<Trip, 'line' | 'kicker' | 'icon'> {
  const name = r.name && r.name !== r.shortName ? `${r.name} · ` : '';
  return { line: { short: r.shortName, color: normColor(r.color, '#6fa8dc'), text: textOn(r) }, kicker: `${name}${p.headsign.replace(/^(?:(?:[A-Z]|N\/A)\s+)?to\s+/i, 'To ')}`, icon: 'bus' };
}

function later(ctx: Ctx, sec: number) {
  const env = ctx.services.env;
  return env ? (env.timeScale > 0 ? (env.time + Math.min(1, (sec * env.timeScale) / 7200)) % 24 : env.time) : undefined;
}

export function skipTrip(ctx: Ctx, b: Rider, ahead: number[], n: number): Trip | null {
  try {
    const p = b.pattern, i = ahead[n], len = Math.max(0, b.toCall(i)), sec = rideTime(b.trip, i), path = stretch(p.path, b.trip.s, len);
    const prev = b.trip.dwelling ? b.trip.i : p.path.loop ? (b.trip.i - 1 + p.calls.length) % p.calls.length : b.trip.i - 1;
    return {
      ...base(p.route, p), kind: 'bus', title: call(p, i).name, from: path[0], to: path[path.length - 1], path,
      fromName: prev >= 0 ? call(p, prev).name : undefined, stops: ahead.slice(0, n).map((k) => call(p, k)),
      minutes: Math.max(1, Math.round(sec / 60)), arrives: later(ctx, sec), done: n ? 'Arrived' : 'Arriving now',
    };
  } catch { return null; }
}

export function onwardTrip(p: Pattern): Trip | null {
  try {
    const last = Math.min(p.calls.length - 1, 6);
    if (last < 1) return null;
    const a = call(p, 0), z = call(p, last);
    return {
      ...base(p.route, p), kind: 'wait', kicker: 'Turning around', title: p.headsign.replace(/^(?:(?:[A-Z]|N\/A)\s+)?to\s+/i, '') || p.headsign, detail: `Staying on board at ${a.name}`,
      from: a.at, fromName: a.name, to: z.at, path: stretch(p.path, p.calls[0].s, p.calls[last].s - p.calls[0].s),
      stops: p.calls.slice(1, last).map((_, k) => call(p, k + 1)), done: 'Doors closing', place: z.name,
    };
  } catch { return null; }
}

export function waitTrip(ctx: Ctx, a: Arrival): Trip | null {
  try {
    const p = a.pattern, L = p.path.length, end = p.calls[a.i], here = call(p, a.i), n = p.calls.length;
    let idx: number[] = [];
    for (let k = 3; k > 0; k--) if (a.i - k >= 0 || (p.path.loop && k < n)) idx.push((a.i - k + n) % n);
    let len = idx.length ? end.s - p.calls[idx[0]].s : 0;
    if (p.path.loop && len < 0) len += L;
    if (len < 150) { len = p.path.loop ? 500 : Math.min(500, end.s); idx = []; }
    if (len < 60) return null;
    const path = stretch(p.path, end.s - len, len), r = p.route, timed = Number.isFinite(a.eta);
    return {
      ...base(r, p), kind: 'wait', title: here.name, detail: `Waiting for the ${r.name && r.name !== r.shortName ? `${r.shortName} ${r.name}` : r.shortName}`,
      from: path[0], to: path[path.length - 1], path, stops: idx.slice(1).map((k) => call(p, k)),
      minutes: timed ? a.eta / 60 : undefined, arrives: later(ctx, timed ? Math.max(0, a.eta - 16) : 0),
    };
  } catch { return null; }
}
