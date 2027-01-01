import type { Handling } from '../fleet.ts';
import type { Agent, Body } from '../sim.ts';
import type { Curb } from './parking.ts';
import type { Aftermath, Traits } from './personality.ts';

import type { DriverAct as Act } from '../api.ts';
export type { Act };

export class Mood {
  t: Traits;
  base: Handling;
  roll = 0;
  act: Act = 'none';
  until = 0;
  cap = Infinity;
  brake = 0; brakeUntil = 0; floor = 0;
  freeze = 0;
  hazards = 0;
  slowAt = 0; slowTo = Infinity;
  holdAt = Infinity; holdFor: Agent | Body | null = null; holdFrom = 0; yieldedAt = -99; footX = 0; footZ = 0;

  bias = 0; nudge = 0; nudgeGoal = 0; nudgeV = 0; nudgeUntil = 0; quick = false;
  steer = 0; wide = false;
  trim = 0;

  sweepFrom = 0; sweepTo = 0; sweepAt = 0; sweepLen = 0;
  rolling = false; rider: Agent | null = null;

  honks = 0; honkAt = 0; honkStyle: 0 | 1 | 2 = 0;
  next: Aftermath | null = null; nextAt = 0;
  coolAt = 0; feelAt = 0;
  grudge = 0;
  miss = Infinity; missHeat = 0; missAt = 0;
  pressed = 0;
  rageFrom = 0; lostAt = 0; rerouteAt = 0;
  lagUntil = 0; lagAt = -99; waiting = false;
  boost = 0;
  gawked: object | null = null;

  curb: Curb | null = null; resting = false; settled = false; lookAt = 0;

  constructor(t: Traits, base: Handling) { this.t = t; this.base = base; }
}
