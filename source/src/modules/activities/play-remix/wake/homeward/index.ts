import { wakeAllows, wakeKind } from '../../../peaceful-story/wake.ts';
import { partAllowed } from '../../../peaceful-story/gate.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import type { GaugePanel } from '../../../packs.ts';
import { beat, driveRate, reached, type Common } from '../../../packs/story/beats.ts';
import { CHIP_CAR, type Line, type Who } from '../../../packs/story/cast.ts';
import { Stunts } from '../../../packs/story/mayhem.ts';
import type { Person } from '../../../packs/story/person.ts';
import { clamp, driveHint, hop, toPath, turnHint, turnsOf, type Turn } from '../../../packs/story/rules.ts';
import { toss } from '../../../packs/story/spill.ts';
import type { Goal, Stage } from '../../../packs/story/stage.ts';
import { offerTurn } from '../../../../hud/move-guide/cues.ts';
import { notice, Voice } from '../../../play-patience/patience.ts';
import { failable } from '../../../play-story/help.ts';
import { instruct, remark, unsay } from '../instruct.ts';
import { kit } from '../../../plan.ts';
import { isCarRoad } from '../../../sites.ts';
import { keepSaved, runOf, type MakeHomeward, type Perk } from '../contract.ts';
import { cornerBefore, forkArrows } from '../guide.ts';
import { fineFor, GAUNTLET, RATTLED, SAL_LINES, salvaged, slipCost, STARTLED_LINES, temperFor } from '../temper.ts';
import { across, arrows, COLORS, Shout, spare } from '../kit.ts';
import { corridor, during, lotOf, Patch, spotKey, type Extra, type Jam, type Later, type Lot, type Thing } from '../../../play-world/wake/ground.ts';
import { pileLater, type Pile } from '../../../play-world/wake/pile.ts';
import { cheersFor, clearSpot, clockFor, GIFT, MOST_HEAD, KINDS, edgeOf, friendNamer, homecoming, homeMark, opening, paid, PAY, planFor, prizeFor, sprintTime, wayId, WEIGHT, WORDS, type Edge, type Kind, type Plan, type Prize, type Slot, type Way } from './plan.ts';
import { crowdExtra, keepStory, storyLook } from '../../story-cast.ts';
import { driverLook, namesLeft, seatDriver } from '../../persona.ts';

const R = 3.2, FINISH = 13, SEE = 230, NOTICE = 170;
const JAM_PAINT = ['#8a94a3', '#b5523b', '#4d6b57', '#c9b28a'];

interface Cue {
  kind: Kind; on: Slot['on']; risky: boolean; i: number;
  s0: number;
  path: Path; s: number; lane: number; at: XZ; y: number;
  o?: THREE.Object3D; thing?: Thing; stack?: Later<Pile>; who?: Person; pal?: Later<Extra>; fan?: Who; cars: Later<Jam | null>[]; block?: XZ;
  laid: boolean;
  t: number; from?: { x: number; y: number; z: number }; stop: number;
  wide?: number; pace?: number;
  own?: boolean; told: boolean; end: '' | 'got' | 'lost' | 'skip'; k: number; hit: boolean;
}

function street(st: Stage, p: Path, s: number) {
  const q = p.sample(s), along = (h: { dx: number; dz: number }) => Math.abs(h.dx * q.dx + h.dz * q.dz) > 0.8;
  const near = st.ctx.geo.roadsNear(q.at[0], q.at[1], 10, isCarRoad).filter(along);
  const h = near.find((o) => o.road.kind !== 'service') ?? near[0] ?? st.ctx.geo.nearestRoad(q.at[0], q.at[1], 10, isCarRoad);
  const mid = h ? clamp((h.x - q.at[0]) * -q.dz + (h.z - q.at[1]) * q.dx, -4, 4) : 0;
  return { q, mid, width: h?.road.width ?? 10, oneway: !!h?.road.oneway };
}

function rescale(st: Stage, par: number) {
  const k = st.clock, s = st.s;
  if (!k || s.time === undefined) return;
  const more = clockFor(par) - clockFor(k.par);
  k.par = par; s.time = Math.max(1, s.time + more); s.data.given = (s.data.given || 0) + more;
}

