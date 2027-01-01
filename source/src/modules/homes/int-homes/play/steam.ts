import { stirredAt } from './actions.ts';
import { fixtureOf, hobOf, viewOf } from './fixture.ts';
import { lightsAt } from '../switch/circuits.ts';
import { glowIn, Sprites } from './sprites.ts';
import { offerPart, type Host, type Part, type StageSpot, type StageUnit } from './stage.ts';

const COUNT = 48, LIFE = 1.5;
const LINGER = 2.5;

export function cookSteam(h: Host, u: StageUnit, sp: StageSpot) { offerPart(h, u, () => steam(h, u, sp)); }

function steam(h: Host, u: StageUnit, sp: StageSpot): Part | null {
  if (!u.estate) return null;
  const f = fixtureOf(u.estate, sp), hob = hobOf(f), rise = Math.min(0.75, hob.room - 0.08);
  const a = f.W(0, 0, 0), b = f.W(hob.fx, 0, hob.fz), fx = b.x - a.x, fz = b.z - a.z;
  const cook = stirredAt(h, f), thin = cook ? 0.5 : 1;
  const from = cook ? [[0, 0], [0.05, 0.03], [-0.05, -0.03]].map(([i, j]) => f.W(cook.pan[0] + i, cook.pan[1] + 0.03, cook.pan[2] + j)) : hob.burners.slice(0, 2).map((p) => f.W(...p));
  const S = new Sprites(h.ctx, u.group, f.W(hob.x, hob.y, hob.z), 'puff', COUNT, 'home-steam');
  const seeds = Array.from({ length: COUNT }, (_, i) => ({ at: from[i % from.length], born: (i / COUNT) * LIFE * 1.6 - 0.35, spin: Math.random() * 6.3, turn: (Math.random() - 0.5) * 1.6, sway: Math.random() * 6.3 }));
  let over = -1;
  return {
    lead: 1.3, view: cook?.view ?? viewOf(f),
    tick(_dt, t, dark) {
      if (dark && over < 0) over = t;
      const fade = over < 0 ? 1 : 1 - (t - over) / LINGER;
      if (fade <= 0) return false;
      const k = glowIn(h.ctx, lightsAt(u, sp.room)), grow = Math.min(1, 0.4 + t * 1.5);
      S.begin();
      for (const s of seeds) {
        if (t < s.born) continue;
        const q = ((t - s.born) / LIFE) % 1, size = (0.09 + q * 0.17) * (cook ? 0.8 : 1);
        const up = Math.min(rise, q * 0.8), spill = Math.max(0, q * 0.8 - rise) * 0.8 + q * 0.12;
        const w = Math.sin(s.sway + q * 4) * 0.06 * q;
        S.puff(s.at.x + fx * spill - fz * w, s.at.y + 0.04 + up, s.at.z + fz * spill + fx * w, size, s.spin + s.turn * q, k * 0.92, k * 0.94, k, 0.95 * Math.min(1, q * 6) * (1 - q) * fade * grow * thin);
      }
      S.flush();
      return true;
    },
    end: () => S.dispose(),
  };
}
