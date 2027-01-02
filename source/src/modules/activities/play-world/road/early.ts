import { missionAllowed } from '../../peaceful-missions/index.ts';
import type { XZ } from '../../../../core/data.ts';
import { hushed } from '../../free-roam/arrival.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Env, Kind } from '../../packs/encounters/common.ts';
import { kerbAhead, kerbNear, type Kerb } from '../../packs/encounters/layout.ts';
import type { Pacer } from '../../packs/encounters/pacing.ts';
import { Stage } from '../../packs/encounters/stage.ts';
import { middle } from '../area.ts';
import { shelve, shelved } from '../stranded/early.ts';
import { encounterAllowed } from '../../peaceful-encounters/rules.ts';
import { ahead, earlyOf, inWorld, know, noticed, Scene, type Early } from './scene.ts';

const KINDS = ['stranded', 'lift'];
const chosen = new WeakSet<Kerb>();
const LEAD = { car: 14, foot: 25 };

export function kerbFor(e: Env, usual: () => Kerb | null): Kerb | null {
  const q = earlyOf(e);
  if (!q) return usual();
  for (let i = 0; i < 4; i++) {
    const k = e.mode === 'car' ? kerbAhead(e, q.min, q.max) : kerbNear(e, q.min, q.max);
    if (k && q.ok(k.park)) { chosen.add(k); return k; }
  }
  return null;
}

export function nudge(k: Kerb, park: XZ): Kerb { const q = { ...k, park }; if (chosen.has(k)) chosen.add(q); return q; }

interface Prep { next: number; skip: boolean; cycle: unknown }
const preps = new WeakMap<object, Prep>();

function coming(sc: { spot: XZ }, at: XZ, yaw: number, car: boolean) {
  const d = dist(at, sc.spot);
  return car ? d > 50 && d < 210 && ahead(at, yaw, sc.spot) > 0.7 : d < 95;
}

export function prepare(host: PackHost, pacer: Pacer, kinds: readonly Kind<any>[], env: () => Env | null, dt: number, forced = '') {
  if (!forced && hushed(host.ctx)) { pacer.wait = Math.max(pacer.wait, 1); return; }
  kinds = kinds.filter((k) => missionAllowed(`encounters-${k.id}`));
  if (forced && !missionAllowed(`encounters-${forced}`)) forced = '';
  if (!inWorld(host.ctx)) return;
  know(host);
  let P = preps.get(host);
  if (!P) preps.set(host, (P = { next: 0, skip: false, cycle: null }));
  if (P.cycle !== pacer.recent) { P.cycle = pacer.recent; P.skip = false; P.next = 0; }
  if ((P.next -= dt) > 0) return;
  P.next = 1;
  const car = !!host.car && host.car.size.z > 3, me = host.here, yaw = host.car?.yaw ?? host.ctx.services.player.cameraYaw;
  for (const sc of Scene.resting(host.sites, 'stranded')) {
    if (!sc.memo.retry) continue;
    const d = dist(me, sc.spot);
    if (d > 60) sc.memo.left = true;
    else if (sc.memo.left && !sc.memo.asked && !car && d < 50 && sc.waited > 20) { sc.memo.asked = true; pacer.wait = Math.min(pacer.wait, 0); pacer.travelled = Math.max(pacer.travelled, pacer.need); }
  }
  const had = Scene.waiting(host.sites) ?? shelved(host.sites);
  if (had) {
    const d = dist(me, had.spot), was = !!had.memo.car;
    if (was !== car || had.waited > 90 || (car ? d < 40 || ahead(me, yaw, had.spot) < 0.3 || d > 400 : d > 170)) { had.forgo(); P.next = 3; }
    else if (car && d < 150 && pacer.wait > 0 && pacer.wait < LEAD.car) pacer.wait = 0;
    return;
  }
  if (P.skip || pacer.wait > (car ? LEAD.car : LEAD.foot) || pacer.travelled < pacer.need * 0.5) return;
  if (forced && !KINDS.includes(forced)) return;
  const e = env();
  if (!e || (car && e.speed < 4)) return;
  if (!forced && Scene.resting(host.sites, 'stranded').some((s) => dist(me, middle(s.opts.area)) < 120)) return;
  const order = forced ? [forced] : pacer.order(kinds.map((k) => ({ id: k.id, weight: k.weight(e), played: host.completions(`encounters-${k.id}`) })));
  const id = order.find((k) => forced || k !== pacer.recent[0]);
  if (!id) return;
  if (!KINDS.includes(id)) { P.skip = true; return; }
  const kind = kinds.find((k) => k.id === id)!;
  if (!kind || !encounterAllowed(kind)) return;
  const far = car ? Math.min(320, Math.max(240, e.speed * (Math.max(0, pacer.wait) + 10))) : 0;
  const ok = (p: XZ) => (car ? dist(me, p) > 230 || !noticed(host, p, 3) : !noticed(host, p, 3));
  const q: Env & Early = { ...e, early: car ? { min: far - 40, max: far + 30, ok } : { min: 60, max: 100, ok } };
  P.next = 4;
  let l: { k: Kerb } | null = null;
  try { l = kind.layout(q); } catch (err) { console.warn(`[encounters] ${id}`, err); }
  if (!l) return;
  if (!chosen.has(l.k)) { P.skip = true; return; }
  const st = new Stage(host);
  let offer = null;
  try { offer = kind.stage(l, st, q); } catch (err) { console.warn(`[encounters] ${id}`, err); }
  if (offer && shelve(st, car)) return;
  const sc = Scene.of(st);
  if (!offer || !sc) { if (sc) sc.close(); else st.clear(); return; }
  sc.memo.car = car;
  for (const p of st.people) { p.face = null; if (id === 'lift') p.play('idle'); }
  sc.shelve(car ? l.k.park : l.k.walk);
}

export function prepared(host: PackHost, e: Env): string | null {
  const back = e.mode !== 'car' && Scene.resting(host.sites, 'stranded').find((s) => s.memo.retry && s.memo.asked && dist(e.at, s.spot) < 80);
  if (back) { back.memo.retry = false; back.memo.retried = true; return 'stranded'; }
  const sc = Scene.waiting(host.sites) ?? shelved(host.sites);
  if (!sc) return null;
  if (!encounterAllowed(sc.kind)) { sc.forgo(); return null; }
  const car = e.mode === 'car';
  if (!!sc.memo.car !== car) return null;
  if (coming(sc, e.at, e.yaw, car)) return sc.kind;
  return car && sc.waited < 30 ? 'wait' : null;
}
