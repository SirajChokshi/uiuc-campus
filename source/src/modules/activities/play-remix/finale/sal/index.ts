import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import type { GaugePanel } from '../../../packs.ts';
import { go, reached } from '../../../packs/story/beats.ts';
import { type Line } from '../../../packs/story/cast.ts';
import { anim } from '../../../packs/story/hooks.ts';
import { clamp, toPath } from '../../../packs/story/rules.ts';
import { kit, type Step } from '../../../plan.ts';
import type { Call, Member, Placed, Variant } from '../contract.ts';
import { hideIn } from '../../../play-fix/finale/chase.ts';
import { also, fork, GOLD, GOOD, later, mark, prompt, task, useKey } from '../kit.ts';
import { makeProp } from '../../../packs/story/props.ts';
import { rummage, stand, takeAway } from '../../../play-world/finale/keep.ts';
import { Drowse, haulMark, rollMark, rollSpeed } from './rules.ts';
import { extra } from '../../story-cast.ts';

const out = (c: Call) => kit.yawTo(c.stop.center, c.spot);
const allyLine = (c: Call, arlo: Line, bea: Line): Line[] => (c.ally === 'arlo' ? [arlo] : c.ally === 'bea' ? [bea] : []);
const rouse = (c: Call) => { const p = c.member(); p.watch = true; p.stand('idle', c.st.here); return p; };

function runway(c: Call, from: XZ, len: number): Path {
  const { A, stop } = c, side = c.rng() < 0.5 ? 1 : -1;
  for (const k of [side, -side]) for (const o of [6, 3, 10]) {
    const pts: XZ[] = [from];
    for (let d = 10; d <= len; d += 10) {
      const q = A.along(stop, k * d, o + (pts.length % 2) * 2.5);
      if (!A.open(pts[pts.length - 1], q) || A.sites.onRoadway(q) || !c.open(pts[pts.length - 1], q)) break;
      pts.push(q);
    }
    if (pts.length >= 4) return toPath(pts, 2);
  }
  return toPath([from, c.ground(from, len * 0.6, out(c))], 2);
}

const MUMBLE = ['Five more minutes.', 'Is it finals?', 'I’m up. Spiritually.', 'Who invited a tuba?'];

function toot(c: Call, at: XZ): Step {
  const st = c.st, d = new Drowse(c.heat, c.ally === 'bea' ? 0.3 : 0);
  const panel: GaugePanel = { title: 'Tuba alarm', gauges: [{ name: 'Sal awake', value: d.awake }], line: 'Keep tooting before he drifts off' };
  let t = 0, last = -9, n = 0, after = 0;
  const blow = () => {
    if (t - last < 0.4 || d.up) return;
    last = t; d.toot(); n++;
    st.sound('bowl_brass', 0.8, at, 0.9 + n * 0.08); st.feel(0.25); st.emote('interact', 0.5, at);
    c.member().bark(MUMBLE[Math.min(3, Math.floor(d.awake * 4))]);
    if (d.up) {
      rouse(c).gesture(anim(st.ctx, 'startle', 'cheer'), 1.5);
      st.say(['Sal: I’m awake! The whole block is awake!'], true);
      c.result(clamp(1.1 - t / 14, 0.5, 1), { choice: 'bold', note: 'Woken by tuba' });
    }
  };
  return task({ text: 'Toot Sal awake with the tuba' }, {
    at, on: 'foot', hide: () => true,
    start() { st.s.gauges = panel; prompt(st, 'Toot the tuba', () => !d.up && st.d(at) < 5, blow); },
    tick(_s, dt, step) {
      t += dt;
      if (d.up) { st.goal = { mode: 'wait', at: st.here }; return (after += dt) > 1.4; }
      d.tick(dt); panel.gauges[0].value = d.awake;
      step.progress = `Toot ${useKey(st)}`;
      st.goal = { mode: st.d(at) < 4 ? 'use' : 'walk', at };
    },
  });
}

function coffee(c: Call): Step[] {
  const st = c.st;
  (c.data.cup as Placed).remove(() => st.here);
  st.get(c.data.pal)?.bark('Extra shot. He’ll need it.');
  return [
    go({ at: c.spot, act: 'Hand Sal his coffee', gesture: 'handoff', text: 'Bring Sal his coffee', icon: 'coffee', radius: 3.5,
      done: () => { st.sound('drink'); rouse(c).gesture('drink', 2.5); st.say(['Sal: Oh. Coffee. You’re a beautiful person.'], true); c.result(0.9, { choice: 'safe', note: 'Gently caffeinated' }); } }),
  ];
}

