import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { MARSHAL, type Fork, type ForkKind, type Host, type Incident, type OnRoute } from '../api.ts';
import { fanIdle, fanJoy, fanLook, FANS, type Crowd } from '../crowds.ts';
import { debug } from '../debug.ts';
import { kerbSpots, onRoute } from '../route.ts';
import { Cards } from './hud.ts';
import { dress, dressed, facts, memory } from './offers.ts';

export function commitAt(f: Fork): [number, number] {
  const one = (i: number) => {
    const b = f.branches[i], o = f.branches[1 - i];
    let u = f.s + 16;
    while (u < b.gate.s && o.path.project(b.path.sample(u).at, f.s, f.s + 120).d < 16) u += 4;
    return Math.min(u, b.gate.s);
  };
  return [one(0), one(1)];
}

export function taken(f: Fork, p: XZ, at: readonly number[]): number {
  const q = f.branches.map((b) => b.path.project(p, Math.max(0, f.s - 30), b.to));
  const i = q[1].d < q[0].d ? 1 : 0, b = f.branches[i];
  if (q[i].s < at[i] || q[i].d > Math.max(14, b.path.sample(q[i].s).width)) return -1;
  return q[1 - i].d > q[i].d + 6 ? i : -1;
}

export function leftOf(f: Fork): number {
  const a = onRoute(f.branches[0].path, Math.max(0, f.s - 30));
  const side = (i: number) => { const p = f.branches[i].path.sample(f.s + 35).at; return (p[0] - a.at[0]) * Math.cos(a.yaw) - (p[1] - a.at[1]) * Math.sin(a.yaw); };
  return side(1) < side(0) ? 1 : 0;
}

export function ways(f: Fork): [string, string] {
  const w = f.branches.map((b) => b.turn) as [string, string];
  if (w[0] !== w[1]) return w;
  const l = leftOf(f);
  w[l] = w[l] === 'right' ? 'straight on' : 'left';
  w[1 - l] = w[1 - l] === 'left' ? 'straight on' : 'right';
  return w;
}
const ARROW: Record<string, string> = { left: '←', right: '→', 'straight on': '↑' };
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

