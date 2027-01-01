
import { ahead as walkAhead } from '../core/hillclimb/walkin-ahead-host.ts';
import { portalsFor } from '../core/portals.ts';
import { onLeaving, sideAt, sideAway, sideBusy, sideFrame, sideGate, sideLanded, sideLeaving, sideMapping, sideRush, sideSpace, sideStats, sideWalked } from '../core/seamless/ldqtside-hold.ts';
import type { Ctx } from '../core/types.ts';
import { covered } from '../core/warmup.ts';
import { cut, type Any, type Lane } from './api.ts';
import { doorLane } from './door.ts';
import { doorlightLane } from './doorlight.ts';
import { homeHooks } from './inbind-hooks.ts';

const WALK = 0.8;

let ctx: Ctx | null = null, at: { x: number; z: number } | null = null, owed = false, unseen = false;
const gated = new WeakSet<object>(), bound = new WeakSet<object>();

const indoors = () => {
  const S: Any = ctx!.services, I = S.interiors;
  return !!(I?.inside || I?.transit || I?.fading || I?.moving || S.homes?.busy || S.homes?.current || S.env?.within || S.env?.indoors || portalsFor(ctx!).state.crossing);
};

function gate(o: Any, m: string, k: Parameters<typeof sideGate>[2], free = indoors) {
  if (!o || typeof o[m] !== 'function') return;
  const key = o[m];
  if (gated.has(key)) return;
  sideGate(o, m, k, free);
  gated.add(o[m]);
}

function attach(c: Ctx) {
  const S: Any = c.services, I = S.interiors, env = S.env, G = globalThis as Any;
  gate(env?.ahead, 'tick', 'indoor');
  bind();
  gate(homeHooks.ahead?.(), 'tick', 'homes');
  gate(doorlightLane, 'tick', 'indoor');
  gate(doorLane, 'tick', 'doors');
  gate(walkAhead.host, 'tick', 'doors');
  gate(walkAhead.host, 'idle', 'doors');
  gate(I?.walkIn, 'update', 'doors');
  gate(I, 'warm', 'doors');
  gate(I, 'stream', 'doors');
  gate(I?.stock, 'update', 'indoor');
  gate(S.homes?.shaders, 'update', 'homes');
  gate(S.homes?.early, 'update', 'homes');
  gate(env?.host?.shared?.infeat?.people, 'tick', 'indoor');
}

function bind() {
  const B = (ctx!.services.env as Any)?.ahead?.rig?.ahead?.binds;
  if (!B || typeof B.tick !== 'function' || bound.has(B)) return;
  bound.add(B);
  sideSpace(B, 'tick', () => (B.busy ? 1 : 0) + (B.stats?.bound ?? 0) * 2, indoors);
  gate(B, 'tick', 'indoor');
}

function drop() {
  const S: Any = ctx!.services, I = S.interiors, G = globalThis as Any;
  if ((owed = indoors())) return;
  unseen = true;
  if (I?.ahead) { I.ahead.drop = true; I.fore?.stop?.(); I.ahead = null; void I.lib?.use?.([]); sideStats.dropped++; }
  const D = G.__inbind?.doors;
  if (D) { D.door = D.room = D.toward = null; D.aim = undefined; D.expects = false; D.q?.forget?.(); sideStats.dropped++; }
  if (G.__inbind) G.__inbind.look = 0;
}

function dropDoors() {
  unseen = false;
  const W = (ctx!.services as Any).interiors?.walkIn;
  if (W && !indoors() && !W.resting && !W.busy && typeof W.ride === 'function') { W.ride(true); sideStats.dropped++; }
}

export const lane: Lane = {
  start(c) {
    if (c.config.capture || c.config.params.get('perf') === 'manual') return;
    ctx = c;
    cut.notes.ldqtside = sideStats;
    sideMapping(() => attach(c), indoors);
    onLeaving(() => { at = null; attach(c); drop(); });
    c.events.on('player:teleport', (p) => { sideLanded(p.x, p.z); if (owed && !sideLeaving()) { owed = false, unseen = false; if (indoors()) sideRush(); } });
    c.events.on('portal:start', () => { if (!sideAway()) sideRush(); });
    c.events.on('interior:enter', () => { if (!sideAway()) sideRush(); });
  },
  lateUpdate() {
    if (!ctx) return;
    if (sideAway()) { const p = ctx.services.player.position; sideAt(p.x, p.z); if (owed) drop(); }
    if (unseen && (!sideAway() || covered())) dropDoors();
    if (!sideAway() && sideWalked.pending()) {
      const p = ctx.services.player.position;
      at ??= { x: p.x, z: p.z };
      if (indoors() || ctx.input.pressed('interact')) sideRush();
      else if (Math.hypot(p.x - at.x, p.z - at.z) > WALK) sideWalked.now();
    }
    if (sideBusy() && !sideAway() && ctx.services.homes?.busy) sideRush();
    if (sideBusy()) bind();
    sideFrame();
  },
};
