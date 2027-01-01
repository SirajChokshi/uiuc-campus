import type { Area, AreaKind } from '../../../core/data.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Rolling } from '../reactions/host.ts';
import { mindOf } from '../reactions/mind.ts';
import { Grid, pick, Shape } from '../util.ts';

const AFOOT = new Set<AreaKind>(['grass', 'park', 'plaza', 'pitch', 'track', 'garden', 'sand', 'wood']);
const DRIVEN = new Set<AreaKind>(['parking', 'construction', 'other', 'field']);
const SHOUTS = ['You can\'t drive here!', 'This isn\'t a road!', 'Hey! People walk here!', 'What are you doing with a car here?!', 'The road\'s back that way!', 'Are you seriously driving through here?'];
const LAWN = ['Get off the grass!', 'That\'s a lawn, not a parking lot!'];
const CALLS = ['Hi, someone\'s driving a car through here.', 'Yes, a car. Right where people walk.'];
const WONDERS = ['Is that a car? Here?', 'Nobody\'s going to believe this.', 'Okay, I\'m filming this.'];

interface Ground { shape: Shape; driven: boolean; lawn: boolean }
interface Watch { t: number; off: number; lawn: boolean; grounds?: Grid<Ground>; said: number; line: number }

const watches = new WeakMap<Crowd, Watch>();
const noticed = new WeakMap<Agent, number>();
const AROUND = [[5, 0], [-5, 0], [0, 5], [0, -5], [10, 0], [-10, 0], [0, 10], [0, -10]];

function index(areas: readonly Area[]) {
  const g = new Grid<Ground>(64);
  for (const a of areas) {
    const driven = DRIVEN.has(a.kind);
    if ((!driven && !AFOOT.has(a.kind)) || !(a.polygon?.[0]?.length > 2)) continue;
    const shape = new Shape(a.polygon);
    g.insert({ shape, driven, lawn: a.kind === 'grass' || a.kind === 'park' }, shape.x0 - 4, shape.z0 - 4, shape.x1 + 4, shape.z1 + 4);
  }
  return g;
}

function groundAt(c: Crowd, w: Watch, x: number, z: number) {
  const net = c.sim.net, obs = c.sim.obs;
  if (net.roadAt(x, z, 1.2, false) || obs.buildingAt(x, z) || c.host.stacked(x, z)) return 0;
  const g = (w.grounds ??= index(c.host.data.areas ?? []));
  let here = 0;
  for (const q of g.at(x, z) ?? []) {
    if (q.driven) {
      const s = q.shape;
      if (s.has(x, z) || s.has(x + 4, z) || s.has(x - 4, z) || s.has(x, z + 4) || s.has(x, z - 4)) return 0;
    } else if (q.shape.has(x, z)) here = Math.max(here, q.lawn ? 2 : 1);
  }
  if (here) return here;
  if (net.nearest(x, z, 4, (e) => e.kind !== 'crossing' && !e.deck)) return 1;
  for (const [ox, oz] of AROUND) for (const q of g.at(x + ox, z + oz) ?? []) if (!q.driven && q.shape.has(x + ox, z + oz)) return 1;
  return 0;
}

