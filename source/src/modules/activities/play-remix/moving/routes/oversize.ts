import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import { COOL } from '../../../packs/jobs/panel.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { FLOATS, TALL, WIDE } from './cargo.ts';
import type { Roads } from '../../../packs/jobs/roads.ts';
import { roadAt, type Fork } from './fork.ts';
import { forkedKind } from './run.ts';
import { castLook } from '../../persona.ts';

const expect = ({ n }: { n: number }) => ({ short: [0.95, n * 1.5] as [number, number], long: [0.98, 0] as [number, number] });
const CHEERS = 3, CHEER = 0.03;

function stands(fork: Fork, roads: Roads) {
  const b = fork.long, a = b.gate.s + 40, z = b.to - 30, out: { at: XZ; s: number; spots: XZ[] }[] = [];
  for (let i = 0; i < CHEERS && z > a; i++) {
    const s = a + ((z - a) * (i + 0.5)) / CHEERS, q = b.path.sample(s), hit = roadAt(roads, q.at, q.dx, q.dz);
    if (!hit) continue;
    const yaw = yawFromDir(q.dx, q.dz), c: XZ = [hit.x, hit.z];
    const spot = roads.verge(c, yaw, hit.road.width, 1, 1) ?? roads.verge(c, yaw, hit.road.width, -1, 1);
    if (!spot) continue;
    out.push({ at: c, s, spots: [-1.2, 0, 1.2].map((d): XZ => [spot[0] + q.dx * d, spot[1] + q.dz * d]).filter((p) => !roads.sites.blocked(p, 0.3)) });
  }
  return out;
}

export const oversize = forkedKind('routes-oversize', ['open', 'mid'], {
  wide: {
    title: 'Wide load', pitch: 'Squeeze through the shortcut, or take the long open road',
    cargo: WIDE, fork: { wide: true }, hazards: ['works', 'squeeze', 'works'], count: 4, reach: 1.2,
    short: 'Tight shortcut', long: 'Wide open road',
    said: ['The shortcut? With this? Everybody breathe in!', 'The long way. Plenty of elbow room. I approve.'],
    tips: ['short but narrow, bonus if clean', 'longer, no obstacles'],
    ouch: { squeeze: 'Too wide!', works: 'Clipped a barricade!' },
    bonus: 0.1, tip: 0.08, praise: 'Threaded the needle', steady: 0.03, steadyPraise: 'Room to spare', expect,
  },
  tall: {
    title: 'Tall order', pitch: 'Duck under the arches on the shortcut, or go the long way',
    cargo: TALL, fork: { wide: true }, hazards: ['arch', 'works', 'arch'], count: 4, reach: 1,
    short: 'Low-arch shortcut', long: 'Open-sky road',
    said: ['There are party arches down here. Duck! Can furniture duck?', 'Open sky all the way. Sensible.'],
    tips: ['slow under arches for a bonus', 'longer, clear overhead'],
    ouch: { arch: 'Too tall, too fast!' },
    bonus: 0.1, tip: 0.08, praise: 'Heads down, hero', steady: 0.03, steadyPraise: 'Standing tall',
    expect: ({ n }) => ({ short: [0.95, n * 2.5], long: [0.98, 0] }),
  },
  parade: {
    title: 'Parade float', pitch: 'Wave to the fans on the parade route, or cut through the works',
    cargo: FLOATS, fork: { wide: true }, hazards: ['works', 'bump', 'works'], count: 3, reach: 1.2,
    short: 'Back-street cut', long: 'Parade route',
    said: ['Skipping the fans? Bold. Mind the roadworks!', 'Parade time! Roll past the fans nice and slow.'],
    tips: ['quick, through roadworks', 'slow past fans for cheers'],
    bonus: 0.08, tip: 0.08, praise: 'Sneaky and spotless', steady: 0,
    expect: ({ n }) => ({ short: [0.95, n * 1.5], long: [0.98, CHEERS * 2], along: CHEERS * CHEER }),
    folk: (fork, roads) => stands(fork, roads).flatMap((g) => g.spots.map((at) => ({ at, face: g.at, anim: 'cheer' as const, or: 'wave' as const }))),
    live(run) {
      const { h, fork } = run, sh = h.sh;
      const fans: { at: XZ; s: number; folk: Figure[]; done: boolean; off?: () => void }[] = [];
      let got = 0;
      const next = () => fans.find((f) => !f.done);
      return {
        began() {
          for (const { at: c, s, spots } of stands(fork, h.roads)) {
            if (!h.staged && dist(c, h.here) < 60) continue;
            const folk: Figure[] = [];
            for (const p of spots) {
              const f = sh.person(p, kit.yawTo(p, c), castLook(kit.student(h.rng, { outfit: 'casual', backpack: false }), { role: 'spectator' }), 'cheer', 'wave');
              if (f) { f.watch(sh.ride); folk.push(f); h.cleanup(() => sh.dismiss(f, 'wave', 1)); }
            }
            fans.push({ at: c, s, folk, done: false });
          }
        },
        chose(side) {
          if (side !== 'long') return;
          for (const f of fans) f.off = h.mark({ at: f.at, label: 'Fans', r: 14, color: COOL, icon: 'music', pilot: false, hit: () => {
            f.done = true;
            if (h.motion.speed > 12) { sh.panel.callout('Too fast to wave', '#fff', 'The fans saw a blur', true); return; }
            got++; h.credit(CHEER, 'The crowd loves it!'); sh.sound('cheer', 0.7);
            sh.burst('confetti', sh.s.ground(f.at, 3), { count: 30, color: '#ff5f05' });
            for (const p of f.folk) p.act('cheer');
          } });
        },
        hint: () => (run.side === 'long' && next() ? 'Ease off past each group of fans to win cheers' : undefined),
        bars: () => (run.side === 'long' && fans.length ? [{ label: 'Cheers', value: got / fans.length, text: `${got}/${fans.length}`, color: COOL }] : []),
        pilot() {
          const f = run.side === 'long' ? fans.find((o) => !o.done && o.s > run.s - 5) : undefined;
          return f && f.s - run.s < 70 ? { cruise: f.s - run.s < 45 ? 8.5 : 12, moment: f.s - run.s < 30 ? 'fans' : undefined } : undefined;
        },
      };
    },
  },
});