const snooze: Variant = {
  id: 'snooze', title: 'Sal overslept again', onFoot: true,
  places: ['Illini Tower', 'Bromley Hall', 'Presby Hall', 'Sherman Hall'],
  plea: ['Text from Sal: awake. mostly. resting my eyes outside.', 'Text from Sal: zzz', 'Text from Sal: this is sal’s autoresponder. sal is deeply asleep.'],
  par: (c) => 16 + c.heat * 2,
  prepare(c) {
    const p = c.member(), y = out(c);
    p.watch = false; p.stand('sit_ground');
    c.data.horn = c.ground(c.spot, 4, y + 1.3);
    c.data.tuba = c.prop('tuba', c.data.horn, y);
    c.data.cafe = c.ground(c.spot, c.ally === 'arlo' ? 14 : c.by([24, 30, 36]), y - 1.3);
    c.data.pal = extra('Bree', 5521, 'friend');
    c.extra(c.data.pal, c.ground(c.data.cafe, 1.8, y - 1.3), 'idle', c.spot);
    c.data.cup = c.prop('bag', c.data.cafe, 0, true);
  },
  play(c) {
    let pick: 'bold' | 'safe' = 'bold';
    return [
      also(fork(c, { text: 'Wake Sal: tuba or coffee?', lines: ['Junie: He’s out cold. Blast the tuba, or do it nicely with coffee?', ...allyLine(c, 'Arlo: I pre-ordered a coffee. Budgeted and everything.', 'Bea: Allow me to warm up the tuba with a soliloquy.')],
        options: [{ id: 'bold', at: c.data.horn, act: 'Blast the tuba', icon: 'bolt', color: '#ff7a45' }, { id: 'safe', at: c.data.cafe, act: 'Grab Sal a coffee', icon: 'coffee', color: GOOD }],
        pick: (id) => { pick = id; } }), { tick: () => { if (c.st.onFoot) c.bringAlly(); } }),
      later(c.st, () => (pick === 'bold' ? [toot(c, c.data.horn)] : coffee(c))),
    ];
  },
};