export function watchOffroad(c: Crowd, dt: number) {
  if (c.f.onFoot || c.f.inside || calmly()) return;
  let w = watches.get(c);
  if (!w) watches.set(c, (w = { t: 0, off: 0, lawn: false, said: -99, line: 0 }));
  if ((w.t -= dt) > 0) return;
  w.t = 0.3;
  const car = c.host.cars.find((k) => k.player);
  if (!car || car.small || c.out.light?.(car.v) || car.v.siren || c.out.busy?.()) { w.off = 0; return; }
  const sp = Math.abs(car.speed), ground = groundAt(c, w, car.x, car.z);
  if (!ground) { w.off = 0; return; }
  w.lawn = ground === 2;
  if (sp < 1.8) { w.off = Math.max(0, w.off - 0.1); return; }
  if ((w.off += 0.3) < 0.9) return;

  let acting = c.count('watch') + c.count('avoid');
  const most = 6 + 10 * c.budget, reach = 12 + Math.min(sp, 12) * 0.6;
  if (c.sim.far.n) c.sim.far.wake(car.x, car.z, reach);
  for (const a of c.sim.agents) {
    const ox = a.position.x - car.x, oz = a.position.z - car.z, d2 = ox * ox + oz * oz;
    if (d2 > reach * reach || Math.abs(a.position.y - car.y) > 2.5) continue;
    const ahead = ox * car.mx + oz * car.mz, lat = oz * car.mx - ox * car.mz;
    if (ahead < -6 || (d2 > 144 && Math.abs(lat) > 9)) continue;
    if (Math.abs(lat) < car.hw + 0.8 && ahead > 0 && ahead / sp < 1.6) continue;
    if ((noticed.get(a) ?? -1) > c.now || !c.free(a)) continue;
    const m = mindOf(a);
    if (c.now < m.cool || c.sim.obs.crossesWall(a.position.x, a.position.z, car.x, car.z)) continue;
    noticed.set(a, c.now + 20);
    const d = Math.sqrt(d2), close = Math.abs(lat) - car.hw;
    if (close > 4 && c.rng() > 0.8 + m.nosy * 0.2) continue;
    c.gaze(a, car.v.position, c.r(2.5, 4));
    if (a.state === 'sit' || a.state === 'wait' || acting >= most) { remark(c, w, a, SHOUTS); continue; }
    if (answer(c, w, a, car, d, ahead, lat, sp)) acting++;
  }
}

function remark(c: Crowd, w: Watch, a: Agent, lines: string[]) {
  if (c.now - w.said < 4.5 && c.now >= w.said) return false;
  const text = lines === SHOUTS ? (w.lawn && w.line % 3 === 0 ? pick(c.rng, LAWN) : SHOUTS[w.line % SHOUTS.length]) : pick(c.rng, lines);
  if (!c.say(a, text, 'annoyed', true)) return false;
  w.said = c.now; w.line++;
  return true;
}

function answer(c: Crowd, w: Watch, a: Agent, car: Rolling, d: number, ahead: number, lat: number, sp: number) {
  const m = mindOf(a), look = car.v.position, close = Math.abs(lat) - car.hw;
  const angry = m.temper > 0.55, timid = m.courage < 0.35, film = !timid && m.nosy > 0.62;
  const pose: Anim = timid ? 'calm_down' : angry ? 'angry' : film ? 'film' : 'idle';
  const show = pose === 'film' ? 'phone' : 'idle';
  if (ahead > -2 && close < (timid ? 6.5 : 4.5) && c.mobile(a)) {
    const s = Math.abs(lat) < 0.3 ? (a.id % 2 ? 1 : -1) : Math.sign(lat);
    const by = Math.min(4, Math.max(1.8, (timid ? 7 : 5.5) - close + c.r(0, 1)));
    for (const [k, turn] of [[by, 0], [by * 0.6, 0], [by * 0.8, 0.6], [by * 0.8, -0.6]]) {
      const x = a.position.x + (-car.mz * s + car.mx * turn) * k, z = a.position.z + (car.mx * s + car.mz * turn) * k;
      if (!c.spaced(a, x, z, 0.8) || !c.clear(a, x, z)) continue;
      const act = c.start(a, 'avoid', c.r(3, 4.5), pose, { look, show });
      if (!act) return false;
      const soon = Math.max(0, ahead) / sp;
      c.walk(a, act, { x, z }, soon < 2.5 || timid ? 3 : 2);
      if (angry && !timid) { c.flash(act, 'point'); remark(c, w, a, SHOUTS); }
      return true;
    }
  }
  if (d > 7 && c.rng() < 0.35 - m.nosy * 0.25) { if (angry) c.cue(a, 'shake_head'); return false; }
  if (d > 6 && m.social > 0.6 && m.courage > 0.4 && !film && c.every('offroadCall', 30)) {
    if (!c.start(a, 'watch', c.r(5, 7), 'phone_call', { look, show: 'phone' })) return false;
    remark(c, w, a, CALLS);
    return true;
  }
  const act = c.start(a, 'watch', c.r(2.5, 4.5), pose, { look, show });
  if (!act) return false;
  if (pose === 'idle') c.flash(act, c.rng() < 0.5 ? 'point' : 'shake_head');
  else if (timid) c.flash(act, 'gasp');
  if (angry) remark(c, w, a, SHOUTS); else if (film) remark(c, w, a, WONDERS);
  return true;
}
