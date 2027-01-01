import { group } from '../catalog.ts';
import { TAU, type Synth } from '../dsp.ts';
import { crumple, rustle } from './strokes.ts';
import { crunch, hiss, strike, thump } from './impact-sound.ts';
import { add, blank, burst, decay, glue, lay, modes, resonate, shape, swell, type Mode } from './kit.ts';
import { grind } from './tire-sound.ts';

const def = group('Knocked-over props', { level: 0.09, vars: 4, jitter: 0.09, range: 10, gap: 0.04, rate: 24000 });
type Hits = [number, number][];

function bounces(s: Synth, n: number, gap: number, t = 0, keep = 0.6): Hits {
  const out: Hits = [];
  for (let i = 0, a = 1; i < n; i++, t += gap, gap *= s.rand(0.5, 0.85), a *= keep * s.rand(0.8, 1.2)) out.push([t, a]);
  return out;
}
const rattle = (s: Synth, t: number, span: number, n: number): Hits => Array.from({ length: n }, (_, i) => { const u = i ? s.rng() ** 1.6 : 0; return [t + u * span, Math.exp(-u * 2.5) * s.rand(0.4, 1)]; });

function clang(s: Synth, hits: Hits, f: number, ring: number, g: number, ratios: readonly number[] = [1, 2.76, 5.4, 8.9]) {
  const bank: Mode[] = ratios.flatMap((r, i) => [0, 1].map((k): Mode => {
    const hz = f * r * s.rand(0.97, 1.03) * (1 + k * 0.012);
    return [hz, (Math.PI * hz * ring) / (1 + i * 0.7), (k ? 0.5 : 1) / (1 + i * 0.25) * 3];
  }));
  const x = blank(s);
  for (const [t, a] of hits) burst(s, x, t, 0.0025, a, 0.0004);
  lay(s, resonate(x, s.rate, bank), g);
}
function ring(s: Synth, hits: Hits, bank: readonly Mode[], g: number, len = 0.003) {
  const x = blank(s);
  for (const [t, a] of hits) burst(s, x, t, len, a, 0.0008);
  lay(s, resonate(x, s.rate, bank), g);
}
function partials(s: Synth, f: number, ratios: readonly number[], ring: number, slope = 0.8): Mode[] {
  return ratios.filter((r) => f * r < 7000).flatMap((r, i) => [1, 1.07].map((k, j): Mode => { const hz = f * r * k * s.rand(0.95, 1.05); return [hz, Math.PI * hz * ring * (j ? 0.5 : 0.7) / (1 + i * 0.4), (r ** 0.4) * s.rand(0.5, 1.2) / (1 + i * slope * 0.3) * (j ? 0.6 : 1)]; }));
}
const sheet = (s: Synth, n = 12) => Array.from({ length: n }, (_, i) => 1 + i * s.rand(0.35, 0.6) + s.rng() * 0.3);
const BAR = [1, 2.76, 5.4, 8.93], PLATE = [1, 1.59, 2.14, 2.65, 3.16, 3.6, 4.2, 5.1, 6.3];
const BOARD = [1, 2.6, 4.1, 5.3, 7.4];
function flap(s: Synth, hits: Hits, f: number, r: number, g: number, hz = s.rand(8, 14)) {
  const x = blank(s), ph = s.rand(0, 3);
  for (const [t, a] of hits) burst(s, x, t, 0.002, a, 0.0005);
  lay(s, shape(resonate(x, s.rate, partials(s, f, sheet(s, 16), r, 0.3)), s.rate, (u) => 0.75 + 0.25 * Math.sin(TAU * hz * u + ph)), g);
}
function scatter(s: Synth, t: number, span: number, n: number, lo: number, hi: number, ratios: readonly number[], r: number, g: number) {
  const out = blank(s), sets: Hits[] = [[], [], [], []];
  for (let i = 0; i < n; i++) {
    const u = s.rng() ** 1.4; sets[i % 4].push(...bounces(s, 3, s.rand(0.07, 0.16), t + u * span).map(([a, b]): [number, number] => [a, b * (1 - u * 0.6)]));
  }
  sets.forEach((h, i) => { const x = blank(s); for (const [a, b] of h) if (a < s.dur) burst(s, x, a, 0.003, b, 0.0008); const f = lo * (hi / lo) ** ((i + s.rng()) / 4); add(out, resonate(x, s.rate, [...partials(s, f, ratios, r * s.rand(0.7, 1.1)), ...modes(s, f, f * 5, 5, 5, 0.5, 0.7)])); });
  lay(s, out, g);
}
const end = (s: Synth, crest = 4.5) => { const d = s.dur; shape(s.buf, s.rate, (t) => Math.min(1, (d - t) / (d * 0.25))); glue(s.filter('hp', 35).filter('lp', 7000), crest); };

