import { maySay } from '../../audio/peaceful-audio/lines.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import { makeWayForOfficers } from '../../police/njam/makeway.ts';
import { spokenBy } from '../people-pdata9/persona.ts';
import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import '../../activities/api.ts';
import { claimTurn, waits } from '../../activities/nhome/turns.ts';
import { renameSaved } from '../../activities/cabby-words/saved.ts';
import '../../audio/api.ts';
import '../../hud/api.ts';
import '../../signage/api.ts';
import { watchSkater } from '../bugactors/skater.ts';
import '../../transit/api.ts';
import { storyRunning } from '../../activities/play-story/quiet.ts';
import { watchChases } from '../../police/njam/onlookers.ts';
import type { Agent } from '../agent.ts';
import { offerCallers } from '../npolice/callers.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { partForChases } from '../../police/njam/parting.ts';
import type { Reaction } from '../api.ts';
import { inTransit } from '../../../core/seamless/lock.ts';
import type { Sim } from '../sim.ts';
import { watchRecorded } from '../ncarin2/struck.ts';
import { learnClips } from './anims.ts';
import { connectParley } from '../ntrap/parley.ts';
import { watchBreakIns } from '../njack/witness.ts';
import { watchFights } from '../nride/ringside.ts';
import type { Tip } from './host.ts';
import { REACH } from './spirit.ts';
import { chatStage } from '../nreact/chat.ts';
import { whoIs } from './talk.ts';
import { watchFalls } from '../ncol3/aid.ts';

const NOTABLE = new Set<Reaction>(['bump', 'shove', 'startle', 'fight', 'intervene', 'talk', 'report', 'panic', 'cower', 'film', 'confront', 'invite', 'cheer']);

const NOWHERE = { x: 1e9, y: 0, z: 1e9 };

function mimic(ctx: Ctx, anim: Anim, seconds: number) {
  const p = ctx.services.player;
  if (p.mode === 'foot' && !p.dead && Math.hypot(p.velocity.x, p.velocity.z) < 2.5) p.character?.oneShot?.(anim, { upper: true, seconds });
}

const stunting = ({ handling: h }: Vehicle) => !!h && ((h.drift ?? 0) > 0.6 || (h.airTime ?? 0) > 0.5);

