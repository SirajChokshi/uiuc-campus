import { dist, type Path } from '../../../graph.ts';
import { BAD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { Arrow } from '../../../play-fix/sting/arrows.ts';
import { DISPATCH } from '../chain/cast.ts';
import type { CaseMaker, CaseRun, Scene, Suspect } from '../contract.ts';
import { along } from '../../../play-world/patrol/keeper.ts';
import { rammed } from '../hard-pursuit-sting/guard.ts';
import { Marks, nameOf, planned, Ribbon, secs, spawnOn, Track } from './kit.ts';
import { planSplit, type SplitPlan } from './plans.ts';
import { chooseTime, SIDES, type Side } from './rules.ts';
import { called, dirOf, dot, heading, scaleOf } from './streets.ts';

interface Half { s: Suspect; side: Side; track: Track; to: string; ribbon: Ribbon; pull: number; arrow: Arrow; hit: () => boolean }

const PULL = 2.5;
const CRY = ['Split up! Meet at the usual bush!', 'Scatter! You go that way, I’ll go the cool way!', 'They can’t chase both of us! I checked!'];
const BYE = { loot: 'Ha! The loot lives to jingle another day!', lookout: 'I’m telling the boss! In great detail!' };

export const split: CaseMaker = (sc) => planned(sc, planSplit, make);

function make(sc: Scene, plan: SplitPlan): CaseRun | null {
  const same = dist(plan.a.sample(15).at, plan.b.sample(15).at) < 6;
  const on = same ? along(sc.sh, sc.routes, plan.a, 14, 'main', 100) - 14 : 0;
  const a = spawnOn(sc, plan.a, 'main', [(same ? 14 : 6) + on]);
  if (!a) return null;
  const b = spawnOn(sc, plan.b, 'partner', [(same ? 0 : 6) + on]);
  if (!b) { sc.dismiss(a); return null; }
  const sh = sc.sh, marks = new Marks(sc), k = Math.max(0.7, scaleOf(sc.atlas)), limit = chooseTime(sc.level);
  const half = (s: Suspect, side: Side, p: Path, to: string): Half => ({ s, side, track: new Track(sc, s, p), to, ribbon: new Ribbon(p, side.color), pull: 0, arrow: new Arrow(sh, s.v, side.color), hit: rammed(sc, s) });
  const pair = [half(a, SIDES.loot, plan.a, plan.aTo), half(b, SIDES.lookout, plan.b, plan.bTo)];
  sc.onEnd(() => { for (const h of pair) h.arrow.drop(); });
  let stage: 'go' | 'choose' | 'chase' = 'go', t = 0, lean = pair[0], gone: Half | null = null;

  const other = (h: Half) => (h === pair[0] ? pair[1] : pair[0]);

  const appeal = (h: Half) => h.s.gap - 25 * dot(dirOf(sc.ride.yaw), heading(sc.me, h.s.d.ahead(25)));

  const part = () => {
    stage = 'choose'; t = 0;
    sc.setPhase('choose'); sc.focus(null);
    sc.clock(limit + 30);
    sc.siren(true);
    sh.music(0.7, 'chase');
    sh.panel.callout('They split up!', WARN, 'You can only catch one');
    sc.speak(a, sh.any(CRY));
    sh.retort(2.6, DISPATCH, `${nameOf(a)} has the loot. ${nameOf(b)} knows the boss.`);
    sc.goal('Pick one: the loot or the lookout');
    for (const h of pair) {
      h.track.go(12);
      h.s.v.honk?.();
      marks.set(h.side.role, () => h.s.at, { kind: h.side.role === 'loot' ? 'suspect' : 'accomplice', label: `${h.side.label}: ${nameOf(h.s)} (${h.side.stake})`, color: h.side.color, mapOnly: true });
    }
  };

  const take = (h: Half, chose = true) => {
    if (stage !== 'choose') return;
    stage = 'chase';
    const o = other(h), { side, s } = h;
    marks.clear();
    sc.choose('split', side.role);
    gone = o; o.s.d.speed = 16;
    if (o.side.alarm) sc.alarm('The lookout warned the crew', o.side.alarm);
    t = 0; lean = h;
    sc.pursue(s, {
      to: h.track.left > 150 ? h.track.onward() : undefined,
      style: side.style, pace: sc.spec.pace * side.pace, toughness: sc.spec.toughness * side.tough, tricks: sc.spec.tricks + side.tricks, noLeads: !side.end.leads,
      title: chose ? `After the ${side.role}!` : 'No more time!', note: !chose ? `Going after the ${side.role}` : side.role === 'loot' ? 'Heavy car, big reward' : 'Fast car, knows the boss',
      goal: side.role === 'loot' ? `Get the loot back from ${s.who.name}` : `Catch ${s.who.name}, the lookout`,
      bars: () => [{ label: side.label, value: 1, text: side.stake, color: side.color }],
      done: (r) => sc.finish(r.caught ? { ...r, leads: 0, ...side.end } : r),
    });
    sh.retort(3, nameOf(o.s), BYE[o.side.role]);
  };

  return {
    start() {
      sc.goal(`Find the accomplices at ${called(sc.atlas, sc.spec.place)}`, a.at);
      sc.radio('There are two of them. One has the loot, the other has the gossip.', true);
    },
    tick(dt) {
      t += dt;
      if (stage === 'chase') {
        if (gone && (t > 12 || gone.track.left < 40)) { sc.dismiss(gone.s); gone = null; } else gone?.track.tick(dt);
        lean.track.tick(dt);
        if (sc.chase && lean.s.d.final && (t > 15 || lean.track.left < 80) && !lean.s.grip?.busy) sc.chase.reroute(null);
        return;
      }
      if (stage === 'go') { sc.aim(a.at); if (Math.min(a.gap, b.gap) < 120 * k) part(); return; }
      for (const h of pair) {
        h.track.tick(dt); h.track.keep(dt);
        h.s.d.speed = clamp(14 - (h.s.gap - 70) * 0.12, 7, 15);
      }
      const [x, y] = pair.map(appeal);
      if (Math.abs(x - y) > 8) lean = x < y ? pair[0] : pair[1];
      const apart = dist(a.at, b.at);
      for (const h of pair) {
        if (h.hit() && t > 1) { take(h); return; }
        const on = h.track.path.project(sc.me), clear = t > 4 && apart > 70 && h.s.gap < 70 && other(h).s.gap - h.s.gap > 40
          && on.d < 25 && sc.ride.speed > 4 && dot(dirOf(sc.ride.yaw), dirOf(h.s.v.yaw)) > 0.5;
        h.pull = clear ? h.pull + dt : Math.max(0, h.pull - dt);
        if (h.pull > PULL) { take(h); return; }
      }
      if (t >= limit) take(lean, false);
    },
    act: { label: () => `Chase the ${lean.side.role} (${lean.side.stake})`, ready: () => stage === 'choose' && t > 1, run: () => take(lean) },
    bars(): Bar[] {
      if (stage !== 'choose') return [];
      return [
        ...pair.map((h) => ({ label: `${h === lean ? '▸ ' : ''}${h.side.label} → ${h.to}`, value: h === lean ? Math.max(0.15, h.pull / PULL) : 0, text: h.side.stake, color: h.side.color })),
        { label: 'Decide', value: 1 - t / limit, text: secs(limit - t), color: BAD, urgent: limit - t < 4 },
      ];
    },
    hint: () => (stage === 'choose' ? `Follow one, or [E] to chase the ${lean.side.role}` : stage === 'go' ? sc.spec.tip : ''),
    paint(fx) {
      for (const h of pair) {
        h.ribbon.draw(fx, sh.dt, stage === 'choose', h.track.s + 5, 70);
        h.arrow.draw(stage === 'choose', h === lean);
      }
    },
    pilot(bold) {
      if (stage !== 'choose') return null;
      const h = pair[bold ? 1 : 0];
      if (t > 6 && lean !== h && dist(a.at, b.at) < 70) lean = h;
      const to = h.track.path.sample(Math.max(0, Math.floor(h.track.s / 20) * 20)).at;
      return { to, stop: false, press: lean === h && t > 3 };
    },
  };
}