def('prop_snap', 'Mounting bolts or a buried post torn loose', 0.6, (s) => {
  thump(s, 0, s.rand(70, 95), s.rand(0.035, 0.055), 1);
  crunch(s, 0, s.rand(0.05, 0.1), 3000, 400, 3500, 3, 0.7);
  strike(s, [[0.003, 1], [s.rand(0.02, 0.05), 0.6]], 300, 2500, 8, 0.7, 0.004, 8);
  end(s);
});
def('prop_sign', 'Road sign struck: a clank and its sheet wobbling', 1.3, (s) => {
  const h: Hits = [[0, 1], [s.rand(0.02, 0.05), 0.6]];
  thump(s, 0, 100, 0.03, 0.6); strike(s, h, 500, 4000, 12, 0.6, 0.003);
  ring(s, h, partials(s, s.rand(260, 340), BAR, 0.12), 0.4); flap(s, h, s.rand(280, 420), s.rand(0.18, 0.28), 1);
  end(s);
});
def('prop_post', 'Small cast-metal post or parking meter struck', 0.9, (s) => {
  thump(s, 0, s.rand(85, 110), 0.04, 0.9); clang(s, [[0, 1], [s.rand(0.02, 0.05), 0.4]], s.rand(300, 420), s.rand(0.07, 0.12), 0.8);
  strike(s, rattle(s, 0.01, 0.25, 9), 1200, 5000, 14, 0.35, 0.002, 8); strike(s, [[0, 1]], 250, 2000, 8, 0.7, 0.004);
  end(s);
});
def('prop_iron', 'Heavy cast iron, such as a hydrant, struck hard', 1, (s) => {
  thump(s, 0, s.rand(55, 70), 0.07, 1); strike(s, [[0, 1], [0.015, 0.5]], 120, 1800, 8, 0.9, 0.005);
  ring(s, [[0, 1], [s.rand(0.02, 0.04), 0.4]], partials(s, s.rand(220, 320), PLATE, s.rand(0.08, 0.12)), 0.7); crunch(s, 0.01, 0.1, 2500, 300, 2500, 3, 0.3, 0.006); end(s, 4);
}, { level: 0.11 });
def('prop_box', 'Hollow steel box, such as a mailbox, booming and buckling', 1.2, (s) => {
  const f = s.rand(120, 180), h: Hits = [[0, 1], [s.rand(0.04, 0.09), 0.5]];
  thump(s, 0, f * 0.6, 0.06, 0.8); ring(s, h, partials(s, f, sheet(s, 14), 0.12), 1, 0.004);
  crumple(s, 0.01, s.rand(0.15, 0.3), 0.7, 0.5);
  ring(s, rattle(s, s.rand(0.06, 0.12), 0.35, 6), partials(s, f * 3, PLATE, 0.05), 0.4); end(s);
});
def('prop_frame', 'Metal bench or table frame clanging loose', 1.1, (s) => {
  const f = s.rand(200, 300);
  thump(s, 0, 90, 0.04, 0.6); ring(s, [[0, 1], [s.rand(0.03, 0.07), 0.7]], partials(s, f, BAR, 0.14), 0.7);
  strike(s, rattle(s, 0, 0.3, 10), 300, 3500, 14, 0.8, 0.004, 10); scatter(s, 0.02, 0.3, 5, f * 1.3, f * 4, BAR, 0.08, 0.6); end(s);
});
def('prop_bin', 'Hollow plastic, such as a trash bin, bonked over', 1, (s) => {
  const f = s.rand(130, 190);
  thump(s, 0, f * 0.75, s.rand(0.03, 0.045), 0.8); ring(s, [[0, 1], [s.rand(0.015, 0.035), 0.6], [s.rand(0.06, 0.1), 0.3]], partials(s, f, PLATE, 0.035, 0.6), 1.2, 0.004);
  strike(s, [[0, 1], [0.03, 0.5]], 600, 2500, 6, 0.4, 0.003, 6); rustle(s, 0.04, 0.6, 0.2, 1700); end(s);
});
def('prop_timber', 'Boards cracking and splintering', 1, (s) => {
  const f = s.rand(180, 260);
  thump(s, 0, 95, 0.03, 0.5); ring(s, [[0, 1], [s.rand(0.02, 0.04), 0.8]], partials(s, f, BOARD, 0.02), 1, 0.003);
  scatter(s, 0.01, s.rand(0.2, 0.35), 9, 250, 800, BOARD, 0.015, 0.8); strike(s, rattle(s, 0, 0.3, 16), 200, 2500, 9, 0.9, 0.004, 12); crunch(s, 0, 0.08, 2000, 400, 2500, 6, 0.35, 0.004); end(s);
});
def('prop_chain', 'Chain or wire fence torn loose and shuddering', 1.4, (s) => {
  thump(s, 0, 100, 0.03, 0.5); ring(s, [[0, 1]], partials(s, s.rand(220, 300), BAR, 0.1), 0.4);
  flap(s, rattle(s, 0, 0.8, 30), s.rand(400, 550), s.rand(0.05, 0.08), 0.5, 11);
  strike(s, rattle(s, 0, 0.9, 45), 500, 5000, 18, 1, 0.002, 14); end(s);
});

