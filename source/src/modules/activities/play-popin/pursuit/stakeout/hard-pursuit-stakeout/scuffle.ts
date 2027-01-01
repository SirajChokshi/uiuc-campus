import type { XZ } from '../../../../../../core/data.ts';
import type { Vehicle } from '../../../../../vehicles/api.ts';
import { dist } from '../../../../graph.ts';
import { local } from '../../../../packs/jobs/roads.ts';
import type { Figure } from '../../../../packs/jobs/shift.ts';
import type { FootOpts, Scene, Suspect } from '../../contract.ts';

interface Held { alive?: boolean; seized?: boolean; ped?: unknown; resume?(): void }
interface Offence { cause: string; byPlayer: boolean; person?: Held | null }
type Services = { real?: { find?(c: unknown): Held | null }; player?: { melee?: { release?(p: unknown): void } } };
const enrolled = (sc: Scene, ch: unknown) => (sc.ctx.services as Services).real?.find?.(ch) ?? null;
const held = (sc: Scene, ch: unknown) => { const p = enrolled(sc, ch); return !!p && p.alive !== false && !!p.seized; };
function letGo(sc: Scene, ch: unknown) {
  const p = enrolled(sc, ch);
  if (!p || p.alive === false || !p.seized) return;
  if (p.ped) (sc.ctx.services as Services).player?.melee?.release?.(p.ped);
  p.resume?.();
}

export const GET_UP = 3.5;

export const blows = (o: Pick<Offence, 'cause' | 'byPlayer'>) => o.byPlayer && (o.cause === 'punch' || o.cause === 'vehicle' || o.cause === 'knock');

export class Scuffle {
    struck = false;
  private waited = 0;
  private sc: Scene; private who: () => Figure | null;
  constructor(sc: Scene, who: () => Figure | null) {
    this.sc = sc; this.who = who;
    (sc.sh.s as unknown as { on(n: string, f: (o: Offence) => void): void }).on('real:offence', (o) => {
      const f = who();
      if (f && o.person && o.person === enrolled(sc, f.ch) && blows(o)) this.struck = true;
    });
  }
  down(dt: number) {
    const f = this.who();
    if (!f || !held(this.sc, f.ch)) { this.waited = 0; return false; }
    if ((this.waited += dt) < GET_UP) return true;
    letGo(this.sc, f.ch);
    this.waited = 0;
    return false;
  }
}

export function fleeAfoot(sc: Scene, s: Suspect, f: Figure, o: FootOpts) {
  letGo(sc, f.ch);
  f.callOff(); f.goal = undefined; f.play('idle');
  s.fig = f;
  const own = sc.climbOut;
  sc.climbOut = (q, done) => { if (q === s) done(f); else own.call(sc, q, done); };
  try { sc.run(s, o); } finally { sc.climbOut = own; }
}

export function covered(sc: Scene, v: Vehicle, p: XZ) {
  for (const o of sc.ctx.services.vehicles?.near(p[0], p[1], 6) ?? []) {
    if (o === v) continue;
    const dx = p[0] - o.position.x, dz = p[1] - o.position.z, s = Math.sin(o.yaw), c = Math.cos(o.yaw);
    if (Math.abs(dx * c - dz * s) < o.size.x / 2 + 0.4 && Math.abs(dx * s + dz * c) < o.size.z / 2 + 0.4) return true;
  }
  return false;
}

export function wayIn(sc: Scene, s: Suspect, from: XZ, door: XZ): XZ {
  const v = s.v;
  if (!covered(sc, v, door)) return door;
  const w = v.size.x / 2 + 0.6, l = v.size.z / 2 + 0.6;
  const free = [local(s.at, v.yaw, 0.3, w), local(s.at, v.yaw, 0.3, -w), local(s.at, v.yaw, -l), local(s.at, v.yaw, l)]
    .filter((p) => !covered(sc, v, p) && !sc.atlas.roads.sites.blocked(p, 0.3)).sort((a, b) => dist(a, from) - dist(b, from));
  return free[0] ?? door;
}
