import type { XZ } from '../../../../../core/data.ts';
import { centroid, yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import { local, type Roads, type Stop } from '../../../packs/jobs/roads.ts';
import { shuffled, type Figure } from '../../../packs/jobs/shift.ts';
import { kind, type Dressing, type Item, type Piece, type PlanCtx, type Round, type Setting } from '../api.ts';
import { forcedRound } from '../debug.ts';
import { dropoff, item, metres, near, parFor, pickup, round, route } from '../kit.ts';
import { aside, brief, kerbside, fitting, Offer, onWay, rush, Scene, variantOf, wild } from './common.ts';
import { SHOW, SHOWS, type ShowId } from './shows.ts';

interface Venue { show: ShowId; name: string; at: XZ; stop?: Stop | null }
const atlases = new WeakMap<Roads, Venue[]>();

function venues(roads: Roads): Venue[] {
  let out = atlases.get(roads);
  if (out) return out;
  out = [];
  const sites = roads.sites, homes = new Set((sites.data.homes ?? []).map((h) => h.buildingId));
  const all: [string, XZ][] = [...sites.landmarks.map((l) => [l.name, l.at] as [string, XZ]), ...sites.buildings.filter((b) => b.name && !homes.has(b.id) && b.polygon[0]?.length).map((b) => [b.name!, centroid(b.polygon[0])] as [string, XZ])];
  for (const show of SHOWS) for (const [re, name] of SHOW[show].venues) {
    const hit = all.find(([n]) => re.test(n));
    if (hit) out.push({ show, name: name || hit[0], at: hit[1] });
  }
  atlases.set(roads, out);
  return out;
}

function kerbOf(roads: Roads, v: Venue): Stop | null {
  if (v.stop === undefined) {
    v.stop = null;
    for (const [dx, dz] of [[0, 0], [90, 0], [-90, 0], [0, 90], [0, -90]]) {
      const s = roads.stopAt([v.at[0] + dx, v.at[1] + dz], 200);
      if (s && roads.clearOfSorrow(s.center)) { v.stop = { ...s, name: v.name }; break; }
    }
  }
  return v.stop && { ...v.stop };
}

function venueFor(c: PlanCtx, show: ShowId, most: number, n = 2): Stop[] {
  const list = venues(c.roads).filter((v) => v.show === show).map((v, i) => ({ v, d: dist(v.at, c.from) + c.rng() * 200 + Math.min(i, 5) * 40 })).filter((q) => q.d < most + 250).sort((a, b) => a.d - b.d);
  const out: Stop[] = [];
  for (const { v } of list.slice(0, n + 3)) {
    const s = kerbOf(c.roads, v);
    if (s && dist(s.center, c.from) < most) out.push(s);
    if (out.length === n) break;
  }
  return out;
}

interface Data { show: ShowId; end: Stop; d: number; more: number; ahead: number; fans?: Stop; gates?: { at: XZ; yaw: number } }

const STREET = / (Street|Avenue|Drive|Road|Boulevard|Lane|Court)$/;
const lerp = (a: XZ, b: XZ, k: number): XZ => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

function startFor(c: PlanCtx, e: Stop, want: readonly Setting[], lo: number, hi: number): Stop | null {
  const gap = Math.max(1, dist(c.from, e.center)), span = (lo + hi) / 2;
  const fits = (s: Stop) => { const d = dist(s.center, e.center); return d > lo * 0.75 && d < hi && fitting(s); };
  let aim: XZ;
  if (gap > span + 60) aim = lerp(e.center, c.from, span / gap);
  else {
    const ux = (c.from[0] - e.center[0]) / gap, uz = (c.from[1] - e.center[1]) / gap, side = c.rng() < 0.5 ? 1 : -1;
    aim = [e.center[0] + (ux * 0.5 - uz * side * 0.85) * span, e.center[1] + (uz * 0.5 + ux * side * 0.85) * span];
  }
  const s = near(c, aim, 0, 170, { want, avoid: [e.center], accept: fits });
  if (s) return s;
  const other = lerp(e.center, aim, -1);
  return near(c, other, 0, 170, { want, avoid: [e.center], accept: fits }) ?? near(c, e.center, lo, hi, { want, avoid: [e.center] });
}

function lay(c: PlanCtx, show: ShowId, venue: Stop | null, loose = false): Round<Data> | null {
  const S = SHOW[show], [k0, k1, k2] = S.loads, gather = S.form === 'gather';
  let from: Stop | null, end: Stop | null = venue;
  const lo = gather ? 270 : 260, hi = gather ? 380 : 400;
  if (end) from = startFor(c, end, k0.from ?? [], lo, hi);
  else {
    from = pickup(c, k0.from, { accept: fitting }) ?? pickup(c, k0.from);
    end = from && (dropoff(c, from, S.fallback, { near: lo, far: hi, accept: (s) => fitting(s) && !STREET.test(s.name) }) ?? dropoff(c, from, S.fallback, { near: lo, far: hi }));
  }
  if (!from || !end) return null;
  from.leg = metres(c, c.from, from.center);
  end.leg = metres(c, from.center, end.center);
  if (venue && !loose && (end.leg > hi + 300 || from.leg > 600)) return null;
  const items = [item(c, k0, from, end, { rides: !gather })];
  let d = from.leg + end.leg, more = 0, stops = 2;
  const data: Data = { show, end, d, more, ahead: 0 };
  if (gather) {
    const b = onWay(c, from, end, 0.4, [from, end], k1.from, 160, 170) ?? aside(c, from.center, 90, 220, [from, end], k1.from, c.from);
    if (!b) return null;
    const second: Item = item(c, k1, b, end, { leg: metres(c, b.center, end.center) }, items);
    items.push(second);
    d = from.leg + b.leg + second.leg; stops = 3;
    const x = c.rough ? null : onWay(c, b, end, 0.35, [from, end, b], k2.from, 200, 140);
    if (x) {
      const third = item(c, k2, x, end, { leg: metres(c, x.center, end.center), optional: true, bonus: 0.04, tip: 0.04, color: WARN }, items);
      items.push(third);
      more = Math.max(60, x.leg + third.leg - second.leg);
    }
  }
  const way = c.rough ? null : route(c, from.center, end.center);
  if (way && way.length > 40) {
    const f = local(end.center, end.yaw, 10), q = way.sample(way.length - 30).at;
    data.ahead = dist(f, q) > dist(end.center, q) ? 1 : -1;
  }
  if (show === 'tailgate' && way && way.length > 200) for (const k of [0.55, 0.45, 0.65, 0.7]) {
    const q = way.sample(way.length * k), s = c.roads.stopAt(q.at, 40);
    if (s && dist(s.center, q.at) < 20 && dist(s.center, end.center) > 70 && dist(s.center, from.center) > 100) { data.gates = { at: q.at, yaw: yawFromDir(q.dx, q.dz) }; data.fans = s; break; }
  }
  data.d = d; data.more = more;
  const slack = show === 'concert' ? 18 : gather ? 10 : 6;
  const r = round(c, { kind: 'twists-finale', variant: show, title: S.title, pitch: S.pitch, items, d: d + more, stops: stops + (more ? 1 : 0), extra: 10 + slack, end, data });
  r.par = parFor(d + more * 0.6, stops, c.level) + slack;
  return r;
}

function dressing(D: Data, roads: Roads, low: boolean) {
  const h = { roads }, n = low ? 7 : 9;
  const things: NonNullable<Dressing['things']> = [], crowd: NonNullable<Dressing['folk']> = [];
  let spots = kerbside(h, D.end, n, 5, D.ahead);
  if (spots.length < n - 1) spots = kerbside(h, D.end, n, 5);
  const across: Stop = { ...D.end, curb: [2 * D.end.center[0] - D.end.curb[0], 2 * D.end.center[1] - D.end.curb[1]] };
  const far = kerbside(h, across, low ? 4 : 5, 8, D.ahead);
  for (const [row, list] of [spots, far].entries()) list.forEach((q, i) => {
    if (i === 1 || i === 5) things.push({ look: 'balloons', at: q, yaw: i + row, k: 0.85, tall: 3 });
    else crowd.push({ at: q, face: D.end.center });
  });
  const fans = D.fans && D.gates ? kerbside(h, D.fans, 3, 1).map((at) => ({ at, face: D.gates!.at })) : [];
  return { things, crowd, fans };
}

export const finale = kind<Data>({
  id: 'twists-finale', slots: ['finale'], variants: SHOWS,
  plan(c) {
    const asked = variantOf(c, SHOWS), strict = !!forcedRound(() => true)?.variant;
    const order = strict ? [asked] : [asked, ...shuffled(SHOWS.filter((s) => s !== asked), c.rng)];
    let best: Round<Data> | null = null, least = Infinity;
    for (const s of order) for (const v of venueFor(c, s, strict ? 1000 : 650, strict ? 4 : 2)) {
      const r = lay(c, s, v, strict);
      if (!r) continue;
      const cost = r.par - (s === 'concert' ? 12 : SHOW[s].form === 'gather' ? 8 : 0) + (s === asked ? 0 : 10);
      if (cost <= 108) return r;
      if (cost < least) { best = r; least = cost; }
      if (c.rough) break;
    }
    if (best && (strict || best.par <= 125)) return best;
    return brief(c, 100, () => lay(c, asked, null)) ?? best;
  },
  dress(r, roads, low) { const d = dressing(r.data, roads, low); return { things: d.things, folk: [...d.crowd, ...d.fans] }; },
  play(h, r) {
    const D = r.data, S = SHOW[D.show], T = S.twist, scene = new Scene(h), clock = new Offer();
    const must = h.pieces.filter((p) => !p.item.optional), extra = h.pieces.find((p) => p.item.optional);
    const crowd: Figure[] = [], fans: Figure[] = [];
    let twisted = false, settled = false, since = 0, calm = 0, held = 0, party = -1, waved = false, fetching = false, began = 0;

    const set = dressing(D, h.roads, h.sh.low);
    for (const t of set.things) scene.thing(t.look, t.at, t.yaw, t.k);
    for (const q of set.crowd) { const f = scene.person(q.at, q.face); if (f) crowd.push(f); }
    for (const q of set.fans) { const f = scene.person(q.at, q.face); if (f) fans.push(f); }

    const aboard = () => h.pieces.filter((p) => p.state === 'aboard');
    const left = () => must.filter((p) => p.state === 'waiting');
    const host = () => (aboard()[0] ?? h.pieces[0]).item.name;
    const announce = () => { twisted = true; if (D.show === 'tailgate' && !D.gates) h.sh.panel.callout('Kickoff moved up!', WARN, 'Hurry in for a bonus, or take it slow and safe'); else h.sh.panel.callout(T.shout, WARN, T.note); h.sh.sound('notify', 0.8); };
    const win = (what: string, k = 0.06) => { if (settled) return; settled = true; clock.close(); h.chose(what); h.credit(k); h.tip(0.05, what); h.sh.say(host(), T.good); };
    const miss = (what: string) => { if (settled) return; settled = true; clock.close(); h.chose(what); h.sh.panel.callout(what, WARN); h.sh.say(host(), T.bad); };

    const twist = () => {
      const p = aboard()[0];
      if (twisted || !p) return;
      announce();
      const far = h.roads.length(h.here, D.end.center);
      switch (D.show) {
        case 'party': clock.open(rush(far, h.level)); h.sh.say(host(), T.line); break;
        case 'concert':
          h.addTime(8);
          h.spill(p, { prop: 'box', label: 'Music folder', worth: 0.08, life: 25, chase: true, line: T.line, got: () => win('Music saved'), missed: () => miss('Left it behind') });
          break;
        case 'tailgate':
          if (D.gates) {
            h.sh.say(host(), T.line);
            h.mark({ at: D.gates.at, label: 'Fans: roll by slowly', r: 12, color: COOL, icon: 'check', gate: { yaw: D.gates.yaw, width: 12 }, pilot: !wild(h),
              hit: () => { if (h.motion.speed < 10) { scene.cheer(fans); h.sh.sound('cheer', 0.8); h.sh.burst('confetti', h.sh.s.ground(D.gates!.at, 3), { count: 40 }); win('Crowd pleaser'); } else miss('Blew past the fans'); } });
          } else { clock.open(rush(far, h.level)); h.sh.say(host(), 'Kickoff’s coming early! Can you hurry?'); }
          break;
        case 'expo':
          held = 8; calm = 0; h.addTime(8); h.sh.say(host(), T.line);
          for (const q of aboard()) h.setNeeds(q, { ...q.needs, maxSpeed: 12, rate: 0.025 });
          break;
      }
    };

    const celebrate = () => {
      party = 0;
      if (extra?.state === 'waiting') h.withdraw(extra);
      scene.cheer(crowd);
      h.sh.sound('cheer', 1); h.sh.sound('applause', 0.9);
      for (const f of crowd.filter((_f, i) => i % 2 === 0).slice(0, 5)) h.sh.burst('confetti', h.sh.s.ground(f.p, 3), { count: 50 });
      h.sh.panel.callout(S.done, GOOD, D.end.name.replace(/^the /, 'The '));
      h.sh.accent(-3, 1);
    };

    return {
      begin() { h.sh.music(0.7); },
      loaded(p) {
        if (p === extra) { h.chose('took extra'); h.addTime(8); fetching = false; }
        if (!left().length) { since = h.t; fetching = extra?.state === 'waiting' && dist(h.here, extra.item.from.center) < 260; }
      },
      tick(dt) {
        if (party >= 0) { party += dt; return; }
        const near = dist(h.here, D.end.center);
        if (!waved && near < 70) { waved = true; for (const f of crowd) if (!f.moving) { f.face(h.here); f.play('wave'); } }
        if (fetching && (h.t - since > 30 || near < 110)) fetching = false;
        if (!twisted && aboard().length && !left().length && ((h.t - since > (D.gates ? 2.5 : 4) && !fetching) || near < 110)) { began = h.t; twist(); }
        if (twisted && !settled) {
          if (clock.tick(dt)) miss('Bonus missed');
          if (held > 0) {
            held -= dt; if (h.motion.speed <= 12.5) calm += dt;
            if (held <= 0) { for (const q of aboard()) h.setNeeds(q, q.cargo.needs); if (calm > 6) win('Wiring saved'); else miss('Rattled wiring'); }
          }
        }
      },
      probe: twist,
      delivered(p) {
        if (clock.on) win(D.show === 'party' ? 'Perfect timing' : 'Made kickoff');
        if (held > 0 && !settled) { if (calm >= (8 - held) * 0.7) win('Wiring saved'); else miss('Rattled wiring'); held = 0; }
        if (D.gates && twisted && !settled) miss('Skipped the fans');
        if (p.state === 'done' && !aboard().length && !left().length && party < 0) celebrate();
      },
      lost() { if (!aboard().length && !left().length && party < 0 && h.pieces.some((q) => q.state === 'done')) celebrate(); },
      over: () => (party >= 0 ? party > 2.5 : undefined),
      prefer(): Piece | undefined {
        if (left().length) return left().reduce((a, b) => (wild(h) && dist(b.item.from.lane, h.here) < dist(a.item.from.lane, h.here) ? b : a));
        return undefined;
      },
      goal() {
        if (party >= 0) return { text: S.done };
        const n = left().length;
        if (n && must.length > 1) return { text: `Gather supplies for ${S.event} (${must.length - n}/${must.length})` };
        if (!n && aboard().length && !D.gates) return { text: `Bring ${must.length > 1 ? 'everything' : `the ${h.pieces[0].cargo.name}`} to ${D.end.name}`, at: D.end.lane };
        return undefined;
      },
      hint() {
        if (party >= 0) return `${D.end.name.replace(/^the /, 'The ')} is cheering for you!`;
        if (h.motion.lean > 0.8) return undefined;
        if (extra?.state === 'waiting' && aboard().length && !twisted) return `Optional: grab the ${extra.cargo.name} (gold) for a bonus`;
        if (!twisted || settled) return undefined;
        if (clock.on) return `Reach ${D.end.name} before the bonus runs out`;
        if (held > 0) return 'Stay under 27 mph while the cable is fixed';
        if (D.gates) return 'Pass the fans under 22 mph for a bonus';
        return undefined;
      },
      bars() {
        if (settled || !twisted) return [];
        if (clock.on) return [clock.bar('Arrival bonus')];
        if (held > 0) return [{ label: 'Fixing the cable', value: 1 - held / 8, color: h.motion.speed > 12.5 ? WARN : COOL, text: `${Math.ceil(held)}s` }];
        return [];
      },
      pilot() {
        if (party >= 0) return { goal: h.here, stop: true, moment: party > 1.2 ? `${D.show}-cheer` : '' };
        if (wild(h)) return undefined;
        if (h.spills.length) return { cruise: 11, moment: h.t - began > 2 ? `${D.show}-twist` : '' };
        if (extra?.state === 'waiting' && !left().length && !twisted && fetching) return { goal: extra.item.from.lane, moment: '' };
        const moment = twisted && h.t - began > 1.5 && h.t - began < 4 ? `${D.show}-twist` : aboard().length && h.t - since > 2 && !left().length ? `${D.show}-haul` : '';
        if (D.gates && twisted && !settled && dist(h.here, D.gates.at) < 70) return { cruise: 7.5, moment: dist(h.here, D.gates.at) < 30 ? `${D.show}-fans` : moment };
        if (clock.on) return { cruise: 16, moment };
        return { moment };
      },
    };
  },
  trial(r, level) {
    const D = r.data, gather = SHOW[D.show].form === 'gather', stops = gather ? 3 : 2;
    return gather
      ? [{ name: 'everything', time: parFor(D.d + D.more, stops + 1, level) + 4, condition: 0.92, bonus: D.more ? 0.1 : 0.06, tip: D.more ? 0.09 : 0.05 },
        { name: 'essentials', time: parFor(D.d, stops, level) + 4, condition: 0.97, bonus: 0.06, tip: 0.05 }]
      : [{ name: 'showman', time: parFor(D.d, stops, level) + (D.show === 'concert' ? 18 : 6), condition: 0.97, bonus: 0.06, tip: 0.05 },
        { name: 'hurry', time: parFor(D.d, stops, level), condition: D.show === 'concert' ? 0.89 : 0.95, bonus: 0 }];
  },
});