const roller: Variant = {
  id: 'roller', title: 'Runaway suitcase', onFoot: true,
  places: ['Ice Arena', 'Huff Hall', 'Evans Hall', 'Busey Hall', 'Bromley Hall'],
  plea: ['Text from Sal: my suitcase rolled off again. it has ambitions.', 'Text from Sal: suitcase is loose. it’s faster than yesterday.', 'Text from Sal: the suitcase and i have split up. it took everything.'],
  par: (c) => 14 + c.heat * 3,
  way: () => ({ title: 'Street cred', label: 'Salvage', cues: ['grab'], prop: 'suitcase', icon: 'delivery', bonus: 2, yays: { grab: 'Salvaged!' },
    hint: { grab: 'Grab what fell off Mo’s truck' }, praise: { grab: ['Junie: Mo’s tailgate strikes again!'] } }),
  prepare(c) {
    c.prop('boxes', c.ground(c.spot, 2.5, out(c) + 1.5));
    const path: Path = (c.data.path = runway(c, c.ground(c.spot, 6, out(c)), c.by([50, 60, 70]))), q = path.sample(0);
    const o: THREE.Object3D = (c.data.case = stand(c, 'suitcase', q.at, Math.atan2(-q.dx, -q.dz), () => { const m = makeProp('suitcase'); m.children[0].castShadow = false; return m; }, { size: 1.1 }));
    o.position.y = c.st.set.crowd.height(q.at);
  },
  play(c) {
    const st = c.st, path = c.data.path as Path, par = roller.par(c);
    let o: THREE.Object3D, s = 0, t = 0, at: XZ = path.sample(0).at, off = () => {}, drops: { at: XZ; o: Placed; got: boolean }[] = [];
    let pal: ReturnType<Call['bringAlly']>;
    const drag = c.ally === 'arlo' ? 0.85 : 1;
    const place = () => { const q = path.sample(s); at = q.at; o.position.set(at[0], st.set.crowd.height(at), at[1]); o.rotation.set(0, Math.atan2(-q.dx, -q.dz), Math.sin(t * 14) * 0.08); };
    return [task({ text: 'Catch Sal’s runaway suitcase', lines: ['Sal: There it goes! My toothbrush lives in there.', ...allyLine(c, 'Arlo: I wedged a receipt in its wheel. It’s slower now!', 'Bea: I’ll gather whatever falls out. Go, be the hero!')] }, {
      at, on: 'foot', music: 'chase',
      open() {
        o = c.data.case; place();
        off = st.s.marker({ id: 'finale-suitcase', at: () => at, kind: 'package', label: 'Sal’s suitcase' });
        drops = [0.3, 0.6].slice(0, c.heat ? 2 : 1).map((k) => { const q = path.sample(path.length * k).at; return { at: q, o: c.prop('bag', q, k, true), got: false }; });
        for (const d of drops) d.o.o.visible = false;
        c.cleanup(() => { if (o.parent) o.rotation.z = 0; off(); });
      },
      start() {
        pal = c.bringAlly();
        if (pal && c.ally === 'bea') { const d = drops[0]; pal.walk(d.at, 6, () => { if (!d.got) { d.got = true; d.o.remove(() => pal!.at); st.sound('pickup', 0.6); } st.follow(pal!, 1); }); }
      },
      tick(_s, dt, step) {
        t += dt;
        const gap = st.d(at);
        if (t > 0.6) s = Math.min(path.length, s + rollSpeed(gap, t, c.heat, drag) * dt);
        place();
        for (const d of drops) {
          if (d.got) continue;
          d.o.o.visible = path.project(d.at).s < s;
          if (d.o.o.visible && reached(st, d.at, 2.6)) { d.got = true; d.o.remove(() => st.here); st.sound('collect', 0.6); st.burst(d.at); }
        }
        step.at = at; step.progress = s >= path.length ? 'It stopped!' : `${Math.round(gap)} m ahead`;
        st.goal = { mode: 'walk', at: path.sample(Math.min(path.length, s + 2)).at };
        return t > 1.5 && reached(st, at, 2.4);
      },
      finish() {
        takeAway(o, () => st.here); off();
        st.sound('pickup'); st.burst(at, 20); st.feel(0.25); st.emote(anim(st.ctx, 'pick_up', 'interact'), 1);
        const got = drops.filter((d) => d.got).length;
        for (const d of drops) if (!d.got) d.o.remove();
        c.result(rollMark(t, par - 4) * 0.75 + haulMark(got, drops.length) * 0.25, { note: 'Suitcase caught' });
        st.say([t < par ? 'Sal: Most cardio I’ve watched all week.' : 'Sal: You got it. Eventually. Like me with most things.'], true);
      },
      close() { if (o.parent) o.rotation.z = 0; off(); },
      draw: (_s, fx) => fx.beacon(at[0], at[1], 1.6, GOLD, 'bag'),
    })];
  },
};

const DUDS = ['Sal: That’s a spoon. Keep it.', 'Sal: Oh, my other other charger.', 'Sal: Kofi’s umbrella. Of course.', 'Sal: Just vibes in that one.'];