const slide = (s: Synth, k: number, d: number, g: number) => lay(s, shape(grind(s, false, k), s.rate, (t) => swell(t / d, 0.2, 1.4)), g);
def('topple_plate', 'Sheet sign slapping flat on the ground', 1.1, (s) => {
  const b = bounces(s, 3, s.rand(0.12, 0.2));
  thump(s, 0, 100, 0.035, 0.7); strike(s, b, 300, 3500, 12, 0.8, 0.004); flap(s, b, s.rand(300, 450), 0.14, 0.8); slide(s, s.rand(1, 1.3), s.rand(0.4, 0.7), 0.2); end(s);
}, { level: 0.07 });
def('topple_clang', 'Loose metal tumbling to rest', 1.3, (s) => {
  const b = bounces(s, 4, s.rand(0.16, 0.26)), f = s.rand(220, 340);
  thump(s, 0, 90, 0.04, 0.6); ring(s, b, partials(s, f, BAR, 0.12), 0.8); strike(s, [...b, ...rattle(s, 0.02, 0.6, 10)], 300, 3500, 14, 0.8, 0.004);
  scatter(s, 0.03, 0.5, 5, f * 1.5, f * 4, BAR, 0.07, 0.5); slide(s, s.rand(0.8, 1.1), s.rand(0.5, 0.8), 0.2); end(s);
}, { level: 0.075 });
def('topple_iron', 'Lump of cast iron dropping and grinding to a stop', 1.1, (s) => {
  const b = bounces(s, 3, s.rand(0.14, 0.22), 0, 0.45);
  thump(s, 0, 65, 0.06, 1); strike(s, b, 120, 1600, 9, 0.9, 0.005); ring(s, b, partials(s, s.rand(240, 340), PLATE, 0.08), 0.7);
  crunch(s, 0.01, 0.15, 2500, 400, 3000, 3, 0.3, 0.006); hiss(s, 700, 1, 0.15, decay(0.05, 0.18, 0.05)); end(s, 4);
}, { level: 0.085 });
def('topple_bin', 'Hollow plastic bin bouncing and rolling', 1.3, (s) => {
  const f = s.rand(140, 200), b = bounces(s, 5, s.rand(0.2, 0.3));
  thump(s, 0, f * 0.8, 0.035, 0.7); ring(s, b, partials(s, f, PLATE, 0.035, 0.6), 1.1, 0.004); strike(s, rattle(s, 0.3, 0.6, 8), f * 1.5, f * 7, 6, 0.3, 0.003, 6); end(s);
}, { level: 0.065 });
def('topple_planks', 'Loose boards clattering down', 1.2, (s) => {
  const f = s.rand(170, 240), b = bounces(s, 4, s.rand(0.12, 0.2));
  thump(s, 0, 95, 0.035, 0.6); ring(s, b, partials(s, f, BOARD, 0.025), 1, 0.004); scatter(s, 0.04, 0.5, 10, 220, 700, BOARD, 0.018, 0.7); strike(s, [...b, ...rattle(s, 0.05, 0.6, 12)], f, f * 8, 9, 0.9, 0.005, 10); end(s);
}, { level: 0.07 });