export function connect(ctx: Ctx, sim: Sim) {
  const crowd = sim.crowd, ev = ctx.events, S = ctx.services;
  crowd.rng = ctx.rng('pedestrians.reactions');
  renameSaved(ctx.state?.flags, 'pedestrians.memory');
  partForChases(ctx, sim);
  crowd.budget = ctx.config.quality === 'low' ? 0.6 : ctx.config.quality === 'medium' ? 0.85 : 1;
  watchRecorded(ctx); learnClips(S.characters);
  watchBreakIns(ctx, crowd);
  const stage = chatStage(ctx, crowd);
  watchFights(ctx, crowd);
  crowd.street.stunting = stunting;
  crowd.out = {
    strike(a, damage) {
      if (!peacefulStarts()) return false;
      const p = S.player;
      if (p.mode !== 'foot' || p.dead || inTransit(ctx)) return false;
      if (damage && ctx.state.health < 30) return false;
      S.audio?.play(damage ? 'punch' : 'impact_soft', { at: { ...a.position, y: a.position.y + 1.2 }, volume: 0.7 });
      ctx.input.rumble?.(damage ? 0.45 : 0.3, damage ? 140 : 110);
      if (damage) p.damage(damage, 'fight');
      else { p.shake(0.25); p.character?.impact?.(a.position, 0.7); }
      return true;
    },
    jolt(k) {
      S.player.shake(k * 0.6);
      ctx.input.rumble?.(k + 0.1, 90);
      S.audio?.play('impact_soft', { at: { x: S.player.position.x, y: S.player.position.y + 1.2, z: S.player.position.z }, volume: 0.25 + k });
    },
    caption(a, who, text, hello) {
      text = spokenBy(a, text);
      const { x, y, z } = a.position, sub = !!S.hud && !S.activities?.active;
      if (!stage(a, hello) && hello) mimic(ctx, 'wave', 1.1);
      if (hello) { ctx.input.rumble?.(0.1, 50); }
      if (sub) S.hud.subtitle(who, text, Math.max(3, 1.5 + text.length * 0.065));
      ev.emit('ped:say', { text, x, y: y + (a.grounded ? 1.15 : a.anim === 'sit' ? 1.5 : 1.95), z, ped: a, name: sub ? undefined : who, kind: 'greet', gender: a.gender, voice: a.voice });
    },
    shout(a, text, kind) {
      if (!maySay(text, kind)) return;
      text = spokenBy(a, text);
      const { x, y, z } = a.position;
      if (S.hud && !S.activities?.active) S.hud.subtitle(whoIs(a), text, 2.6);
      ev.emit('ped:say', { text, x, y: y + 1.95, z, ped: a, kind, gender: a.gender, voice: a.voice });
    },
    reacted(a, reaction) { if (NOTABLE.has(reaction)) ev.emit('ped:react', { ped: a, reaction, x: a.position.x, y: a.position.y, z: a.position.z }); },
    guiding: () => !!ctx.state.waypoint || !!S.activities?.active,
    guide(t) {
      ctx.state.waypoint = [t.at[0], t.at[1]];
      ctx.state.flags['hud.waypoint'] = t.name;
      S.hud?.toast(`Waypoint set: ${t.name}`);
      S.audio?.play('waypoint', { volume: 0.7 });
      ctx.input.rumble?.(0.15, 80);
    },
    food: (x, z) => {
      if (!S.activities?.shops?.length) return undefined;
      const out: Tip[] = [];
      for (const s of S.activities.shops) {
        if (Math.abs(s.at[0] - x) > 500 || Math.abs(s.at[1] - z) > 500) continue;
        if (!/^(bar|grocery|convenience|pharmacy|clinic|books|apparel|sports|electronics|gym|salon|general)$/.test(s.kind) && (!S.signage?.get(s.id) || S.signage.isOpen(s.id))) out.push({ name: s.name, at: s.at });
      }
      return out;
    },
    happenings() {
      const A = S.activities, out: Tip[] = [];
      if (!A || A.active) return out;
      for (const t of A.list) if (!t.done && !t.dynamic && t.at && !/intro|collect|discovery/.test(t.kind)) out.push({ name: t.name, at: t.at, kind: t.kind });
      for (const d of A.discoveries ?? []) if (!d.found && d.available && d.at) out.push({ name: d.name, at: d.at, kind: 'discovery' });
      return out;
    },
  };

  ev.on('vehicle:wrecked', ({ vehicle: v }) => crowd.trouble.crash(v.position.x, v.position.z, v.position.y, 25, true));
  ev.on('vehicle:fall', (e) => { if (!e.up) crowd.street.spill(e.vehicle.position.x, e.vehicle.position.y, e.vehicle.position.z); });
  ev.on('transit:depart', (e) => { if (e.bus?.vehicle) crowd.riders.depart(e.bus.vehicle); });
  watchChases(ctx, sim);
  ev.on('env:lightning', (e) => crowd.living.thunder(e.x, e.z, e.distance));
  ev.on('player:teleport', () => crowd.talk.end());
  ev.on('interior:enter', () => crowd.talk.end());
  watchSkater(ctx, crowd);
  crowd.out.fame = () => S.activities?.reputation?.level ?? 1;
  crowd.out.thank = (why) => { S.activities?.addReputation?.(5, why); ctx.input.rumble?.(0.2, 120); };
  crowd.out.sound = (a, name) => { const p = a?.position ?? S.player.position; S.audio?.play(name, { at: { x: p.x, y: p.y + 1.5, z: p.z }, volume: name === 'clap' ? 1 : 0.3 }); };
  crowd.out.gesture = (_a, anim, t) => mimic(ctx, anim, t);
  crowd.out.invite = () => S.player.mode === 'foot' && !S.activities?.active && !waits(ctx, 'crowd') && !ctx.interactions.active.some((q) => q.action === 'interact' && (q.item.priority ?? 0) > -1);
  ev.on('activity:result', (e) => { if (e.activity.kind !== 'intro') crowd.spirit.applaud(); });
  ev.on('activity:checkpoint', (e) => { if (/race|dash/.test(e.activity.kind) && e.index > 0) crowd.spirit.cheerOn(); });
  makeWayForOfficers(ctx, sim);
  for (const kind of ['chant', 'highFive', 'photo'] as const) ctx.interactions.add({
    label: () => crowd.spirit.open?.prompt ?? '',
    at: () => crowd.spirit.open?.a.position ?? NOWHERE,
    radius: REACH[kind], priority: -1,
    enabled: () => crowd.spirit.open?.kind === kind && S.player.mode === 'foot' && (claimTurn(ctx, 'crowd'), true),
    run: () => crowd.spirit.accept(),
  });
  offerCallers(ctx, sim);
  crowd.out.chasing = () => S.police?.pursuing ?? sim.wanted > 0;
  crowd.out.light = (v) => { const r = S.vehicles?.ride; return r?.vehicle === v ? r.kind !== 'moped' : v.kind === 'bike' || v.kind === 'scooter'; };
  crowd.out.busy = () => !!S.activities?.active;
  connectParley(ctx, crowd);
  watchFalls(ctx, crowd);
}

export const promptFor = (sim: Sim, a: Agent | null) => sim.crowd.talk.prompt ?? (a?.name ? `Talk to ${a.name}` : 'Say hi');

export function approachable(sim: Sim, a: Agent) {
  const c = sim.crowd, f = sim.focus;
  if (storyRunning()) return false;
  if (a.reaction) return c.talk.open(a);
  if (a.state === 'idle' || a.state === 'sit' || a.state === 'chat' || a.state === 'phone' || a.state === 'wait') return true;
  if (a.state !== 'walk' || sim.wanted > 0 || (a.group && a.group.leader !== a) || Math.hypot(f.vx, f.vz) > 0.5) return false;
  const dx = a.position.x - f.x, dz = a.position.z - f.z, d = Math.hypot(dx, dz) || 1;
  return (dx * f.fx + dz * f.fz) / d > 0.75;
}
