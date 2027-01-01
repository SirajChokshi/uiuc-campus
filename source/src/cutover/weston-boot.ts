import type { Any } from './api.ts';
import { prepareBoot } from './weston-boot-home.ts';
import type { Known } from './weston-known.ts';
import { charge, payable, type Pay } from './weston-pay.ts';




export const BESIDE = 25;
export const HOLD = 8000, MODEL = 2500, TURN = 40;
const BATCH = 250_000, MOST = 3_500_000;
const LOOKS = 4, SAMPLED = 1500;
const BODY = 400_000;
const FLIGHT = 8;

const nap = (ms: number) => new Promise<void>((ok) => { setTimeout(ok, ms); });
const within = (p: Promise<unknown>, ms: number) => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([Promise.resolve(p).catch(() => {}), new Promise<void>((ok) => { t = setTimeout(ok, Math.max(0, ms)); })]).finally(() => clearTimeout(t));
};

export interface BootParts {
  ctx: Any; env: Any; pay: Pay; known: Known;
  inbind(): Any;
  ahead(): Any;
  trigger(home: Any): void;
  extra?(home: Any, homes: readonly Any[], x: number, z: number): void;
  flight(): number;
}

export const homesIn = (scene: Any): Any[] => scene.children.map((o: Any) => o.detailOf).filter((e: Any) => e?.entrances);

export function beside(homes: readonly Any[], x: number, z: number) {
  let best: { home: Any; x: number; z: number; d: number } | null = null;
  for (const home of homes) {
    if (home.here || home.hifiModel === false) continue;
    for (const e of home.entrances) { const d = Math.hypot(e.at[0] - x, e.at[1] - z); if (d <= BESIDE && (!best || d < best.d)) best = { home, x: e.at[0], z: e.at[1], d }; }
  }
  return best;
}

export const bootStats = () => ({ bootMs: 0, bootK: 0, bootLeftK: 0, bootModel: 0 });

export async function beforePlay(W: BootParts, S = bootStats(), hold = HOLD) {
  const { ctx, env, known, pay } = W, P = env.ahead, pl = ctx.services.player, r = ctx.renderer;
  if (!P || typeof P.ready !== 'function' || !pl || env.within || pl.vehicle) return S;
  const homes = homesIn(ctx.scene), at = beside(homes, pl.position.x, pl.position.z);
  if (!at) return S;
  const t0 = performance.now(), until = t0 + hold, left = () => until - performance.now(), home = at.home;
  try {
    const A = W.ahead();
    if (!A) return S;
    known.join(A);
    const load = prepareBoot(home);
    P.ready();
    const I = W.inbind(), rig = env.indoor, q = I?.q;
    if (!payable(q) || !rig?.ahead?.view) return S;
    const B = q.B, dev = r.backend.device;
    pay.guessed = known.pipes(home.entry?.id);
    const mine = () => {
      const free = (B.owed as Any[]).filter((o) => !o.home && !q.peer?.known(o.p)), home = pay.owed(q) as Any[];
      return [...free.filter((o) => o.ib === 0), ...home.filter((o) => !o.westonLater), ...free.filter((o) => o.ib > 0 && o.ib <= 2 && !o.kind), ...home.filter((o) => o.westonLater)];
    };
    let building = true, spent = 0;
    const paying = (async () => {
      while (left() > 0 && !B.off) {
        if (B.busy) { await nap(10); continue; }
        const list = mine();
        if (!list.length) { if (!building && !B.flight?.size) return; await nap(10); continue; }
        const batch: Any[] = [];
        let chars = 0;
        for (const o of list) if (!batch.length || chars + o.chars <= BATCH) { batch.push(o); chars += o.chars; }
        if (spent + chars > MOST) return;
        spent += chars;
        for (const o of batch) charge(q, o);
        if (!B.send(batch)) return;
        B.busy = true;
        await within(dev.queue.onSubmittedWorkDone(), left());
        B.busy = false;
        q.stats.boundK += chars / 1000;
        S.bootK = Math.round(spent / 1000);
      }
    })();
    try {
      while (left() > 0 && !rig.prepare(true, TURN)) await nap(0);
      if (rig.ahead.over && P.stage === 3) P.stage = 4;
      if (load) await within(load, Math.min(left(), MODEL - (performance.now() - t0)));
      S.bootModel = home.model ? 1 : 0;
      if (home.model) W.trigger(home);
      I.joined ||= !!I.join?.();
      const F = I.folk;
      let folk = !!F && Array.isArray(F.todo) && (F.begun || !!F.begin?.());
      const sure = () => { const i = F.todo.findIndex((j: Any) => j.m && !j.seen && !j.kept && (j.into || j.order <= 2)); if (i > 0) F.todo.unshift(...F.todo.splice(i, 1)); return i >= 0; };
      if (folk) {
        F.showBody?.();
        if (F.body && I.roomed === false && typeof q.widen === 'function') { I.roomed = true; q.widen(BODY); }
      }
      let more = !!W.extra, looks = 0;
      const sampled = performance.now() + SAMPLED;
      while (left() > 0) {
        const t = performance.now();
        let worked = false;
        const j = known.next();
        if (j) {
          worked = true;
          if (W.flight() < FLIGHT && !known.advance(j, TURN)) break;
        }
        if (folk && (!worked || performance.now() - t < TURN)) {
          F.showBody?.();
          if ((folk = sure())) { const n = F.todo.length; F.next = 0; F.tick(true, true); if (F.todo.length >= n) folk = false; else worked = true; }
        } else if (!folk && !worked && F?.begun && looks < LOOKS && performance.now() < sampled + 1500) {
          const i = F.todo.findIndex((j: Any) => j.seen || (j.end && !j.m));
          if (i >= 0) {
            if (i > 0) F.todo.unshift(...F.todo.splice(i, 1));
            const n = F.built, m = F.todo.length; F.next = 0; F.tick(true, true); looks = F.todo.length >= m ? LOOKS : looks + (F.built - n); worked = true;
          } else if (F.fetching > 0 && performance.now() < sampled) { await nap(20); continue; }
        }
        if (!worked && more) { more = false; W.extra!(home, homes, at.x, at.z); continue; }
        if (!worked) break;
        await nap(W.flight() >= FLIGHT ? 8 : 0);
      }
    } finally { building = false; }
    await paying;
    let rest = 0;
    for (const o of mine()) rest += o.chars;
    S.bootLeftK = Math.round(rest / 1000);
    if (rig.ahead.over) rig.sleep();
  } catch (e) { console.warn('[weston] could not prepare the home beside the start', e); }
  S.bootMs = Math.round(performance.now() - t0);
  return S;
}
