import { Vector3 } from 'three';
import type { Ctx } from '../../../core/types.ts';
import type { PropHit, PropMaterial } from '../../propphys/api.ts';
import type { Car } from '../vehicle.ts';
import { isStreetLamp, lampToll } from '../../propphys/nport1/streetlamp.ts';
import { clamp } from './boxes.ts';

export interface Toll { at: number; share: number; loss: number }
const HARD: Record<PropMaterial, number> = { metal: 1, stone: 1.3, wood: 0.65, glass: 0.5, plastic: 0.3, rubber: 0.2 };
const ONE = 0.06, ONE_LOSS = 1.9, PLOUGH = 0.1, PLOUGH_LOSS = 2.6, REGAIN = 0.025, REGAIN_LOSS = 0.15;
const FLOOR = 40;

export type Blow = Pick<PropHit, 'mass' | 'striker' | 'speed' | 'absorbed' | 'material' | 'outcome' | 'again'>;

export function plough(toll: Toll, now: number, M: number, tough: number, h: Blow) {
  const passed = Math.max(0, now - toll.at);
  toll.share = Math.max(0, toll.share - passed * REGAIN); toll.loss = Math.max(0, toll.loss - passed * REGAIN_LOSS); toll.at = now;
  const v = Math.max(0, h.speed), m = clamp(h.mass, 0, 400);
  const after = Math.sqrt(Math.max(0, v * v - (2 * Math.max(0, h.absorbed)) / M));
  const given = (h.outcome === 'bend' || h.outcome === 'tip' ? 0.7 : h.outcome === 'shove' ? 1 : 1.15) * (h.again ? 0.4 : 1);
  const want = v > 0 ? 1 - (after / v) * (1 - (given * m) / (m + M)) : 0;
  const left = clamp(1 - toll.share / PLOUGH, 0, 1);
  const share = Math.max(0, Math.min(ONE, want * (0.4 + 0.6 * left), PLOUGH - toll.share));
  const hard = HARD[h.material] ?? 0.6;
  const raw = Math.max(0, v - 4) * hard * (Math.sqrt(m / 40) * 0.06 + h.absorbed / 400000) * clamp(tough, 0.5, 1.2) * clamp(Math.sqrt(1500 / M), 0.5, 1.2) * (h.again ? 0.4 : 1);
  const loss = Math.min(ONE_LOSS, raw, Math.max(0, PLOUGH_LOSS - toll.loss));
  toll.share += share; toll.loss += loss;
  return { jolt: v * share, loss };
}

const DRIVEN = 0.5;
const f = new Vector3();

export function feelToppled(ctx: Ctx, hurt: (v: Car, loss: number) => void) {
  const tolls = new WeakMap<Car, Toll>();
  ctx.events.on('propphys:hit', (e) => {
    const v = e.vehicle as Car | undefined, b = v?.body, c = v?.chassis;
    if (e.outcome === 'hold' || e.again || !v || !c || !b?.isValid() || v.spec.two || v.driver !== 'player') return;
    const l = b.linvel(), own = Math.hypot(l.x, l.z);
    if (!(own > 0.3)) return;
    let toll = tolls.get(v);
    if (!toll) tolls.set(v, (toll = { at: ctx.time, share: 0, loss: 0 }));
    const { jolt, loss } = isStreetLamp(e.prop?.profile) ? lampToll(e.prop.profile, v.spec.mass, v.spec.tough, Math.min(e.speed, own)) : plough(toll, ctx.time, v.spec.mass, v.spec.tough, { ...e, speed: Math.min(e.speed, own) });
    if (jolt <= 0) return;
    e.jolt = jolt;
    const k = 1 - Math.min(0.5, jolt / own);
    c.preVel.set(l.x * k, Math.min(l.y, c.preVel.y), l.z * k);
    b.setLinvel(c.preVel, false);
    const was = v.health;
    hurt(v, Math.min(loss, Math.max(0, v.health - FLOOR)) * DRIVEN);
    e.damage = was - v.health;
    f.set(0, 0, -1).applyQuaternion(v.curQ);
    const n = Math.hypot(f.x, f.z) || 1, fx = f.x / n, fz = f.z / n, rx = -fz, rz = fx, hw = v.spec.w / 2;
    const x = clamp((e.at.x - v.cur.x) * rx + (e.at.z - v.cur.z) * rz, -hw, hw), a = clamp(jolt / 1.6, 0.12, 1);
    v.pitchV -= (e.dir.x * fx + e.dir.z * fz) * a * 0.35;
    v.rollV += (e.dir.x * rx + e.dir.z * rz - (x / hw) * 0.6) * a * 0.35;
  });
}
