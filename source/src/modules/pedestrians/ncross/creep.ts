import type { Agent, State } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Rolling } from '../reactions/host.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import { mindOf } from '../reactions/mind.ts';

const SLOW = 3.2;
const busy = (s: State) => s === 'flee' || s === 'cower' || s === 'hit' || s === 'down' || s === 'dodge' || s === 'npc';

export function stepAside(c: Crowd, car: Rolling) {
  const sp = Math.abs(car.speed);
  if (!car.player || car.small || sp > SLOW || calmly()) return;
  const reach = 1.2 + sp * 1.3, room = car.hw + 0.5;
  for (const a of c.sim.agents) {
    if (a.dist > car.hl + reach + 3 || busy(a.state)) continue;
    const p = a.position, ox = p.x - car.x, oz = p.z - car.z, ahead = ox * car.mx + oz * car.mz - car.hl, lat = oz * car.mx - ox * car.mz;
    if (ahead < -0.3 || ahead > reach || Math.abs(lat) > room || Math.abs(p.y - car.y) > 2) continue;
    if (a.state === 'cross') continue;
    const k = a.reaction;
    if (k === 'aside' || k === 'fight' || k === 'shove' || k === 'rise' || k === 'talk' || k === 'intervene') continue;
    if (a.state === 'sit' || (!c.mobile(a) && !a.mind?.act?.loose)) continue;
    aside(c, a, car, lat, sp);
  }
}

function aside(c: Crowd, a: Agent, car: Rolling, lat: number, sp: number) {
  const p = a.position, obs = c.sim.obs, net = c.sim.net, first = Math.abs(lat) < 0.1 ? (a.id % 2 ? 1 : -1) : Math.sign(lat);
  const onRoad = !!net.roadAt(p.x, p.z, 0.5, false);
  for (const s of [first, -first]) {
    const d = car.hw + 0.9 - lat * s, x = p.x - car.mz * s * d, z = p.z + car.mx * s * d;
    if (!obs.free(x, z, 0.3) || !obs.clearLine(p.x, p.z, x, z, 0.2) || (!onRoad && net.roadAt(x, z, -0.5, false))) continue;
    const act = c.start(a, 'aside', 2.2, mindOf(a).temper > 0.5 ? 'angry' : 'idle', { look: car.v.position });
    if (!act) return;
    c.walk(a, act, { x, z }, sp > 1.8 ? 2.8 : 2);
    if (c.every('creep', 6)) c.say(a, 'whizz');
    return;
  }
}
