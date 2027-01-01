import { friendly } from '../../../peaceful-story/words.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { reached } from '../../../packs/story/beats.ts';
import type { GaugePanel } from '../../../packs.ts';
import { anim, attempt, mover } from '../../../packs/story/hooks.ts';
import type { Person } from '../../../packs/story/person.ts';
import type { Step } from '../../../plan.ts';
import type { Call, Placed, Variant } from '../contract.ts';
import { startOf } from '../../../play-fix/finale/chase.ts';
import { GOLD, GOOD, task } from '../kit.ts';
import { BUDGET, chaseScore, Rascal, receiptWorth } from './rules.ts';
import { piece } from '../props.ts';
import { claim, putDown, stand } from '../../../play-world/finale/keep.ts';
import { beside, clear, type Gust, mend, outing, pace, Props, recall } from './scene.ts';

interface Set { props: Props; thief: Gust; path: Path }
interface Slip { at: XZ; s: number; o: Placed; off: () => void; state: 'out' | 'got' | 'lost'; left: number }

const par = (c: { heat: number }) => 14 + c.heat * 2.5;

function prepare(c: Call) {
  const props = new Props(c), path = outing(c, c.spot, c.by([75, 85, 95]), 50);
  const thief = props.gust(path.sample(Math.min(4, path.length * 0.2)).at, c.spot);
  thief.loot = stand(c, 'ledger', thief.at, 0, () => piece('ledger'), { size: 1.3, rest: (o) => {
    putDown(o, thief.at, 1.3); o.rotation.set(-Math.PI / 2, thief.yaw, 0, 'YXZ'); o.position.y += 0.12;
  } });
  thief.loot.userData.kept = true;
  thief.pose(0);
  c.data.set = { props, thief, path } satisfies Set;
  c.member().stand(anim(c.st.ctx, 'hands_on_hips', 'idle'), thief.at);
}

