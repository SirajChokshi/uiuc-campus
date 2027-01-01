
import type { Building, Home, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { Arrivals, arrive } from '../../hud/arrival.ts';
import { holdLock } from '../../../core/seamless/lock.ts';
import { fineFor } from '../../police/wanted.ts';

const NEAR_HOME = 750;
const SAVING = 200;
const LOYAL = 100;
const CARE = /^(mckinley health center|carle foundation hospital( north building)?)$/i;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function billFor(money: number, wanted = 0) {
  if (!(money >= 20)) return wanted > 0 ? fineFor(wanted, money) : 0;
  const bill = Math.min(100, Math.max(10, Math.round((money * 0.1) / 5) * 5));
  return Math.max(bill, wanted > 0 ? fineFor(wanted, money) : 0);
}

export interface Clinic { name: string; at: XZ; building: Building }

export function clinics(ctx: Ctx): Clinic[] {
  const out: Clinic[] = [];
  for (const b of ctx.data.buildings ?? []) {
    if (!b.name || !CARE.test(b.name) || !b.polygon?.[0]?.length) continue;
    const ways = ctx.services.interiors?.waysIn?.(b.id), es = ways?.length ? ways : ctx.services.buildings?.entrances(b) ?? b.entrances ?? [];
    const e = (ways?.length ? es[0] : es.find((q) => q.main)) ?? es[0];
    if (e?.at) out.push({ name: b.name.replace(/ North Building$/i, ''), at: e.at, building: b });
  }
  return out;
}

interface Site { home: Home; door: { at: XZ } }
export interface Host<T extends Site> {
  ctx: Ctx; sites: T[]; last: T | null; current: T | null; dead: boolean; busy: boolean; ready: boolean;
  wait(s: number): Promise<void>; fade(to: number, s: number): Promise<void>;
  stand(): void; exitAll(): Promise<void>; advance(h: number): void; restore(): void;
}

const patients = new WeakMap<object, { chase(): number; wake(): void }>();
export function watchPatient(ctx: Ctx, wake: () => void) {
  let level = 0, ended = 0, at = -Infinity;
  ctx.events.on('police:level', (e) => { if (!e.level && level) { ended = level; at = ctx.time; } level = e.level; });
  patients.set(ctx, { wake, chase: () => level || (ctx.time - at < 0.5 ? ended : 0) });
}

export function refuge<T extends Site>(h: Pick<Host<T>, 'ctx' | 'sites' | 'last' | 'current'>, at: XZ): { home: T } | { clinic: Clinic } | null {
  if (h.current) return { home: h.current };
  const cost = (s: T) => gap(s.door.at, at) - (s === h.last ? LOYAL : 0);
  const home = [...h.sites].sort((a, b) => cost(a) - cost(b))[0];
  if (!home) return null;
  const far = gap(home.door.at, at);
  if (far > NEAR_HOME) {
    const clinic = clinics(h.ctx).sort((a, b) => gap(a.at, at) - gap(b.at, at))[0];
    if (clinic && gap(clinic.at, at) < far - SAVING) return { clinic };
  }
  return { home };
}

function charge(ctx: Ctx, bill: number, name: string) {
  const st = ctx.state, S = ctx.services, due = Math.min(bill, Math.floor(st.money));
  if (due > 0) {
    if (!S.activities?.pay(due, 'Medical bill')) { st.money -= due; ctx.events.emit('money:change', { delta: -due, total: st.money, reason: 'Medical bill' }); st.save(); }
  }
  S.hud?.banner('Back on your feet', due > 0 ? `${name} · $${due} medical bill` : name);
}

export function recovery<T extends Site>(h: Host<T>): T | null {
  const { ctx } = h, S = ctx.services, P = S.player;
  if (h.dead) return null;
  const to = refuge(h, [P.position.x, P.position.z]);
  if (!to) return null;
  const bill = billFor(ctx.state.money, Math.max(S.police?.level ?? 0, patients.get(ctx)?.chase() ?? 0));
  if ('home' in to) {
    const done = () => { off(); gone(); };
    const off = ctx.events.on('home:respawn', ({ home }) => { done(); charge(ctx, bill, home.name); });
    const gone = ctx.events.on('player:respawn', () => void h.wait(10).then(done));
    return to.home;
  }
  void treat(h, to.clinic, bill);
  return null;
}

async function treat<T extends Site>(h: Host<T>, c: Clinic, bill: number) {
  const { ctx } = h, S = ctx.services;
  h.dead = true;
  let free = () => {};
  try {
    h.stand();
    while (h.busy) await h.wait(0.2);
    h.busy = true;
    await h.wait(1.8);
    free = holdLock(ctx, 'respawn');
    if (h.ready) S.hud?.trip?.({ kind: 'recover', title: c.name, detail: c.building.address, to: c.at, icon: 'cross', color: '#e07a7a', arrives: S.env ? (S.env.time + 2) % 24 : undefined });
    await h.fade(1, 0.7);
    S.police?.clear();
    await h.exitAll();
    const A = new Arrivals(ctx);
    const out = (b: Building, live = false) => { const r = A.find({ at: c.at, building: b }, live); return { at: r.at, y: r.y, yaw: (r.yaw ?? 0) + Math.PI }; };
    await arrive(ctx, { arrival: out }, c.building);
    h.advance(2);
  } catch (e) { console.error('[player] recovery', e); }
  finally { h.busy = false; h.dead = false; free(); }
  patients.get(ctx)?.wake();
  h.restore();
  void h.fade(0, 1);
  charge(ctx, bill, c.name);
}
