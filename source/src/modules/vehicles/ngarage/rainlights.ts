import type { Weather } from '../../render/api.ts';

interface Driver { id: number; driver: string; owner?: string; spec: { emergency?: unknown } }

export const SPREAD = 12;
const FORGET = 0.06;

const habit = (id: number, salt: number) => { const x = Math.sin(id * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };

export class RainLights {
  private wet = false;
  private since = 0;
  private begun = false;

  update(weather: Weather | undefined, dt: number) {
    const wet = weather === 'rain' || weather === 'snow';
    if (!this.begun) { if (weather === undefined) return; this.begun = true; this.wet = wet; this.since = SPREAD; return; }
    if (wet !== this.wet) { this.wet = wet; this.since = Math.max(0, SPREAD - this.since); }
    else if (this.since < SPREAD) this.since = Math.min(SPREAD, this.since + dt);
  }

  on(v: Driver) {
    if (this.since >= SPREAD && !this.wet) return false;
    const mine = v.driver === 'player', duty = !!v.spec.emergency || v.owner === 'transit';
    if (!mine && !duty && habit(v.id, 1) < FORGET) return false;
    const wait = mine ? 1 : 0.5 + habit(v.id, 2) * (SPREAD - 1);
    return this.wet ? this.since >= wait : this.since < wait;
  }
}
