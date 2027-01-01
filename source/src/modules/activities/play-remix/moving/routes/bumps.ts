import { clamp } from '../../../packs/jobs/rules.ts';
import { FRAGILE, MELTING } from './cargo.ts';
import { forkedKind } from './run.ts';

const riding = (t: number) => Math.max(10, t - 20);

export const bumps = forkedKind('routes-bumps', ['open', 'mid'], {
  fragile: {
    title: 'Handle with care', pitch: 'Dodge the potholes on the direct road, or take the smooth detour',
    cargo: FRAGILE, needs: { fragile: 1.3 }, hazards: ['bump'], count: 4, sting: 1.25,
    short: 'Bumpy road', long: 'Smooth detour',
    said: ['Pothole alley. I’ll just close my eyes.', 'The smooth way. My nerves thank you.'],
    tips: ['potholes, bonus if you dodge them all', 'longer and silky smooth'],
    ouch: { bump: 'Pothole!' },
    bonus: 0.1, tip: 0.08, praise: 'Not one rattle', steady: 0.04, steadyPraise: 'Smooth operator',
    expect: ({ n }) => ({ short: [0.94, n * 1.5], long: [0.99, 0] }),
  },
  rush: {
    title: 'Against the clock', pitch: 'It’s spoiling! Brave the bumpy road or lose time on the smooth one',
    cargo: MELTING, extra: 6, whole: 0.65, fork: { least: 50 }, hazards: ['bump', 'bump', 'works'], count: 4,
    short: 'Quick bumpy road', long: 'Slow smooth road',
    said: ['Fast it is! Thread those potholes!', 'The scenic route. Drive like it owes you money.'],
    tips: ['fast but bumpy', 'smooth, but it keeps spoiling'],
    ouch: { bump: 'Splattered!' },
    bonus: 0.06, tip: 0.06, praise: 'Fresh and flawless', steady: 0.08, steadyPraise: 'Worth the wait',
    expect: ({ short, long, n }) => ({ short: [clamp(0.97 - 0.003 * riding(short)), n * 1.5], long: [clamp(0.99 - 0.003 * riding(long)), 0] }),
    live: (run) => ({
      chose(side) { run.h.setNeeds(run.p, { ...run.p.needs, tip: side === 'long' ? 'Smooth road. Keep a brisk pace before it spoils' : 'Dodge the bumps and keep moving' }); },
    }),
  },
  deadline: {
    title: 'Fashionably early', pitch: 'Beat the clock over the bumps, or play it smooth and cut it fine',
    cargo: FRAGILE, fork: { least: 60 }, hazards: ['bump', 'works'], count: 4, sting: 1.1,
    short: 'Rough shortcut', long: 'Smooth detour',
    said: ['Shortcut! Hold on to something. Hold on to everything.', 'Smooth it is. Let’s hope they wait for us.'],
    tips: ['bumpy, plenty of time', 'smooth, tight on time'],
    bonus: 0.08, tip: 0.08, praise: 'Early and intact', steady: 0.06, steadyPraise: 'Right on cue',
    expect: ({ n }) => ({ short: [0.95, n * 1.5], long: [0.98, 0] }),
    live(run) {
      const { h } = run;
      const due = Math.ceil(run.fork.long.path.length / 10.5 + 10);
      return {
        chose() { h.setDue(run.p, Math.max(15, due - run.p.aboard)); },
        hint: () => (run.side === 'long' && run.p.due !== undefined && !run.p.late ? 'Keep a brisk pace to beat the deadline' : undefined),
      };
    },
  },
});