function make(h: Host, f: Fork, choose: (i: number) => void): Incident {
  const at = commitAt(f), way = ways(f), left = leftOf(f), order = [left, 1 - left];
  const gates: OnRoute[] = f.branches.map((b, i) => onRoute(b.path, at[i] + 4));
  const info = f.branches.map((b) => dressed.get(b.offer));
  const name = (i: number) => info[i]?.side.title ?? f.branches[i].offer.title;
  const fans: { f: Figure; c: Crowd; n: number }[][] = [[], []];
  const pickI = debug.branch >= 0 ? debug.branch : Math.floor(h.rng() * 2);
  let cards: Cards | undefined, picked = -1, nudged = false;

  const lanes = f.branches.map((b, i) => {
    const pts: XZ[] = [], sgn = i === left ? -1 : 1, from = Math.max(0, f.s - 64);
    for (let u = from; u <= at[i] + 40; u += 4) {
      const q = onRoute(b.path, u), k = clamp((f.s + 4 - u) / 16);
      pts.push(local(q.at, q.yaw, 0, sgn * clamp(q.width / 4, 1.4, 3) * k));
    }
    return { pts, from };
  });

  const lean = () => {
    const q = f.branches.map((b) => b.path.project(h.here, Math.max(0, f.s - 30), f.s + 100));
    const i = q[1].d < q[0].d ? 1 : 0;
    return q[i].s > f.s - 2 && q[1 - i].d > q[i].d + 1.5 ? i : -1;
  };

  return {
    prepare() {
      if (h.looks.own('signpost')) for (const back of [22, 30, 38]) {
        const q = onRoute(f.branches[0].path, Math.max(0, f.s - back)), S = h.sh.s.sites;
        const p = [1, -1].map((sd) => local(q.at, q.yaw, 0, sd * (q.width / 2 + 2.6))).find((c) => !S.blocked(c, 1) && !S.onRoadway(c) && !S.fenced(q.at, c));
        if (!p) continue;
        const o = h.dress('signpost', p, q.yaw + Math.PI, { kind: 'exempt' });
        o.scale.setScalar(1.8);
        h.looks.sign(o, order.map((i, k) => ({ text: name(i), color: f.branches[i].offer.color, yaw: q.yaw + (k ? -1 : 1) * (way[i] === 'straight on' ? 0.9 : 1.45) })));
        break;
      }
      f.branches.forEach((b, i) => {
        const o = f.branches[1 - i].path, g = gates[i];
        const clear = (p: XZ) => o.project(p, f.s - 20, f.s + 140).d > 9 && !h.seen(p);
        const group = FANS.find((x) => x.short === b.offer.fans?.[0]) ?? FANS[0];
        const c: Crowd = { ...g, spots: [], fans: group, place: b.place, hype: b.offer.hype };
        const n = Math.min(h.sh.low ? 4 : 8, 2 + b.offer.crowds * 2);
        kerbSpots(h.sh.s.sites, b.path, g.s + 8, n + 6).filter(clear).slice(0, n).forEach((p, k) => {
          const fig = h.person(p, kit.yawTo(p, g.at), fanLook(c, k, h.rng), 'idle', { role: 'extra' });
          if (fig) { fig.play(k % 3 === 1 ? h.looks.anim('waveFlag', fanIdle(c, k)) : fanIdle(c, k), 'wave'); fans[i].push({ f: fig, c, n: k }); }
        });
        for (const sgn of [-1, 1]) {
          const p = local(g.at, g.yaw, -3, sgn * (g.width / 2 + 1.6)), S = h.sh.s.sites;
          if (clear(p) && !S.blocked(p, 0.5) && !S.onRoadway(p)) h.prop('balloons', p, sgn).scale.setScalar(1.4);
        }
      });
    },
    begin() {
      if (info[0]) memory.pairing = info[0].pairing.id;
      cards = new Cards(h.sh.s.ctx, order.map((i) => {
        const b = f.branches[i];
        return { arrow: ARROW[way[i]] ?? '↑', way: way[i], title: name(i), where: `via ${info[i]?.where ?? b.place.name}`, color: b.offer.color, facts: facts(b.offer, b.laid || b.offer.crowds) };
      }));
      f.branches.forEach((b, i) => h.mark(gates[i].at, b.offer.title, b.offer.color, b.offer.icon));
      h.sh.sound('objective', 0.7);
      const pitch = (i: number) => info[i]?.side.pitch ?? f.branches[i].offer.title;
      h.sh.say(MARSHAL, `${info[0]?.pairing.ask ?? 'Fork ahead!'} Go ${way[order[0]]} for ${pitch(order[0])}, or ${way[order[1]]} for ${pitch(order[1])}.`);
      for (const list of fans) for (const x of list) x.f.watch(h.sh.ride);
    },
    tick() {
      const i = taken(f, h.here, at);
      if (i >= 0) { picked = i; choose(i); return; }
      const d = f.s - h.pos;
      if (!nudged && f.s - h.lead.s < 24) { nudged = true; h.sh.say(MARSHAL, 'The floats are waiting! Pick a way!'); }
      cards?.show(d > 8 ? `Fork in ${Math.round(d / 10) * 10} m · drive the way you want` : 'Drive down a branch', order.indexOf(lean()));
    },
    goal: () => 'Pick a route for the parade',
    hint: () => (cards?.up ? 'Drive down the way you want' : order.map((i) => `${cap(way[i])}: ${name(i)}`).join(' · ')),
    target: () => undefined,
    paint(fx) {
      f.branches.forEach((b, i) => {
        const g = gates[i];
        fx.guide(lanes[i].pts, b.offer.color, 1.7, lanes[i].from);
        fx.gate(g.at[0], g.at[1], g.yaw, clamp(g.width, 8, 14), b.offer.color, 'next', 0);
        h.sh.icon(b, h.sh.s.ground(g.at, 10.5), clamp(dist(h.here, g.at) * 0.022, 0.8, 3), b.offer.icon);
      });
    },
    pilot() {
      const b = f.branches[pickI], path: Path = b.path, goal = path.sample(at[pickI] + 20).at;
      const moment = h.age > 2.5 ? 'fork' : undefined;
      const q = path.project(h.here, Math.max(0, h.pos - 40), at[pickI] + 60);
      if (q.d > 14 || dist(h.here, goal) > 260) return { ...h.drive(path.sample(Math.max(0, f.s - 40)).at, { cruise: 14, stop: false, keys: [] }), moment };
      const hint = h.drive(goal, { cruise: 14, stop: false, keys: [] });
      return { ...hint, goal, path: h.along(Math.min(at[pickI] + 40, q.s + 100), path), stop: false, moment };
    },
    end(r) {
      cards?.remove();
      if (!r) return;
      const i = picked >= 0 ? picked : Math.max(0, f.branches.findIndex((b) => b.offer.title === r.title));
      for (const x of fans[i]) x.f.after(0.05, () => { if (!h.lost(x.f)) x.f.play(fanJoy(x.c, x.n), 'cheer'); });
      h.sh.burst('confetti', h.sh.s.ground(gates[i].at, 5), { count: 80, scale: 1.6, color: f.branches[i].offer.color });
      const go = info[i]?.side.go;
      h.sh.say(MARSHAL, picked >= 0 ? go ?? `${name(i)} it is!` : `I’ll pick, then. ${go ?? `${name(i)} it is!`}`);
    },
  };
}

export const fork: ForkKind = { dress, make };