const keys: Variant = {
  id: 'keys', title: 'Sal lost his keys', onFoot: true,
  plea: ['Text from Sal: lost my keys. in one of these boxes. probably.', 'Text from Sal: keys still missing. boxes multiplying.', 'Text from Sal: i founded this club to find my keys. update: no keys.'],
  par: (c) => 15 + c.heat * 3,
  prepare(c) {
    const n = c.by([4, 5, 6]), y = out(c), spots: XZ[] = [];
    for (let i = 0; i < n * 3 && spots.length < n; i++) {
      const q = c.ground(c.spot, 8 + (i % 3) * 6, y + (i - n / 2) * 0.75 + (i >= n ? 0.4 : 0));
      if (spots.every((o) => dist(o, q) > 5)) spots.push(q);
    }
    c.data.boxes = spots.map((at, i) => ({ at, o: c.prop('box', at, i), open: false }));
    c.data.right = hideIn(spots, c.stop.curb, c.rng);
  },
  play(c) {
    const st = c.st, boxes = c.data.boxes as { at: XZ; o: Placed; open: boolean; off?: () => void }[], right = boxes[c.data.right];
    const panel: GaugePanel = { title: 'Key hunt', gauges: [{ name: 'Jingle', value: 0 }], line: 'Listen for the jingle' };
    let wrong = 0, ring = 0, found = false, aim = boxes[0], pal: ReturnType<Call['bringAlly']>;
    const search = (b: (typeof boxes)[number], by?: () => XZ) => {
      if (b.open || found) return;
      b.open = true; b.off?.(); rummage(b.o);
      if (b === right) { found = true; st.sound('unlock_reward', 0.8); st.burst(b.at, 30); st.feel(0.3); return; }
      st.sound('drop', 0.7, b.at);
      if (!by) { st.emote(anim(st.ctx, 'pick_up', 'interact'), 0.8, b.at); st.say([DUDS[wrong % DUDS.length]], true); wrong++; }
    };
    return [task({ text: 'Find Sal’s keys in the boxes', lines: ['Sal: Shake ’em. The right one jingles.', ...allyLine(c, 'Arlo: I’ll rule out the ones labeled “definitely not keys.”', 'Bea: I sense drama in one of these. Follow my instincts.')] }, {
      at: c.spot, on: 'foot',
      open() {
        boxes.forEach((b, i) => {
          b.off = st.s.marker({ id: `finale-box-${i}`, at: b.at, kind: 'package', label: 'Search box' });
          st.s.cleanupStep(b.off);
          prompt(st, 'Shake the box', () => !b.open && !found && st.onFoot && st.d(b.at) < 3, () => search(b));
        });
      },
      start() {
        st.s.gauges = panel; pal = c.bringAlly();
        const dud = boxes.find((b) => b !== right);
        if (pal && dud && c.ally === 'arlo') pal.walk(dud.at, 6, () => { search(dud, () => pal!.at); st.follow(pal!, 1); });
      },
      tick(_s, dt, step) {
        if (found) return true;
        const d = st.d(right.at), near = clamp(1 - d / 25, 0, 1);
        panel.gauges[0].value = near;
        panel.line = near > 0.75 ? 'Loud jingle!' : near > 0.4 ? 'Faint jingle…' : 'Quiet here';
        if ((ring -= dt) <= 0 && d < 25) { ring = 1.6 - near; st.sound('coins', 0.2 + near * 0.6, right.at, 1.3); }
        const left = boxes.filter((b) => !b.open);
        if (aim.open || !c.data.aimed) { c.data.aimed = true; aim = [...left].sort((a, b) => st.d(a.at) + dist(a.at, right.at) - st.d(b.at) - dist(b.at, right.at))[0]; }
        step.at = c.ally === 'bea' ? right.at : c.spot;
        step.progress = `${left.length} boxes left`;
        st.goal = { mode: st.d(aim.at) < 2.6 ? 'use' : 'walk', at: aim.at };
      },
      finish() {
        c.result(clamp(1 - wrong * 0.15, 0.5, 1), { note: 'Keys found at last' });
        st.say(['Sal: My keys! Years of searching. What do I do with my life now?'], true);
      },
      hide: () => c.ally !== 'bea',
      draw(_s, fx) { for (const b of boxes) if (!b.open) mark(st, fx, b.at, 'delivery', c.ally === 'bea' && b === right ? GOOD : GOLD); },
    })];
  },
};

export const sal: Member = {
  who: 'sal', color: '#ffb84d', icon: 'coffee',
  places: ['Illini Tower', 'Bromley Hall', 'Presby Hall', 'Evans Hall', 'Busey Hall', 'Sherman Hall', 'Ice Arena', 'Huff Hall'],
  theme: { name: 'The Founder’s Lounge', claim: 'Sal: First one in picks the vibe. I’m thinking… lounge.', perk: 'Easier rescues from here on' },
  aboard: 'Sal: I got here early. Then I napped. Balance.',
  withChip: 'Sal: Heated seats? Chip, you get me.',
  load: 'boxes',
  stunts: { curb: ['Sal: Shortcut. I respect a shortcut.'], air: ['Sal: Oh look. Altitude.'], slide: ['Sal: Wheee. That was my excited voice.'] },
  banter: { crash: ['Sal: I wasn’t asleep. I was bracing.'], fast: ['Sal: Gerald can do this? Since when?'] },
  variants: [snooze, roller, keys],
};