export const homeward: MakeHomeward = ({ A, home, leg, forks, rng, force }) => {
  const fresh = (p: Path) => toPath(p.points.map((q) => q.at));
  const stop = home.to, par = driveRate(home.path), first = planFor(A, home.path, rng('home'), force('home')), deal = first.deal;
  let road = home.path, plan = first, split = first.split, shift = 0, arrow = '', other = '', base = par, lostT = 0, moved = 0;
  const use = (p: Path, q: Plan) => {
    road = p; plan = q; split = q.split; shift = split.lanes ? 0 : split.way.length - (split.to - split.from);
    [arrow, other] = forkArrows(p, split.from, split.way, split.side, split.lanes);
  };
  const sideColor = deal === 'errand' ? COLORS.prize : COLORS.good, mainColor = deal === 'errand' ? COLORS.cut : COLORS.alert;

  const c: Common = { text: 'Rush the boxes to Junie', par, enter: (st) => { if (st.s.time !== undefined) st.s.time = st.s.data.given = clockFor(par); } };
  failable(c, { trouble: 'clock', to: stop.lane, yaw: stop.yaw, settle: (st) => { runOf(st).home = { id: 'direct', mark: 0.5, lines: ['Sal: We got here. Let’s not discuss the route.'] }; } });

  let cues: Cue[] = [], edge: Edge, prize: Prize, perk: Perk | undefined, shout: Shout, panel: GaugePanel, stunts: Stunts | null = null;
  let way: Way | null = null, state: 'ahead' | 'open' | 'on' | 'over' = 'ahead', won = false, settled = false;
  let route: Path = road, turns: Turn[] = [], me = 0, off = 0, t = 0, took = 0, limit = 0, credit = 0, count = 0, got = 0, tried = 0, rough = 0, sal = temperFor(), voice = new Voice();
  let honked = -9, jamT = 0, cheers: string[] = [], heard = new Set<Kind>(), praise: Partial<Record<Kind, Line[]>> = {}, later: Line[] = [], asked: Line | undefined;
  let giftKind = '', gift: THREE.Object3D | undefined, prizeAt: Later<Thing> | undefined, ground: Patch | null = null, ready: Cue[] | null = null, started = false, giftAt: XZ = [0, 0], giftY = 0, giftLane = 0, unmark: (() => void) | undefined, stray: Path | null = null, strayT = 0, laneAt = 0;
  const seen = (st: Stage, m: string) => { ((st.s.data.wakeSeen ??= []) as string[]).push(`home-${m}`); };
  const sOf = (q: Cue) => (!q.own && way === 'side' && q.on === 'both' && q.s0 > split.from ? q.s0 + shift : q.s0);
  const live = (q: Cue) => q.on === 'both' || q.on === way;
  const parked = (st: Stage, p: XZ) => st.ctx.services.vehicles.near(p[0], p[1], 3.5).some((v) => v !== st.car && v.owner !== 'activities' && Math.abs(v.speed) < 1);

  function laneFor(st: Stage, p: Path, s: number, i: number) {
    const { mid, width, oneway } = street(st, p, s), half = clamp(width / 2 - 3.2, 0.5, 3);
    const outer = mid + half, inner = mid + (oneway ? -half : Math.max(0, half - 3));
    return (i % 2 ? [inner, outer] : [outer, inner]).find((o) => !parked(st, across(p, s, o))) ?? mid;
  }

  function kerb(st: Stage, p: Path, s: number): XZ | null {
    const { mid, width } = street(st, p, s), S = st.s.sites;
    const safe = (at: XZ) => !st.ctx.geo.roadsNear(at[0], at[1], 25, isCarRoad).some((h) => h.dist < h.road.width / 2 + 3) && road.project(at).d > 7 && split.way.project(at).d > 7;
    for (const k of [1, -1]) for (const out of [4.5, 6.5]) {
      const want = across(p, s, mid + k * (width / 2 + out)), at = S.open(want, 6, 0.6);
      if (dist(at, want) < 8 && safe(at) && !S.fenced(across(p, s, mid), at)) return at;
    }
    return null;
  }

  const hold = (lot: Lot) => {
    if (ground?.set.held) { if (lot.st) ground.join(lot.st); return ground; }
    ground = new Patch(lot, { key: 'wake:home', area: corridor(home.path, 12), layout: `${spotKey(home.path.sample(0).at)}>${spotKey(stop.lane)}:${deal}:${first.slots.map((q) => `${q.kind}${Math.round(q.s)}`).join('.')}` });
    if (!first.split.lanes) ground.set.clear({ parked: true }, corridor(first.split.way, 4.2));
    return ground;
  };

  const friends = new Set<string>();
  function make(st: Stage, slot: Slot, i: number, path = slot.on === 'side' ? split.full : road): Cue {
    const s = slot.s;
    let kind = wakeKind(slot.kind), lane = laneFor(st, path, s, i), at = across(path, s, lane), block: XZ | undefined;
    if (kind === 'rally') { const k = kerb(st, path, s); if (k) at = k; else kind = wakeKind('crew', 'roof'); }
    if (kind === 'jam') {
      const { mid, width } = street(st, path, s), k = i % 2 ? -1 : 1;
      const room = [-25, 0, 25].every((o) => { const c = across(path, s + o, mid); return !st.ctx.geo.roadsNear(c[0], c[1], 14, (r) => isCarRoad(r) && r.kind !== 'service').some((h) => Math.abs(h.dx * path.sample(s).dx + h.dz * path.sample(s).dz) < 0.7); });
      if (width >= 10 && room && !parked(st, across(path, s, mid - k * 2)) && !parked(st, across(path, s - 12, mid - k * 2))) { block = across(path, s, mid + k * Math.min(3.4, width / 2 - 1.8)); lane = mid - k * 2; at = across(path, s, lane); }
      else kind = wakeKind('crew', 'roof');
    }
    const q: Cue = { kind, on: slot.on, risky: slot.risky, i, s0: s, path, s, lane, at, y: st.set.crowd.height(at), cars: [], block, t: 0, stop: s, told: false, end: '', k: 0, hit: false, laid: false };
    if (kind === 'rally') { if (!namesLeft(friendNamer, friends)) friends.clear(); q.fan = crowdExtra(friendNamer, 5200 + i * 41, 'friend', friends); }
    return q;
  }

  const hidden = (q: Cue) => split.lanes && q.on === 'side' && way !== 'side';

  function lay(st: Stage, q: Cue) {
    if (q.laid || q.end || !ground) return;
    q.laid = true;
    const g = ground, id = `${q.kind}${q.i}`, d = q.path.sample(q.s);
    if (q.kind === 'crew' && wakeAllows('crew')) q.stack = pileLater(g, id, q.at, q.y, Math.atan2(d.dx, d.dz), split.lanes && q.on === 'side' ? () => started && live(q) && st.d(q.at) < 80 : undefined);
    if (q.kind === 'jam') jamUp(st, q);
    if (q.fan) {
      const C = st.ctx.services.characters, fan = storyLook(q.fan, C, 'friend'), was = g.set?.get?.<Extra>(id);
      if (was?.p && !keepStory(was.p, fan, C)) was.p.remove();
      q.pal = g.personLater(id, fan, q.at, 'wave', d.at, false, () => started && live(q) && st.d(q.at) < 150);
    }
  }

  function jamUp(st: Stage, q: Cue) {
    const d = q.path.sample(q.s), yaw = Math.atan2(-d.dx, -d.dz), b = q.block!, g = ground!;
    if (st.d(b) < 90 && !g.set.get(`jam${q.i}.0#0`)) return;
    g.set.clear({ traffic: 0 }, { at: b, r: 25 });
    g.set.clear({ parked: true }, { at: b, r: 12 });
    for (let j = 0; j < 2; j++) {
      const p: XZ = [b[0] + d.dx * j * 8, b[1] + d.dz * j * 8];
      q.cars.push(g.jam(`jam${q.i}.${j}`, q.risky ? 'suv' : j ? 'van' : 'sedan', p, yaw + (j ? 0.04 : -0.1), { color: q.risky ? CHIP_CAR.color : JAM_PAINT[(q.i + j) % 4] }, () => started && live(q) && st.d(b) < 100));
    }
  }
  function unjam(q: Cue) {
    for (const c of q.cars) { c.cancel(); if (c.it) ground?.free(c.it, 'leave'); }
    q.cars = [];
  }

  const seated = new WeakSet<object>();
  function greet(q: Cue, st: Stage) {
    q.cars.forEach((c, j) => {
      const v = c.it?.v;
      if (!v || seated.has(v)) return;
      seated.add(v);
      seatDriver(st.ctx.services.characters, v, driverLook(6100 + q.i * 7 + j, 'driver'));
    });
    if (!q.who && q.pal?.it) { q.who = q.pal.it.p; ground?.enlist(q.pal.it); }
  }

  const aboard = (st: Stage, t: Thing, secs: number) => ground!.aboard(t, (o, done) => toss(st, o, st.car!, secs, done));

  function strike(q: Cue) {
    if (q.thing?.used && q.end !== 'got') ground?.settle(q.thing);
    q.o = q.thing = undefined;
    q.stack?.cancel();
    if (q.stack?.it) ground?.free(q.stack.it, 'leave');
    q.stack = undefined;
  }
  function bye(q: Cue, wait: number) {
    q.pal?.cancel();
    if (q.pal?.it) ground?.sendOff(q.pal.it, wait);
    q.pal = q.who = undefined;
  }
  function leave(q: Cue) { strike(q); bye(q, q.end === 'got' ? 3 : 1.5); unjam(q); }

  function layGift(st: Stage) {
    if (deal !== 'errand' || !ground) return;
    dropGift();
    giftLane = laneFor(st, split.full, plan.prize, 0); giftAt = across(split.full, plan.prize, giftLane); giftY = st.set.crowd.height(giftAt);
    const at = giftAt;
    prizeAt = ground.propLater(`prize:${prize.kind}`, prize.kind, at, 0, { after: 'leave', loose: true, size: prize.size, lift: 0.9 }, () => started && way === 'side' && state === 'on' && st.d(at) < 100);
    giftKind = prize.kind;
  }
  function dropGift() {
    prizeAt?.cancel();
    if (prizeAt?.it?.used) ground?.settle(prizeAt.it);
    prizeAt = gift = undefined;
  }

  function reward(st: Stage, dollars: number, secs: number, yay: string) {
    const cash = paid(dollars + (edge.pay > 1 && secs ? 5 : 0), edge), more = secs;
    st.s.bonus += cash;
    if (more) st.grant(more);
    st.s.hud.toast?.(`${yay} ${[cash && `+$${cash}`, more && `+${more} s`].filter(Boolean).join(' · ')}`, 1.6);
  }

  function win(st: Stage, q: Cue) {
    q.end = 'got'; q.k = 0; credit++; count++; got++; tried++;
    sal.soothe(8, t);
    unsay(st, WORDS[q.kind].tell);
    seen(st, `won-${q.kind}`);
    if (q.thing) aboard(st, q.thing, 0.35);
    const pile = q.stack?.it;
    if (pile) pile.smash(st); else { st.burst(q.at, q.kind === 'rally' ? 24 : 0); st.feel(0.25); st.accent(0.5); }
    if (q.kind === 'rally') { honked = -9; q.who?.gesture('cheer', 2.5); q.who?.bark(cheers[q.i % cheers.length]); if (edge.tuba) st.sound('bowl_brass', 0.6); }
    st.sound('collect', 0.7, undefined, 1 + Math.min(got, 8) * 0.05);
    const tip = (q.kind === 'rally' && edge.guitar) || (q.kind === 'roof' && edge.acorn) ? 5 : 0;
    reward(st, (q.risky ? PAY.risky : 0) + tip, q.risky ? 0 : GIFT, WORDS[q.kind].yay);
    if (!st.busy) remark(st, praise[q.kind]?.shift());
  }

  function lose(st: Stage, q: Cue) {
    q.end = 'lost'; q.k = 0; count++; tried++;
    if (unsay(st, WORDS[q.kind].tell)) heard.delete(q.kind);
    seen(st, `lost-${q.kind}`);
    const w = q.who, saw = w ? 0.6 + 0.4 * notice({ x: q.at[0], z: q.at[1] }, w.yaw, { x: st.here[0], z: st.here[1] }, 0.5, 40) : 1;
    const f = sal.note(slipCost(q.kind, q.wide ?? 8, q.pace ?? Math.abs(st.car?.speed ?? 0), q.hit), t, saw, RATTLED);
    credit += salvaged(perk, f);
    const lines = (perk === 'chance' ? STARTLED_LINES : SAL_LINES)[f.mood];
    if (perk === 'chance' && f.mood === 'easy') {
      st.sound('notify', 0.5);
      st.s.hud.toast?.('Sal shrugs it off', 1.8);
      if (q.risky) rough += f.cost;
      if (!st.busy) remark(st, voice.say(lines));
      return;
    }
    st.sound('error', 0.35); st.feel(0.25);
    if (q.risky) {
      rough += f.cost;
      const fine = fineFor(edge.fine, f);
      if (fine > 0) {
        if (st.s.time !== undefined) st.s.time = Math.max(Math.min(st.s.time, 5), st.s.time - fine);
        st.s.hud.toast?.(`Trouble! −${fine} s`, 1.8);
      }
    }
    if (!st.busy) remark(st, f.mood === 'easy' ? WORDS[q.kind].bad : voice.say(lines));
  }

  function skip(q: Cue) { q.end = 'skip'; q.k = 0; leave(q); }

  function offer(st: Stage) {
    state = 'open';
    seen(st, `offer-${deal}`);
    if (deal === 'errand') {
      shout.say(`${prize.name}!`, `${arrow} Detour by ${split.place} · ${other} Sprint ahead`, sideColor, 4.5);
      asked = prize.ask(split.place);
    } else {
      shout.say('Chip’s crew ahead!', `${other} Risky dash · ${arrow} Safe way round`, mainColor, 4.5);
      asked = `Sal: Chip’s crew is on the quick way. Charge through, or sneak round by ${split.place}?`;
    }
    instruct(st, asked, false, Math.max(0, (split.from - me) / 18 - 4));
    st.sound('objective', 0.7); st.feel(0.3);
    unmark = st.s.marker?.({ id: 'wake-home-fork', at: deal === 'errand' ? giftAt : split.way.sample(split.way.length / 2).at, kind: 'package', label: deal === 'errand' ? prize.name : 'Safe way round', color: sideColor });
    if (unmark) st.s.cleanupStep(unmark);
  }

  function take(st: Stage, w: Way) {
    way = w; state = 'on'; took = 0;
    const id = wayId(deal, w);
    seen(st, `take-${id}`);
    for (const q of cues) if (!live(q) && !q.end) skip(q);
    if (w === 'side') {
      route = split.full; turns = turnsOf(route); me = route.project(st.here).s;
      if (split.extra > 0) rescale(st, base + split.extra);
      if (split.lanes) { for (const q of cues) if (q.on === 'side') lay(st, q); layGift(st); }
    } else { unmark?.(); unmark = undefined; dropGift(); }
    st.sound('whoosh_car', 0.6); st.accent(0.8); st.feel(0.3);
    if (asked) unsay(st, asked);
    if (id === 'errand') { shout.say('Quick errand!', `Grab ${prize.the} by ${split.place}`, sideColor); instruct(st, 'Sal: Side quest. My favourite kind of quest.', false); }
    else if (id === 'sprint') {
      limit = sprintTime(split.to - me, perk);
      shout.say('Sprint!', `Clear this stretch in ${limit} s for $${paid(PAY.sprint, edge)}`, mainColor);
      instruct(st, 'Sal: Straight there. Floor it. I’ll hold the boxes with my mind.', false);
    } else if (id === 'dash') {
      shout.say('Charge!', `Each one pays $${paid(PAY.risky, edge)} · slip-ups cost up to ${edge.fine} s`, mainColor);
      instruct(st, 'Sal: Through the middle. Chip’s going to need a moment.', false);
    } else {
      shout.say('The quiet way', `Round by ${split.place} · steady pay, no fines`, sideColor);
      instruct(st, 'Sal: Avoiding conflict. Finally, a sport I’m good at.', false);
    }
  }

  function settle(st: Stage, ok: boolean) {
    if (settled || !way) return;
    settled = true; won = ok;
    const id = wayId(deal, way);
    unmark?.(); unmark = undefined;
    seen(st, `${ok ? 'won' : 'lost'}-${id}`);
    if (id === 'bypass') { reward(st, PAY.bypass, 2, 'Clear sailing!'); st.sound('checkpoint', 0.6); return; }
    count += 1.5;
    if (ok) {
      credit += 1.5;
      st.sound('checkpoint', 0.8); st.sound('cheer', 0.5); st.feel(0.5); st.accent(1.1); st.burst(st.here, 50);
      const cash = paid(id === 'errand' ? PAY.prize : id === 'sprint' ? PAY.sprint : PAY.dash, edge);
      st.s.bonus += cash;
      if (id === 'errand') {
        if (prizeAt?.it) aboard(st, prizeAt.it, 0.4);
        else prizeAt?.cancel();
        prizeAt = gift = undefined;
        const run = runOf(st), h = run.haul;
        let more = '';
        if (prize.box && h && h.got < h.of) { run.haul = { ...h, got: h.got + 1 }; keepSaved(st, h.got + 1, h.of); more = ` · ${h.got + 1}/${h.of} boxes`; }
        shout.say(`${prize.name} aboard!`, `+$${cash}${more}`, sideColor, 3);
        instruct(st, prize.got);
      } else if (id === 'sprint') { st.grant(2); shout.say('Beat the rush!', `+$${cash} · +2 s`, mainColor, 3); instruct(st, 'Text from Junie: Already? I haven’t even practised my surprised face.'); }
      else { shout.say('Gauntlet run!', `+$${cash} · Chip is fuming`, COLORS.gold, 3); instruct(st, 'Text from Chip: This is going in my newsletter.'); }
    } else {
      credit += salvaged(perk, sal.note(30, t, 1, RATTLED)) * 1.3;
      st.sound('error', 0.5); st.feel(0.3);
      shout.say(id === 'errand' ? 'Left it behind' : id === 'sprint' ? 'Too slow' : 'Rough ride', 'On to Junie!', COLORS.alert);
      dropGift();
      instruct(st, id === 'errand' ? prize.gone : id === 'sprint' ? 'Sal: That was more of a brisk stroll.' : 'Sal: Chip’s crew got us. I blame the vibes.');
    }
  }

  function tendChoice(st: Stage, dt: number) {
    if (state === 'over') return;
    if (state === 'ahead') {
      if (me > split.from + 30) { state = 'over'; dropGift(); for (const q of cues) if (q.on !== 'both') skip(q); return; }
      if (split.from - me < NOTICE && t > 1.5 && !cornerBefore(turns, me, split.from)) offer(st);
      return;
    }
    if (state === 'open') {
      if (split.lanes) {
        if (me >= split.from && off < 15) {
          const q = road.sample(me), right = (st.here[0] - q.at[0]) * -q.dz + (st.here[1] - q.at[1]) * q.dx - laneAt;
          take(st, right * -split.side > 0 ? 'side' : 'main');
        } else if (me > split.from + 30) take(st, 'main');
        return;
      }
      const w = split.way.project(st.here);
      if (off > 12 && w.d < 18 && w.s > 10 && w.s < split.way.length - 20) take(st, 'side');
      else if (me > split.from + 40 && off < 20) take(st, 'main');
      else if (off >= 20 && me > split.from) take(st, 'main');
      return;
    }
    took += dt;
    const end = way === 'side' ? split.from + split.way.length : split.to, back = me > end - 12;
    const id = wayId(deal, way!);
    if (!settled) {
      if (id === 'errand') { if (reached(st, giftAt, 5.5 + edge.reach)) settle(st, true); else if (back || me > plan.prize + 50) settle(st, false); }
      else if (id === 'sprint') { if (back) settle(st, true); else if (took > limit) settle(st, false); }
      else if (back) settle(st, id === 'bypass' || rough <= GAUNTLET);
    }
    if (back) state = 'over';
  }

  function launch(st: Stage, q: Cue) {
    const v = st.car!, sp = Math.max(10, Math.abs(v.speed));
    q.from = { x: v.position.x, y: v.position.y + v.size.y, z: v.position.z };
    q.thing = ground!.loose(q.i % 3 === 2 ? 'suitcase' : 'parcel', st.here); q.o = q.thing.o;
    q.o.position.set(q.from.x, q.from.y, q.from.z);
    const bend = turns.find((b) => b.s > me + 20);
    q.path = route; q.s = me + 4; q.stop = Math.min(route.length - 35, me + clamp(sp * 3.4, 50, 85), bend ? Math.max(me + 30, bend.s - 25) : Infinity); q.t = 0;
    const d = route.sample(me), mine = (st.here[0] - d.at[0]) * -d.dz + (st.here[1] - d.at[1]) * d.dx, { mid, width, oneway } = street(st, route, q.stop);
    const half = clamp(width / 2 - 3, 0.6, 3), lo = oneway ? mid - half : mid + 0.3, hi = mid + half;
    q.lane = [mine > (lo + hi) / 2 ? lo : hi, hi, lo].find((o) => !parked(st, across(route, q.stop, o))) ?? (lo + hi) / 2;
    q.at = across(route, q.s, q.lane); q.y = st.set.crowd.height(q.at, v.position.y);
    st.sound('impact_soft', 0.9, undefined, 0.9); st.feel(0.3);
  }

  function slide(st: Stage, q: Cue, dt: number) {
    const o = q.o!, v = st.car!, sp = Math.abs(v.speed);
    const pace = q.t < 1.5 ? sp + 20 : Math.max(0, sp - 3 - (q.t - 1.5) * 5);
    q.s = Math.min(q.stop + 15, route.length - 30, q.s + pace * dt);
    q.at = across(q.path, q.s, q.lane); q.y = st.set.crowd.height(q.at, q.y);
    const b = hop(q.t, q.from!.y - q.y, 1, 4), e = clamp(q.t / 0.5, 0, 1), f = q.from!;
    const float = clamp((q.t - 1.7) * 3, 0, 1);
    o.position.set(f.x + (q.at[0] - f.x) * e, q.y + b.y + float * (0.8 + Math.sin(q.t * 4) * 0.15), f.z + (q.at[1] - f.z) * e);
    o.rotation.y += dt * (pace > 1 ? 7 : 2.4);
    o.scale.setScalar(1.9 * clamp(q.t * 5, 0.1, 1));
  }

  function tendCues(st: Stage, dt: number): { cue?: string; aim?: Cue } {
    const v = st.car!;
    let cue: string | undefined, aim: Cue | undefined;
    for (const q of cues) {
      q.t += dt;
      const s = q.from ? q.s : sOf(q), ahead = s - me;
      if (q.end) {
        if (q.thing || q.stack) strike(q);
        if (q.pal && ahead < -60) bye(q, 0);
        if (q.cars.length && ahead < -40) unjam(q);
        continue;
      }
      if (q.stack?.it && st.d(q.at) < SEE) q.stack.it.sway(t);
      greet(q, st);
      if (q.who) spare(st, q.who);
      if (!live(q)) continue;
      if (q.stack && !q.stack.it && !q.told && ahead < 130) { q.stack.cancel(); q.stack = undefined; q.kind = 'roof'; }
      if (q.kind === 'roof' && !q.from) {
        if (ahead > 30) continue;
        if (cues.some((o) => o.from && !o.end) || (!way && state !== 'over' && me > split.from - 100)) { if (ahead < -60) skip(q); continue; }
        if (ahead < -40 || off > 20 || me > route.length - 110) { skip(q); continue; }
        launch(st, q);
      }
      if (q.from) slide(st, q, dt);
      const gap = (q.from ? q.s : s) - me;
      if (!q.told && off < 30 && (q.from || gap < clamp(Math.abs(v.speed) * 6, 90, 150))) {
        q.told = true; seen(st, q.kind);
        const w = WORDS[q.kind];
        if (!heard.has(q.kind) && state !== 'open') {
          heard.add(q.kind);
          if (!shout.fresh) shout.say(w.big, w.small, q.risky ? COLORS.alert : COLORS.gold, 2.2);
          instruct(st, w.tell, false, Math.max(0, gap / 18 - 3));
        } else if (q.kind === 'jam') st.sound('horn_double', 0.5, q.at);
      }
      let ok = false, over = gap < -12;
      if (q.kind === 'roof') { ok = q.t > 1.3 && reached(st, q.at, R + 0.4 + edge.reach); over = q.t > 1.5 && (gap < -12 || q.t > 14); }
      else if (q.kind === 'crew') ok = reached(st, q.at, R + 0.4 + edge.reach);
      else if (q.kind === 'rally') { ok = gap < 80 + edge.honk && st.d(q.at) < 90 + edge.honk && t - honked < 0.6; over = gap < -20; }
      else {
        if (q.block && !q.hit && reached(st, q.block, 2.4)) { q.hit = true; q.pace = Math.abs(v.speed); }
        if (gap < -8 && !q.hit && off < 14) ok = true;
      }
      if (ok) { win(st, q); continue; }
      if (gap < 15 && gap > -15) q.wide = Math.min(q.wide ?? 99, st.d(q.at));
      if (over) { if (off > 25 && !q.from) skip(q); else lose(st, q); continue; }
      if (!aim && off < 30 && gap < 150) {
        aim = q;
        if (gap < 110) cue = q.kind === 'rally' ? `${WORDS.rally.hint} ${q.fan!.name} ${st.ctx.input.usingPad ? '(L3)' : '(H)'}` : WORDS[q.kind].hint;
      }
    }
    return { cue, aim };
  }

  function steer(st: Stage, aim: Cue | undefined, dt: number): Goal {
    if (off > 25) {
      if ((strayT -= dt) <= 0 || !stray) { stray = st.route(st.here, stop.lane); strayT = 2; }
      return { mode: 'drive', at: stop.lane, race: true, path: stray };
    }
    stray = null;
    const g: Goal = !split.lanes && plan.pilot === 'side' && state === 'open' ? { mode: 'drive', at: stop.lane, race: true, path: split.full } : { mode: 'drive', at: stop.lane, race: true, path: route };
    if (g.path !== route) return g;
    if (split.lanes && state === 'open' && split.from - me < 70) return { ...g, lane: laneAt + (plan.pilot === 'side' ? -split.side : split.side) * 2.5 };
    const run = (s: number) => s - me < 90 && !turns.some((b) => b.s > me - 6 && b.s < s);
    if (deal === 'errand' && way === 'side' && !settled && plan.prize - me < 120 && (!aim || sOf(aim) > plan.prize)) return run(plan.prize) ? { ...g, lane: giftLane } : g;
    if (!aim) return g;
    if (aim.kind === 'rally') return { ...g, honk: sOf(aim) - me < 60 };
    return run(aim.from ? aim.s : sOf(aim)) || aim.kind === 'jam' ? { ...g, lane: aim.lane } : g;
  }

  const copyOf = (p: Path): Plan => ({ ...first, split: { ...first.split, full: first.split.lanes ? p : fresh(first.split.full) } });
  const again = (p: Path) => planFor(A, p, rng('home'), [wayId(deal, first.pilot), ...(force('home')?.split('+').filter((w) => (KINDS as string[]).includes(w)) ?? [])].join('+'));

  function astray(st: Stage, slot: Slot, i: number, path?: Path) {
    const q = make(st, slot, i, path);
    if (q.kind === 'crew' && ground!.seen(q.at, 3)) q.kind = 'roof';
    if (!hidden(q)) lay(st, q);
    return q;
  }

  function follow(st: Stage, own: Path) {
    moved++;
    for (const q of cues) if (!q.end) skip(q);
    for (const q of cues) leave(q);
    dropGift();
    seen(st, 'astray');
    if (!way && own.length > 300) {
      use(own, again(own)); state = 'ahead'; unmark?.(); unmark = undefined;
      if (asked) unsay(st, asked);
      laneAt = street(st, road, split.from).mid;
      if (!split.lanes) { ground!.set.clear({ parked: true }, corridor(split.way, 4.2)); layGift(st); }
      cues = plan.slots.map((q, i) => astray(st, { ...q, kind: q.kind === 'jam' ? 'crew' : q.kind }, i + moved * 24));
    } else {
      if (way && !settled) { settled = true; won = wayId(deal, way) === 'bypass'; }
      state = 'over'; unmark?.(); unmark = undefined;
      const slots: Slot[] = [];
      for (let s = 150, i = 0; s < own.length - 70; s += 160, i++) slots.push({ kind: i % 2 ? 'crew' : 'rally', s: clearSpot(own, s, s - 30, s + 30), on: 'both', risky: false });
      cues = slots.map((q, i) => Object.assign(astray(st, q, i + moved * 24, own), { own: true }));
    }
    route = own; turns = turnsOf(own); me = 0; off = 0; lostT = 0; stray = null;
  }

  function prepare(st: Stage) {
    hold(lotOf(st));
    const copy = fresh(home.path); use(copy, copyOf(copy));
    way = null; state = 'ahead'; started = false; prizeAt = undefined;
    const list = (ready = plan.slots.map((s, i) => make(st, s, i)));
    const busy = new Map<Cue, number>();
    for (const q of list) {
      if (q.kind === 'rally' || !leg?.path) continue;
      const p = q.block ?? q.at, m = leg.path.project(p);
      if (forks?.some((f) => f.project(p).d < 25)) busy.set(q, Infinity); else if (m.d < 25) busy.set(q, m.s);
    }
    let wait = 0;
    const tend = (dt: number) => {
      if (ready !== list) return false;
      if ((wait -= dt) > 0) return;
      wait = 0.5;
      const steps = st.s.plan?.steps, haul = runOf(st).haul;
      const after = !!haul || (!!steps && !!st.s.step && steps.length - steps.indexOf(st.s.step) <= 3);
      const mo = !after && busy.size && steps && steps.length - steps.indexOf(st.s.step) === 4 ? (st.s.data.leader as { at?: XZ } | undefined)?.at : undefined;
      const passed = mo ? Math.min(leg.path.project(mo).s, leg.path.project(st.here).s) - 100 : -Infinity;
      for (const q of list) if (!q.laid && !hidden(q) && (after || (busy.get(q) ?? -Infinity) <= passed) && (!q.fan || st.d(q.at) < 450)) lay(st, q);
      if (after && !prizeAt && deal === 'errand' && !split.lanes) { prize = prizeFor(haul, plan.pick); layGift(st); }
    };
    tend(0);
    during(st, tend);
  }

  const step = beat(c, {
      at: stop.lane, radius: FINISH, on: 'car', music: 'chase',
      heat: () => (state === 'on' && way === 'main' ? 0.9 : state === 'open' ? 0.5 : 0.2),
      start(st) {
        const run = runOf(st);
        perk = run.roused?.perk; edge = edgeOf(run); prize = prizeFor(run.haul, plan.pick); cheers = cheersFor(run.haul);
        hold(lotOf(st));
        let pre = ready; ready = null; started = true;
        if (!pre) { const copy = fresh(home.path); use(copy, copyOf(copy)); prizeAt = undefined; }
        base = par; lostT = moved = 0;
        if (road.project(st.here).d > 25) { const own = st.route(st.here, stop.lane); if (own.length > 250) { pre?.forEach(leave); pre = null; dropGift(); use(own, again(own)); base = driveRate(own); rescale(st, base); } }
        way = null; state = 'ahead'; won = settled = false; route = road; turns = turnsOf(road); stray = null;
        t = took = credit = count = got = tried = rough = jamT = strayT = 0; sal = temperFor(perk); voice = new Voice(rng('temper')); honked = -9; heard = new Set(); asked = undefined;
        praise = Object.fromEntries(Object.entries(WORDS).map(([k, w]) => [k, [...w.good]]));
        const q0 = road.project(st.here); me = q0.s; off = q0.d;
        shout = new Shout(st);
        if (partAllowed('mayhem:stunts')) stunts = new Stunts(st, { curb: ['Sal: Huh. Nature.'], close: ['Sal: Bold. Very bold. I closed my eyes.'], slide: ['Sal: This is the most awake I’ve been all week.'], air: ['Sal: Wheee. Quietly.'] });
        st.reactWith({ horn: [] });
        cues = pre ?? plan.slots.map((s, i) => make(st, s, i));
        for (const q of cues) if (!hidden(q)) lay(st, q);
        if (!split.lanes) ground!.set.clear({ parked: true }, corridor(split.way, 4.2));
        ground!.set.clear({ traffic: 'closed' }, corridor(road, 30, road.length - 110));
        const n = cues.filter((q) => q.on !== 'side').length;
        if (st.clock) st.clock.expect = n * GIFT * 0.75;
        laneAt = street(st, road, split.from).mid;
        gift = undefined;
        if (!prizeAt || giftKind !== prize.kind) {
          giftLane = laneFor(st, split.full, plan.prize, 0); giftAt = across(split.full, plan.prize, giftLane); giftY = st.set.crowd.height(giftAt);
          if (!split.lanes) layGift(st);
        }
        panel = { title: 'The run home', aside: '', gauges: [{ name: 'Style', value: 1 }], ...(edge.note ? { note: edge.note } : {}) };
        st.s.gauges = panel;
        const words = opening(run.haul);
        if (words[1] && run.haul?.treasures?.length) words.reverse();
        st.carry(words.slice(0, 1));
        later = [...words.slice(1), 'Sal: Nobody’s gone this fast for the club in years. Kind of nice.'];
        const head = Math.min(edge.time, Math.max(0, MOST_HEAD - (run.haul?.headstart ?? 0)));
        if (head > 0) { st.grant(head); st.s.hud.toast?.(`Warmed up: +${head} seconds`, 3); }
      },
      tick(st, dt, step) {
        t += dt; shout.tick(dt);
        const v = st.car!, d = st.d(stop.lane);
        if (st.ctx.input.pressed('horn')) honked = t;
        let m = route.project(st.here, Math.max(0, me - 40), me + 120);
        if (m.d > 25) m = route.project(st.here);
        off = m.d; if (off < 150) me = m.s;
        lostT = off > 25 ? lostT + dt : 0;
        if (lostT > 2.5 && moved < 2 && d > 250 && !(state === 'open' && !split.lanes && split.way.project(st.here).d < 30)) follow(st, st.route(st.here, stop.lane));
        if (d > 40) stunts?.tick(dt);
        tendChoice(st, dt);
        gift = prizeAt?.it?.o;
        if (gift && st.d(giftAt) < SEE + 40) { gift.position.y = giftY + 0.9 + Math.sin(t * 3) * 0.2; gift.rotation.y += dt * 2; }
        const { cue, aim } = tendCues(st, dt);
        if (later.length && !st.busy && t > 4 && state !== 'open' && d > 100 && !(aim && sOf(aim) - me < 70)) { st.chat([later.shift()!]); }
        const id = way ? wayId(deal, way) : null, open = state === 'open', on = state === 'on' && !settled;
        const choice = `${arrow} ${deal === 'errand' ? 'Detour' : 'Go round'} or ${other} ${deal === 'errand' ? 'sprint' : 'dash'}`;
        const doing = !on ? undefined : id === 'errand' ? `Grab ${prize.the}` : id === 'sprint' ? `Sprint! ${Math.ceil(limit - took)} s` : id === 'dash' ? 'Charge through' : undefined;
        step.at = on && id === 'errand' ? giftAt : on && way === 'side' && !split.lanes && me < split.from + split.way.length / 2 ? split.way.sample(split.way.length * 0.75).at : stop.lane;
        const shared = offerTurn(st.ctx, turns, route, me, open || d < 50);
        step.progress = open ? choice : shared ? cue ?? doing : driveHint(turnHint(turns, me), cue ?? doing);
        panel.aside = tried ? `${got}/${tried}` : '';
        panel.gauges[0].value = count ? clamp(credit / count, 0, 1) : 1;
        panel.line = open ? (deal === 'errand' ? `${arrow} ${prize.name}, $${paid(PAY.prize, edge)} · ${other} Sprint, $${paid(PAY.sprint, edge)}` : `${other} $${paid(PAY.risky, edge)} a hit, slip-ups cost time · ${arrow} Safe $${paid(PAY.bypass, edge)}`)
          : doing ?? (sal.mood(t) === 'easy' ? `Each good move adds ${GIFT} s` : sal.mood(t) === 'sore' ? 'Sal’s getting nervous' : 'Sal’s gripping the dashboard');
        st.goal = steer(st, aim, dt);

        jamT = d < 30 && Math.abs(v.speed) < 4 ? jamT + dt : 0;
        if (reached(st, stop.lane, FINISH) || jamT > 1) {
          st.burst(stop.lane); st.accent(1); st.feel(0.35); st.sound('checkpoint', 0.7);
          return true;
        }
      },
      finish(st) {
        if (way && !settled) settle(st, wayId(deal, way) === 'bypass');
        const mark = homeMark(credit, count);
        st.rate(mark, WEIGHT);
        runOf(st).home = way ? homecoming(wayId(deal, way), mark, won, prize) : { id: 'roam', mark, lines: ['Sal: We took our own way. I couldn’t find it again.'], tag: 'Own way home' };
        seen(st, 'done');
      },
      close(st) {
        for (const q of [...cues, ...(ready ?? [])]) leave(q);
        cues = []; ready = null; started = false; dropGift(); unmark?.(); unmark = undefined; stunts = null;
        if (asked) unsay(st, asked);
      },
      draw(st, fx) {
        if (state === 'open' || (state === 'on' && way === 'side' && !split.lanes)) {
          if (split.lanes) {
            for (const w of ['side', 'main'] as Way[]) {
              const p = across(road, split.from, laneAt + (w === 'side' ? -split.side : split.side) * 2.8);
              fx.beacon(p[0], p[1], 2.2, w === 'side' ? sideColor : mainColor, w === 'side' ? (deal === 'errand' ? 'collectibles' : 'check') : 'dash', true);
            }
          } else {
            const a = state === 'on' ? Math.max(0, me - split.from) : 0;
            arrows(fx, split.way, a, a + 110, sideColor, t);
            if (state === 'open') {
              const g = split.way.sample(Math.min(22, split.way.length / 3));
              fx.gate(g.at[0], g.at[1], kit.yawTo(g.at, split.way.sample(30).at), 10, sideColor, 'next', split.side);
              arrows(fx, road, split.from, split.from + 70, mainColor, t, 0.7);
            }
          }
        }
        if (deal === 'errand' && !settled && ((state === 'open' && !split.lanes) || (state === 'on' && way === 'side'))) fx.beacon(giftAt[0], giftAt[1], 4, sideColor, 'collectibles', true);
        if (state === 'on' && way === 'main' && !settled) {
          const g = road.sample(split.to);
          fx.gate(g.at[0], g.at[1], kit.yawTo(g.at, road.sample(split.to + 8).at), 12, mainColor, 'next', 0);
        }
        let n = 0;
        for (const q of cues) {
          if (q.end || !live(q) || n >= 2) continue;
          const s = q.from ? q.s : sOf(q);
          if (s - me > 200) continue;
          if (q.kind === 'roof' && !q.from) continue;
          n++;
          if (q.kind === 'jam') {
            const pts: [number, number][] = [];
            for (let k = -35; k <= 15; k += 5) { const p = across(q.path, q.s + k, q.lane); pts.push([p[0], p[1]]); }
            fx.trail(pts, COLORS.good, 2.4, -t * 12, 0.8);
            fx.beacon(q.at[0], q.at[1], 2.4, COLORS.good, 'dash', n === 1);
          }
          else if (q.kind === 'rally') fx.beacon(q.at[0], q.at[1], 1.8, COLORS.gold, 'intro', n === 1);
          else if (q.kind === 'crew') fx.beacon(q.at[0], q.at[1], R, '#ff7a45', 'dash', n === 1);
          else fx.beacon(q.at[0], q.at[1], R, COLORS.gold, 'delivery', true);
        }
        const e = road.sample(Math.max(0, road.length - 12)).at;
        fx.gate(stop.center[0], stop.center[1], kit.yawTo(e, stop.center), clamp(stop.width + 2, 9, 16), COLORS.warm, 'finish', 0);
      },
    });
  return {
    stage(lot) { hold(lot); },
    setup(st) { if (!st.s.plan?.steps || st.s.plan.steps.includes(step)) prepare(st); },
    step,
  };
};
