import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Path } from '../../graph.ts';
import type { Stop } from '../../packs/story/atlas.ts';
import type { PropKind } from '../../packs/story/props.ts';
import type { Char, Ride, Stage } from '../../packs/story/stage.ts';
import type { Sites } from '../../sites.ts';
import type { Ahead, CarAhead, CastAhead, Opening, PropAhead } from './plan.ts';

export const rehearsable = (id: string) => id === 'story-1' || id === 'story-2' || id === 'story-3';

const noop = () => {};
const lenient = <T extends object>(o: T): T => new Proxy(o, { get: (t, k) => (k in t ? (t as any)[k] : typeof k === 'string' && k !== 'then' ? noop : undefined) });

export interface Notes { props: PropAhead[]; cast: CastAhead[]; car?: Stop; lead?: CarAhead }

export function rehearse(fn: ((st: Stage) => void) | undefined, sites: Sites, here: XZ, recall: (k: string) => number = () => 0): Notes {
  const n: Notes = { props: [], cast: [] };
  if (!fn) return n;
  const person = (who: Char, at: XZ) => lenient({ who, at, mode: 'stand', visible: true, seat: null, watch: true });
  const car = (at: XZ) => ({ position: { x: at[0], y: 0, z: at[1] }, yaw: 0, size: { x: 2, y: 1.5, z: 4.4 }, object: new THREE.Group() });
  const meet = (who: Char, at: XZ, pose?: Anim, face?: XZ) => { n.cast.push({ who, at, pose, face }); return person(who, at); };
  const st = lenient<Record<string, unknown>>({
    here, world: null, rehearsing: true, car: null, drivers: [], followers: [], ctx: { services: {} }, P: { cameraYaw: 0, vehicle: null },
    s: lenient({ sites, data: {}, elapsed: 0, car: null, here, hud: lenient({}) }),
    set: { people: new Map(), leaving: new Set(), movers: new Set(), props: [] },
    prop: (kind: PropKind, at: XZ, yaw = 0, spin = false) => {
      if (!spin) n.props.push({ kind, at, yaw });
      const o = new THREE.Group(); o.add(new THREE.Group());
      return { o, from: noop, grow: noop, remove: noop };
    },
    cast: meet, enter: meet, need: meet, get: () => undefined,
    lend: (at: Stop) => { n.car ??= at; return null; },
    driver: (ride: Ride, path: Path, s = 0) => { const q = path.sample(s); n.lead ??= { ride, at: q.at, yaw: Math.atan2(-q.dx, -q.dz), driven: true }; return { car: car(q.at), at: q.at, path }; },
    shadow: () => null,
    recall, d: () => 1e3, sees: () => false, beside: (p: XZ, i = 0, r = 2.4) => sites.nearby(p, r, r + 1.5, 1.6 + i * 2.1),
  });
  try { fn(st as unknown as Stage); } catch {   }
  return n;
}

export const openingOf = (setup: ((st: Stage) => void) | undefined, sites: Sites, at: XZ): Opening => { const { props, car, lead } = rehearse(setup, sites, at); return { props, car, lead }; };

export function notesFor(enter: ((st: Stage) => void) | undefined, st: Stage, at: XZ): Ahead | undefined {
  if (!enter) return undefined;
  const n = rehearse(enter, st.s.sites, at, (k) => st.recall(k));
  const cast = n.cast.filter((c) => typeof c.who === 'string');
  return n.props.length || cast.length ? { props: n.props, cast } : undefined;
}
