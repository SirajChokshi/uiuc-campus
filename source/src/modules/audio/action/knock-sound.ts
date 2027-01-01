import { group, loopGroup } from '../catalog.ts';
import type { Synth } from '../dsp.ts';
import { rustle, texture, arc } from './foley-sound.ts';
import { crunch, hiss, strike, thump } from './impact-sound.ts';
import { add, band, blank, burst, decay, glue, grit, lay, modes, resonate, shape, smear, taper, unit, wander, type Mode } from './kit.ts';
import { done, grind, knocks, scatter } from './tire-sound.ts';

type Hits = [number, number][];
const def = group('Light knocks', { level: 0.06, vars: 4, jitter: 0.08, range: 6, gap: 0.12, rate: 24000 });

const end = (s: Synth, crest = 4.5) => glue(taper(s).filter('hp', 45).filter('lp', 6000), crest);
const double = (s: Synth, gap = 0.04, a = 0.4): Hits => [[0.002, 1], [gap * s.rand(0.6, 1.5), a * s.rand(0.6, 1.3)]];
const chatter = (s: Synth, t: number, span: number, n: number): Hits => Array.from({ length: n }, (_, i) => { const u = i ? s.rng() ** 1.5 : 0; return [t + u * span, (1 - u * 0.8) * s.rand(0.4, 1)]; });
const tuned = (s: Synth, f: number, ratios: readonly number[], secs: number): Mode[] => ratios.flatMap((r, i) => [1, 1.05].map((k): Mode => {
  const hz = f * r * k * s.rand(0.96, 1.04);
  return [hz, Math.max(1, (Math.PI * hz * secs) / (1 + i * 0.6)), (r ** 0.6) * s.rand(0.6, 1.2) / (1 + i * 0.15)];
}));
function ring(s: Synth, hits: Hits, bank: readonly Mode[], g: number, len = 0.004, a = 0.002) {
  const x = blank(s);
  for (const [t, v] of hits) burst(s, x, t, len, v, a);
  lay(s, resonate(x, s.rate, bank), g);
}
const PLATE = [1, 1.59, 2.14, 2.65, 3.16, 3.9, 4.7], BAR = [1, 2.76, 5.4, 8.9], BOARD = [1, 2.6, 4.1, 5.6];
function rub(s: Synth, lo: number, hi: number, q: number, env: (t: number) => number, g: number, perSec = 5000) {
  const w = wander(s, 45), e = (t: number) => env(t) * Math.max(0.15, 1 + 0.8 * w(t));
  const x = add(smear(s, grit(s, blank(s), perSec, e, 1.3), 0.0025), shape(band(s, (lo * hi) ** 0.5, 0.6), s.rate, (t) => e(t) * 0.12));
  lay(s, resonate(x, s.rate, modes(s, lo, hi, 14, q, 0.1, 0.7)), g);
}

