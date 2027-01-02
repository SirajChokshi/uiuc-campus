import type { V3 } from '../../../../core/physics.ts';
import type { P3 } from '../../meta.ts';
import { lightsAt } from '../switch/circuits.ts';
import { fixtureOf, sprayOf, viewOf, type Fixture } from './fixture.ts';
import { glowIn, Sprites } from './sprites.ts';
import { offerPart, type Host, type Part, type StageSpot, type StageUnit } from './stage.ts';

const JETS = 36, PER_JET = 4, SPLASHES = 20, PUFFS = 24;
const FALL = 0.42, LIFE = 2.2, WATCH = 1.5, LINGER = 2.5;
const SPREAD = 0.22;
const frac = (v: number) => v - Math.floor(v);

interface Bath { head: P3; dx: number; dz: number; land: number; view: { from: V3; at: V3 } | null }
const known = new WeakMap<Fixture, Bath | null>();

function bathOf(f: Fixture): Bath | null {
  if (known.has(f)) return known.get(f)!;
  const spray = sprayOf(f), view = spray.found ? viewOf(f, spray) : null;
  const b = view ? { head: spray.head, dx: spray.dx, dz: spray.dz, land: spray.land, view } : null;
  if (f.patch.count) known.set(f, b);
  return b;
}

export function showerWater(h: Host, u: StageUnit, sp: StageSpot) { offerPart(h, u, () => shower(h, u, sp)); }

function shower(h: Host, u: StageUnit, sp: StageSpot): Part | null {
  if (!u.estate) return null;
  const f = fixtureOf(u.estate, sp), from = f.L(h.ctx.services.player.position);
  if (!f.patch.count || Math.hypot(from[0], from[2]) > 3.5) return null;
  const b = bathOf(f);
  if (!b) return null;
  const head = f.W(...b.head), end = f.W(b.head[0] + b.dx, b.land, b.head[2] + b.dz);
  const drop = head.y - end.y, ex = end.x - head.x, ez = end.z - head.z;
  const water = new Sprites(h.ctx, u.group, head, 'drop', JETS * PER_JET + SPLASHES, 'home-shower');
  const steam = new Sprites(h.ctx, u.group, end, 'puff', PUFFS, 'home-shower-steam');
  const jets = Array.from({ length: JETS }, (_, i) => {
    const a = i * 2.39996, r = Math.sqrt((i + 0.5) / JETS);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, phase: frac(i * 0.618) };
  });
  const rise = Math.min(1.8, f.clear - b.land - 0.2);
  let over = -1;
  return {
    lead: WATCH, view: b.view,
    tick(_dt, t, dark) {
      if (dark && over < 0) over = t;
      const fade = over < 0 ? 1 : 1 - (t - over) / LINGER;
      if (fade <= 0) return false;
      const k = glowIn(h.ctx, lightsAt(u, sp.room));
      water.begin();
      if (!dark) {
        for (const j of jets) for (let n = 0; n < PER_JET; n++) {
          const q = frac(t / FALL + j.phase + n / PER_JET);
          if (q > t / FALL + 0.15) continue;
          const s = 0.04 + 0.02 * q, vx = ex + j.x * SPREAD, vz = ez + j.z * SPREAD;
          water.streak(head.x + vx * q + j.x * 0.03, head.y - drop * (0.5 * q + 0.5 * q * q), head.z + vz * q + j.z * 0.03, vx * s, -drop * (0.5 + q) * s, vz * s, 0.008, k * 0.78, k * 0.88, k, 0.95);
        }
        if (t > FALL * 0.7) for (let n = 0; n < SPLASHES; n++) {
          const q = frac(t * 3 + n * 0.618), a = n * 2.39996, r = 0.08 + 0.16 * q;
          water.streak(end.x + Math.cos(a) * r, end.y + 0.02 + 0.4 * q * (1 - q), end.z + Math.sin(a) * r, Math.cos(a) * 0.012, (0.5 - q) * 0.04, Math.sin(a) * 0.012, 0.008, k * 0.75, k * 0.88, k, 0.9 * (1 - q));
        }
      }
      water.flush();
      steam.begin();
      for (let n = 0; n < PUFFS; n++) {
        const born = (n / PUFFS) * LIFE - 0.8;
        if (t < born) continue;
        const q = frac((t - born) / LIFE), a = n * 2.39996, r = 0.08 + 0.18 * q;
        steam.puff(end.x + Math.cos(a) * r, end.y + 0.15 + q * (rise - 0.15), end.z + Math.sin(a) * r, 0.18 + 0.22 * q, a + q, k * 0.92, k * 0.94, k, 0.7 * Math.min(1, q * 5) * (1 - q) * fade * Math.min(1, 0.4 + t));
      }
      steam.flush();
      return true;
    },
    end() { water.dispose(); steam.dispose(); },
  };
}
