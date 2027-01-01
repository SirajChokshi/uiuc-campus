import { Probe } from '../entry-room/probe.ts';
import type { Dodge, Field } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp } from '../melee/rules.ts';

type Way = Dodge['way'];
const LOOK = 3;
const CROWDED = 2;
const WAYS: readonly [number, Way][] = [[1.57, 'right'], [-1.57, 'left'], [1.05, 'right'], [-1.05, 'left'], [2.0, 'right'], [-2.0, 'left'], [0.5, 'back'], [-0.5, 'back'], [0, 'back']];

export function crowding(F: Field, from: Foe, x: number, z: number) {
  let c = 0;
  for (const o of F.all) {
    if (o === from || o.closed || Math.abs(o.position.y - F.player.position.y) > 2) continue;
    const d = Math.hypot(o.position.x - x, o.position.z - z);
    if (o.up && !o.timid) c += Math.max(0, 3.2 - d) ** 2 * (o.attacking ? 2.5 : o.closing || o.answering ? 1.6 : 1) + Math.max(0, 1.1 - d) * 6;
    else c += Math.max(0, 1.3 - d) * 2;
  }
  return c;
}

const usual = (F: Field, w: Way) => clamp(F.pose?.info(`dodge_${w}`)?.travel ?? (w === 'back' ? 0.95 : 1.15), 0.8, 1.3);

export function escape(F: Field, d: Dodge): Dodge {
  const me = F.player.position, f = d.f, gap = f.dist || 1;
  const bx = (me.x - f.position.x) / gap, bz = (me.z - f.position.z) / gap;
  const rx = bz, rz = -bx;
  const [wx, wz, ws] = F.wish();
  const steered = ws > 0 && wx * bx + wz * bz > -0.6;
  let next: Foe | null = null;
  for (const o of F.foes) if (o !== f && o.incoming >= 0 && (!next || o.incoming < next.incoming)) next = o;
  const P = F.inside && F.ground.floorAt ? new Probe(F.ground) : null;
  if (P) {
    const len = d.len >= 0 ? d.len : usual(F, d.way);
    if (crowding(F, f, me.x + d.dx * len, me.z + d.dz * len) < CROWDED) return d;
  }
  let best: Dodge | null = null, least = Infinity;
  const tried = new Map<Way, number>();
  const consider = (dx: number, dz: number, way: Way, own: boolean) => {
    let len = tried.get(way);
    if (len === undefined) tried.set(way, (len = usual(F, way)));
    if (own && d.len >= 0) len = d.len;
    const free = P ? P.walk(me, dx, dz, LOOK) : F.room(dx, dz, LOOK);
    const go = P ? (own && d.len >= 0 ? len : free >= len + 0.29 ? len : Math.max(0, free - 0.3)) : free < len + 0.15 ? Math.max(0, free - 0.25) : len;
    const x = me.x + dx * go, z = me.z + dz * go;
    let cost = crowding(F, f, x, z) + 0.5 * crowding(F, f, me.x + dx * go * 0.5, me.z + dz * go * 0.5);
    cost += (LOOK - free) * 0.5 + (len - go) * 5;
    const back = dx * bx + dz * bz;
    cost += Math.max(0, back) * 0.7 + Math.max(0, -back) * 1.5;
    if (next) {
      const nx = next.position.x - x, nz = next.position.z - z, nd = Math.hypot(nx, nz) || 1;
      const ax = f.position.x - x, az = f.position.z - z, ad = Math.hypot(ax, az) || 1;
      cost += Math.max(0, ad - 2.3) * 3 + Math.max(0, nd - 2.4) * 2 + (1 - (nx * ax + nz * az) / (nd * ad)) * 0.8;
    }
    if (steered) cost += (1 - (dx * wx + dz * wz)) * 1.6;
    if (own) cost -= P ? 1.5 : 0.25;
    if (cost < least) { least = cost; best = own && go === len ? d : { f, way, dx, dz, len: go }; }
  };
  consider(d.dx, d.dz, d.way, true);
  for (const [a, way] of WAYS) {
    const c = Math.cos(a), s = Math.sin(a);
    consider(bx * c + rx * s, bz * c + rz * s, way, false);
  }
  return best ?? d;
}
