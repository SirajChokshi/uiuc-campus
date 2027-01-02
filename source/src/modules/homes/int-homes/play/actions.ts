
import type { V3 } from '../../../../core/physics.ts';
import type { Character } from '../../../characters/api.ts';
import { noteFixture } from '../../../characters/firstperson/hold/link.ts';
import { COOK, recordedLength } from './chores.ts';
import { fixtureOf, stanceOf, viewOf, type Fixture } from './fixture.ts';
import { putPan, stationOf, type Station } from './pan.ts';
import { crowded } from './scenes.ts';
import { showerWater } from './shower.ts';
import { offerPart, type Host, type Part, type StageSpot, type StageUnit } from './stage.ts';

type Body = Character & { grab?(point: V3 | (() => V3 | null) | null, hands?: 'left' | 'right' | 'both'): void };

export function actOut(h: Host, u: StageUnit, sp: StageSpot) {
  const W = (h as Host & { W?(u: StageUnit, x: number, y: number, z: number): V3 }).W;
  if (W && sp.target) noteFixture(sp.act, W.call(h, u, ...sp.target), h.ctx.time);
  if (sp.act === 'cook') offerPart(h, u, () => cook(h, u, sp));
  else if (sp.act === 'shower') showerWater(h, u, sp);
}

let stirring: { h: Host; f: Fixture; at: number; to: Station } | null = null;

export function stirredAt(h: Host, f: Fixture) {
  const s = stirring; stirring = null;
  return s && s.h === h && s.f === f && s.at === h.ctx.time ? s.to : null;
}

function stirAt(h: Host, f: Fixture) {
  const pl = h.ctx.services.player, ch = pl?.character;
  if (!ch?.object || !ch.oneShot || pl.dead || !pl.cameraShot || pl.cameraShotActive || !recordedLength(h.ctx, COOK)) return null;
  const from = f.L(pl.position);
  const to = Math.hypot(from[0], from[2]) > 3.5 ? null : stationOf(f);
  return to && !crowded(h.ctx, f.W(to.x, 0, to.z), to.view.from, to.view.at) ? to : null;
}

const SKIP = 0.6, WATCH_FOR = 1.8;

function stir(h: Host, u: StageUnit, f: Fixture, to: Station): Part {
  stirring = { h, f, at: h.ctx.time, to };
  const pl = h.ctx.services.player, ch = pl.character, o = ch.object, at = f.W(to.x, 0, to.z), yaw = to.yaw + f.turn;
  let begun = false, clear = () => {};
  return {
    lead: WATCH_FOR, view: to.view, acts: true,
    start() { clear = putPan(h.ctx, u.group, h.ctx.services.homes?.lampsOn ?? u.lampsOn, f.W(...to.pan), yaw); },
    tick(_dt, _t, dark) {
      if (dark) return false;
      if (!begun) { begun = true; ch.oneShot?.(null); ch.oneShot?.(COOK, { seconds: 6, upper: false }); ch.update(SKIP); }
      return true;
    },
    pose() { o.position.set(at.x, at.y, at.z); o.rotation.y = yaw; },
    covered() {
      clear();
      o.position.set(pl.position.x, pl.position.y, pl.position.z); o.rotation.y = pl.yaw;
      if (!pl.dead) { ch.oneShot?.(null); ch.play('idle'); }
    },
  };
}

function cook(h: Host, u: StageUnit, sp: StageSpot): Part | null {
  const pl = h.ctx.services.player, ch = pl?.character as Body | undefined;
  if (!u.estate || !ch?.object || pl.dead || !pl.cameraShot || pl.cameraShotActive) return null;
  const f = fixtureOf(u.estate, sp), from = f.L(pl.position);
  if (Math.hypot(from[0], from[2]) > 3.5) return null;
  const station = stirAt(h, f);
  if (station) return stir(h, u, f, station);
  const to = stanceOf(f), view = to && viewOf(f);
  if (!to || !view) return null;
  const o = ch.object, at = f.W(to.x, 0, to.z);
  let begun = false;
  return {
    lead: 1.3, view, acts: true,
    start() {
      const t0 = h.ctx.time, mx = to.x + (to.look[0] - to.x) * 0.8, mz = to.z + (to.look[2] - to.z) * 0.8;
      ch.grab?.(() => { const a = (h.ctx.time - t0) * 9; return f.W(mx + Math.cos(a) * 0.06, to.look[1] + 0.12, mz + Math.sin(a) * 0.06); }, 'right');
    },
    tick(_dt, _t, dark) {
      if (dark) return false;
      if (!begun) { begun = true; ch.oneShot?.(null); ch.lookAt?.(f.W(...to.look)); ch.play('interact'); }
      return true;
    },
    pose() { o.position.set(at.x, at.y, at.z); o.rotation.y = to.yaw + f.turn; },
    covered() {
      ch.lookAt?.(null); ch.grab?.(null);
      o.position.set(pl.position.x, pl.position.y, pl.position.z); o.rotation.y = pl.yaw;
      if (!pl.dead) { ch.oneShot?.(null); ch.play('idle'); }
    },
  };
}