def('nudge_body', 'Weight of a car rocking on its springs after a light knock', 0.45, (s) => {
  thump(s, 0, s.rand(58, 75), s.rand(0.04, 0.06), 1); hiss(s, 260, 0.8, 0.5, decay(0, 0.035, 0.008));
  strike(s, chatter(s, s.rand(0.03, 0.07), 0.15, 6), 300, 1600, 5, 0.18, 0.003, 6); end(s);
}, { level: 0.05 });
def('nudge_bumper', 'Plastic bumper covers knocking together', 0.5, (s) => {
  const f = s.rand(150, 210), h = double(s, 0.05);
  thump(s, 0, 90, 0.03, 0.7); ring(s, h, tuned(s, f, PLATE, 0.025), 1.1, 0.005);
  strike(s, h, 500, 2200, 5, 0.5, 0.003, 7); crunch(s, 0.01, 0.05, 700, 900, 3000, 3, 0.18, 0.002); end(s);
});
def('nudge_stone', 'Bumper meeting a masonry wall', 0.6, (s) => {
  thump(s, 0, s.rand(65, 85), 0.04, 1); ring(s, double(s, 0.03, 0.3), tuned(s, s.rand(130, 170), PLATE, 0.018), 0.7);
  hiss(s, 500, 0.7, 0.5, decay(0.002, 0.025, 0.004));
  texture(s, s.rand(800, 1100), 0.8, 5000, 0.3, arc(0.03, s.rand(0.3, 0.45), 0.15), 0.003, 1); end(s);
});
def('nudge_post', 'Light knock against a metal post', 0.8, (s) => {
  const h = double(s, 0.03, 0.35);
  thump(s, 0, 100, 0.025, 0.5); ring(s, h, tuned(s, s.rand(240, 360), BAR, s.rand(0.03, 0.05)), 0.4, 0.004, 0.002);
  strike(s, h, 600, 3200, 14, 0.9, 0.003, 10); strike(s, chatter(s, 0.05, 0.2, 6), 1200, 3500, 12, 0.15, 0.002, 6); end(s);
}, { level: 0.055 });
def('nudge_box', 'Hollow metal box or bin bonging softly', 0.8, (s) => {
  const h = double(s, 0.09, 0.45), f = s.rand(120, 180);
  thump(s, 0, f * 0.65, 0.045, 0.7); ring(s, h, modes(s, f, f * 14, 18, 14, 0.3, 0.7), 1.1, 0.007, 0.003);
  strike(s, chatter(s, 0.1, 0.25, 6), 500, 2200, 10, 0.3, 0.003, 8); end(s);
});
def('nudge_trunk', 'Dull thud against a tree trunk', 0.8, (s) => {
  thump(s, 0, s.rand(70, 90), 0.045, 1.1); hiss(s, 320, 0.7, 0.9, decay(0.002, 0.04, 0.006)); strike(s, chatter(s, 0.004, 0.08, 6), 250, 1200, 4, 0.4, 0.005, 6);
  texture(s, 1200, 0.6, 5000, 0.2, arc(s.rand(0.06, 0.14), 0.55, 0.35), 0.008); end(s);
});
def('nudge_brush', 'Nosing into a hedge or bush', 0.8, (s) => {
  const e = arc(0, s.rand(0.55, 0.75), 0.12, 1.3);
  rustle(s, 0, s.rand(0.6, 0.75), 1, 1300); texture(s, 700, 0.7, 6000, 0.6, e, 0.01, 0.4);
  strike(s, chatter(s, 0.05, 0.4, 7), 500, 1500, 5, 0.2, 0.003, 5); end(s);
}, { level: 0.045 });
def('nudge_wood', 'Boards knocking under a bumper', 0.6, (s) => {
  const f = s.rand(190, 270), h = double(s, 0.06, 0.5);
  thump(s, 0, 100, 0.03, 0.6); ring(s, h, tuned(s, f, BOARD, 0.014), 1); hiss(s, 700, 0.7, 0.4, decay(0.002, 0.02, 0.003)); ring(s, chatter(s, 0.08, 0.25, 6), tuned(s, f * 1.4, BOARD, 0.015), 0.35);
  strike(s, h, 500, 2000, 7, 0.4, 0.003, 6); end(s);
});
def('nudge_fence', 'Wire fence rattling after a nudge', 0.9, (s) => {
  thump(s, 0, 110, 0.025, 0.4); strike(s, chatter(s, 0.002, s.rand(0.5, 0.7), 36), 500, 3500, 14, 1, 0.002, 12);
  rub(s, 600, 2400, 8, decay(0.002, 0.15, 0.01), 0.3); end(s);
}, { level: 0.05 });

const drag = (s: Synth, d = 0.6) => { const l = d * s.rand(0.8, 1.15); return arc(0, l, s.rand(0.12, 0.22), 1.5); };
def('grazed_paint', 'Paint squeaking and scraping along another car', 0.8, (s) => {
  const e = drag(s);
  lay(s, shape(grind(s, false, s.rand(0.7, 0.9)), s.rate, e), 1); rub(s, 300, 1500, 8, e, 0.6); end(s);
}, { level: 0.045 });
def('grazed_stone', 'Bodywork rasping along masonry', 0.8, (s) => {
  const e = drag(s, 0.65);
  texture(s, s.rand(700, 950), 0.8, 6000, 1, e, 0.006, 0.7); rub(s, 200, 900, 3, e, 0.6); end(s);
}, { level: 0.045 });
def('grazed_post', 'A post catching and ticking along the flank', 0.7, (s) => {
  const e = arc(0, s.rand(0.35, 0.5), 0.25);
  ring(s, [[0.002, 1], [s.rand(0.15, 0.25), 0.7]], tuned(s, s.rand(230, 330), BAR, 0.05), 0.7); rub(s, 500, 2800, 10, e, 1, 3000); end(s);
}, { level: 0.045 });
def('grazed_wood', 'Brushing along boards or bark', 0.7, (s) => {
  const e = drag(s, 0.55), h: Hits = [];
  for (let t = 0.002; t < 0.5; t += s.rand(0.05, 0.2)) h.push([t, (1 - t * 1.6) * s.rand(0.5, 1)]);
  ring(s, h, tuned(s, s.rand(220, 340), BOARD, 0.015), 0.8); strike(s, h, 600, 2200, 6, 0.4, 0.003, 6); rub(s, 400, 1600, 6, e, 0.7, 2500); end(s);
}, { level: 0.045 });
def('grazed_fence', 'Wire fence ticking past along the flank', 0.8, (s) => {
  const h: Hits = [], step = s.rand(0.045, 0.07);
  for (let i = 0; i * step < 0.6; i++) h.push([0.002 + i * step + s.rand(0, 0.012), (1 - i * step * 1.5) * s.rand(0.5, 1)]);
  strike(s, h, 600, 3200, 13, 1, 0.002, 10); rub(s, 500, 2200, 7, drag(s), 0.4); end(s);
}, { level: 0.045 });

loopGroup('Light knocks', { range: 10, level: 0.06, rate: 24000 })('fence_rake', 'Bodywork raking along a wire fence', 2, (s) => {
  const posts = scatter(s, 9).flatMap((t) => [t, t + 0.03, t + 0.07, t + 0.12]);
  done(s, add(add(blank(s), knocks(s, posts, 400, 4500, 16, 0.002), 1), unit(grind(s, true, 1.1)), 0.6), 4);
}, 'exact');