function play(c: Call): Step[] {
  if (!c.data.set) prepare(c);
  const set = c.data.set as Set, { props, thief } = set, st = c.st;
  let path = set.path;
  mend(st, path, (p) => { if (!r) path = set.path = p; });
  const n = c.by([2, 4, 4]), worth = receiptWorth(n), life = c.by([8, 7, 6]);
  const drops = Array.from({ length: n }, (_, i) => 6 + (i * Math.min(36, path.length * 0.5)) / n);
  let r: Rascal, me = 0, slips: Slip[] = [], side = 0, want = 0, look = 0, panel: GaugePanel, ally: Person | undefined;
  let helped = false, caught = false, quick = false, after = 0, framed = false, told = false, post: XZ | null = null, posted = 0, kept = 0;
  const count = (k: Slip['state']) => slips.filter((q) => q.state === k).length;
  const unfocus = () => { if (framed) attempt(() => mover(st.ctx).focusCamera?.(null)); framed = false; };
  const hint = () => (st.ctx.input.usingPad ? 'Sprint to outrun the gust' : 'Sprint (Shift) to outrun the gust');

  const drop = (at: XZ, s: number, i: number) => {
    const o = (i % 2 ? 1 : -1) * c.by([1.5, 2.2, 2.8]);
    const to = [o, -o, o / 2].map((k) => beside(path, s, k)).find((q) => clear(st, at, q, 1)) ?? at;
    const p = c.prop('cards', to, i, true);
    p.o.children[0].scale.setScalar(1.4); p.from(at);
    slips.push({ at: to, s, o: p, state: 'out', left: life, off: st.s.marker({ id: `arlo-receipt-${i}`, at: to, kind: 'package', label: `$${worth} receipt` }) });
    st.sound('paper', 0.8, to);
  };
  const take = (q: Slip, by?: Person) => {
    q.state = 'got'; q.off(); q.o.remove(() => (by ? by.at : st.here));
    st.sound('paper', 1, undefined, 1 + count('got') * 0.1); st.sound('coin', 0.4); st.burst(q.at); st.feel(0.15);
  };
  const lose = (q: Slip) => { q.state = 'lost'; q.off(); q.o.remove(); st.sound('gust', 0.5, q.at); };
  const help = () => {
    helped = true;
    if (!ally) return;
    if (c.ally === 'bea') {
      r.pose(1.8, 0.45); thief.puff();
      ally.gesture(anim(st.ctx, 'cheer_jump', 'interact'), 1.2);
      st.sound('cloth', 1); st.burst(thief.at);
      st.say('Bea: I shall be your windbreak, darling! Go!', true);
      st.s.hud.toast('Bea blocked the wind', 2.5);
    } else {
      const s = Math.min(r.end, Math.max(r.s + 16, path.length * 0.7));
      posted = s; post = path.sample(s).at;
      const to = post;
      ally.top = 8;
      ally.walk(to, 8, () => { ally!.watch = false; ally!.stand('sit_ground', thief.at); });
      st.say('Sal: I’ll sit downwind. Things land on me. It’s a gift.', true);
    }
  };

  return [task({ text: 'Chase Arlo’s runaway ledger', icon: 'dash' }, {
    at: thief.at, on: 'foot', music: 'chase', heat: () => (r ? 0.3 + 0.5 * (1 - r.puff) : 0),
    start() {
      ally = c.bringAlly();
      thief.idle = false; thief.puff(16);
      r = new Rascal(path.project(thief.at).s, path.length - 1, c.heat);
      me = startOf(path, st.here, r.s);
      panel = { title: 'Runaway ledger', aside: `$0/$${BUDGET}`, gauges: [{ name: 'Gust', value: 1 }], line: hint(), note: `Snag the $${worth} receipts it drops` };
      st.s.gauges = panel;
      st.sound('gust', 1.2, thief.at); st.feel(0.3);
      st.say(recall(c, 'Arlo: The wind has my ledger! And Gerald’s tire receipt! I’m still blaming squirrels.', 'Arlo: The wind took my ledger and all $28 of balloon receipts! Squirrels, probably.', 'Arlo: Squirrels! Or wind. Either way, that’s my ledger!'), true);
      const arlo = c.member();
      arlo.stand('idle', thief.at); arlo.gesture(anim(st.ctx, 'point', 'interact'), 1);
      framed = true;
      attempt(() => mover(st.ctx).focusCamera?.(() => ({ x: thief.x, y: thief.y + 0.6, z: thief.z }), { seconds: 12 }));
    },
    tick(_st, dt, step) {
      const v = pace(st);
      me = path.project(st.here, Math.max(0, me - 12), me + 30).s;
      const arlo = c.member();
      if (arlo.mode === 'stand' && r.t > 1.5 && st.d(arlo.at) > 6) arlo.follow(() => st.here, 4);
      for (const q of slips) {
        if (q.state !== 'out') continue;
        if (reached(st, q.at, 2.8)) take(q);
        else if ((q.left -= dt) <= 0) lose(q);
      }
      if (!caught) {
        const was = r.halt > 0;
        r.tick(dt, me, v);
        if (!was && r.halt > 0) { thief.puff(); st.sound('paper', 0.8, thief.at); }
        if ((look -= dt) <= 0) {
          look = 0.25;
          const w = r.cornered ? 0 : Math.sin(r.s * 0.32) * 1.1, at = path.sample(r.s + 2).at;
          want = [w, -w, w / 2].find((o) => clear(st, at, beside(path, r.s + 2, o), 0.6)) ?? 0;
        }
        side += (want - side) * Math.min(1, dt * 3);
        const [x, z] = beside(path, r.s, side);
        thief.move(x, z, r.v, dt);
        if (!helped && r.t > 3.5) help();
        if (post && ally && r.end > posted + 0.1 && (dist(ally.at, post) < 4 || r.s > posted - 6)) {
          r.block(posted); ally.bark('Told you. Things land on me.');
          st.s.hud.toast('Sal is waiting downwind', 2.5);
        }
        while (slips.length < n && r.s >= drops[slips.length]) drop(thief.at, r.s, slips.length);
        if (r.tired && !told) { told = true; st.sound('timer_tick', 0.6); arlo.bark(r.cornered ? 'It landed! Grab it!' : 'The wind’s dying! Now!'); }
        if (r.reached(st.d(thief.at))) {
          if (r.slippery) {
            r.slip(); told = false;
            const o = props.prop('flyer', 1.2); o.position.copy(thief.hold); props.pocket(o);
            st.sound('paper', 1); st.sound('gust', 1, thief.at, 1.2); thief.puff(14); st.feel(0.2);
            st.say('Arlo: That’s just the cover page! Another gust!', true);
          } else {
            caught = true; quick = !r.cornered || r.puff < 0.3 || !!post;
            kept = n - slips.length;
            for (const q of slips) if (q.state === 'out') { if (st.d(q.at) < 12) q.left = 4; else lose(q); }
            const loot = thief.loot; thief.loot = null;
            if (loot) { claim(loot); props.pocket(loot); }
            thief.calm(); unfocus();
            st.sound('collect', 0.8); st.accent(0.6); st.burst(thief.at, 20); st.feel(0.3);
            if (quick) st.s.bonus += 10;
            st.say(quick ? 'Arlo: You outran the weather. I’m auditing physics.' : 'Arlo: My ledger! Only lightly weathered.', true);
            if (post && ally) { ally.watch = true; ally.stand('idle'); st.follow(ally, 1, undefined, true); }
          }
        }
      } else after += dt;
      const got = count('got') + kept, out = slips.filter((q) => q.state === 'out');
      panel.aside = `$${got * worth}/$${BUDGET}`;
      panel.gauges[0].value = caught || r.cornered ? 0 : r.puff;
      panel.line = caught ? 'Grab the last receipts before they blow away' : r.tired ? 'Grab the ledger!' : hint();
      if (caught && (!out.length || after > 5)) return true;
      const near = out.sort((a, b) => st.d(a.at) - st.d(b.at))[0];
      const aim = caught || (near && st.d(near.at) < 12 && near.s > me - 4) ? near.at : thief.at;
      step.at = caught ? aim : thief.at;
      step.text = caught ? 'Save the loose receipts' : friendly('Chase Arlo’s runaway ledger');
      step.progress = caught ? `${got}/${n}` : r.tired ? 'Grab the ledger!' : undefined;
      st.goal = { mode: 'walk', at: aim === near?.at || r.tired || st.d(aim) > 13 ? aim : me + 15 < path.length ? path.sample(me + 15).at : aim };
    },
    finish() {
      for (const q of slips) if (q.state === 'out') lose(q);
      const got = count('got') + kept;
      c.result(chaseScore(got, n, quick), { note: got === n ? 'Every receipt recovered' : got ? `$${got * worth} in receipts saved` : 'Ledger back, receipts lost' });
      if (got === n) st.carry(['Arlo: All $28 accounted for. I may cry in columns.']);
    },
    close() {
      unfocus();
      for (const q of slips) if (q.state === 'out') { q.state = 'lost'; q.off(); q.o.remove(); }
      slips = [];
      if (ally) { ally.watch = true; if (ally.visible && ally.mode !== 'follow') { ally.stand('idle'); st.follow(ally, 1, undefined, true); } }
    },
    draw(_st, fx) {
      for (const q of slips) if (q.state === 'out') fx.beacon(q.at[0], q.at[1], 1.3, GOOD, 'collectibles', false);
      if (!caught) fx.beacon(thief.x, thief.z, 1.2, GOLD, 'dash', st.d(thief.at) > 30);
    },
  })];
}

export const ledger: Variant = {
  id: 'ledger', title: 'Ledger blown away', onFoot: true,
  plea: ['Text from Arlo: The wind has my ledger. I suspect squirrel involvement.', 'Text from Arlo: My ledger is touring campus without me. Receipts everywhere.', 'Text from Arlo: My entire fiscal year is airborne. Please hurry.'],
  places: ['Davenport Hall', 'English Building', 'Main Library'],
  par, prepare, play,
  way: () => ({ title: 'Loose pieces', label: 'Paperwork', cues: ['grab', 'honk'], prop: 'acorn', bonus: 2, yays: { grab: 'Filed!', honk: 'Witness!' },
    hint: { grab: 'Grab Arlo’s blown-away stock!' }, intro: { grab: 'Junie: Arlo’s spare acorns blew all the way out here!' },
    praise: { grab: ['Junie: He’ll want that back. He wants everything back.'], honk: ['Junie: Witnesses! Arlo will want statements.'] }, cheers: ['It blew that way!', 'A book just flew past!'] }),
  aboard: 'Arlo: Ledger secured. I’ve added weather to our risk register.',
};
