import { group } from '../catalog.ts';
import { type Synth } from '../dsp.ts';
import type { Surface } from '../sounds.ts';
import { strike, thump } from './impact-sound.ts';
import { blank, burst, decay, filt, glue, grit, lay, smear, swell, upgrade, wander } from './kit.ts';

export function texture(s: Synth, f: number, q: number, perSec: number, g: number, env: (t: number) => number, len = 0.003, rough = 0.7) {
  const clump = wander(s, 45), e = (t: number) => env(t) * Math.max(0.1, 1 + rough * clump(t));
  const x = smear(s, grit(s, blank(s), perSec, e, 1.3), len);
  for (let i = 0; i < x.length; i++) { const k = e(i / s.rate); if (k > 0.002) x[i] += (s.rng() * 2 - 1) * 0.45 * k; }
  lay(s, filt(filt(x, s.rate, 'bp', f, q), s.rate, 'lp', f * 2.5), g);
}
export const arc = (t: number, d: number, at = 0.35, p = 1.5) => (u: number) => swell((u - t) / d, at, p);
function contact(s: Synth, t: number, f: number, d: number, g: number, q = 0.8, a = 0.0015) {
  const x = blank(s); burst(s, x, t, d, 1, a);
  lay(s, filt(x, s.rate, 'bp', f * s.rand(0.88, 1.12), q), g);
}
function body(s: Synth, t: number, f: number, d: number, g: number) {
  contact(s, t, f, d, g, 1.1, 0.003);
  const l = s.layer(d * 5); l.tone(f * 1.3, { to: f * 0.8, glide: d, d, a: 0.003 }); lay(s, l.buf, g * 0.35, t);
}
export function rustle(s: Synth, t: number, d: number, g: number, f = 1400) {
  const w = wander(s, 14), e = arc(t, d, 0.4, 1.3);
  texture(s, f * s.rand(0.85, 1.15), 0.6, 4000, g, (u) => e(u) * Math.max(0.3, 1 + 0.6 * w(u)), 0.008, 0.3);
}
function drops(s: Synth, t: number, d: number, n: number, g: number) {
  const l = s.layer();
  for (let i = 0; i < n; i++) { const f = l.rand(500, 2200); l.tone(f, { t: t + l.rng() ** 1.5 * d, to: f * l.rand(1.2, 1.7), glide: 0.02, amp: l.rand(0.2, 1), d: l.rand(0.004, 0.012), a: 0.001 }); }
  lay(s, l.buf, g);
}

function step(s: Synth, k: Surface) {
  const toe = s.rand(0.06, 0.1), tail = s.rand(0.13, 0.18);
  const hard = (f: number, b: number, ring = 0) => {
    body(s, 0.002, b, 0.018, 0.7);
    contact(s, 0.002, f, 0.012, 1, 0.9);
    contact(s, 0.003, f * 3, 0.005, 0.2, 1);
    contact(s, toe, f * 0.8, 0.014, 0.45, 1, 0.004);
    texture(s, f * 2.2, 0.9, 1500, 0.1, arc(toe, 0.09));
    if (ring) strike(s, [[0.002, 1], [toe, 0.4]], b, b * 6, ring, 0.8, 0.005, 7);
  };
  const soft = (f: number, q: number, n: number, b: number, len = 0.003, rough = 0.7) => {
    body(s, 0.004, 130, 0.022, b);
    contact(s, 0.004, f * 0.4, 0.025, 0.4, 0.9, 0.006);
    texture(s, f, q, n, 1, (t) => decay(0.003, 0.042, 0.01)(t) + 0.6 * arc(toe * 0.9, tail * 0.7)(t), len, rough);
  };
  switch (k) {
    case 'concrete': hard(560, 190); break;
    case 'asphalt': hard(520, 180); texture(s, 1200, 0.9, 4000, 0.3, decay(0.002, 0.04)); break;
    case 'brick': hard(780, 210, 5); break;
    case 'tile': hard(600, 240); contact(s, 0.002, 2400, 0.004, 0.3, 1.2, 0.0006); s.echo(0.019, 0.18, 3000); break;
    case 'wood': hard(450, 150); strike(s, [[0.002, 1], [toe, 0.35]], 120, 800, 5, 1, 0.006, 6); break;
    case 'stairs': hard(420, 140); strike(s, [[0.002, 1], [toe, 0.3]], 100, 500, 4, 1, 0.006, 5); s.echo(0.029, 0.25, 2000); break;
    case 'metal': hard(700, 180); strike(s, [[0.002, 1], [toe, 0.4], [toe + 0.03, 0.15]], 220, 3200, 14, 0.9, 0.003, 10); break;
    case 'carpet': body(s, 0.004, 140, 0.025, 1); texture(s, 550, 0.7, 1500, 0.6, decay(0.003, 0.035, 0.015)); texture(s, 1200, 0.7, 800, 0.15, arc(toe, 0.1)); break;
    case 'grass': soft(900, 0.6, 5000, 0.9, 0.005); break;
    case 'leaves': soft(2400, 0.6, 4000, 0.4, 0.003, 1); break;
    case 'dirt': soft(800, 0.8, 5000, 1); break;
    case 'gravel': soft(1200, 0.8, 6000, 0.4, 0.0025, 1); texture(s, 700, 1, 3000, 0.6, decay(0.003, 0.05, 0.01), 0.004); break;
    case 'sand': soft(800, 0.6, 9000, 0.5, 0.004, 0.4); break;
    case 'snow': soft(800, 1.3, 7000, 0.6, 0.003, 1); break;
    case 'water': soft(1100, 0.6, 6000, 0.4, 0.006, 1); drops(s, 0.02, 0.22, 12, 0.35); break;
    default: { const never: never = k; throw new Error(never); }
  }
  glue(s.filter('hp', 60), 5);
}

for (const k of ['concrete', 'asphalt', 'brick', 'grass', 'dirt', 'gravel', 'sand', 'snow', 'wood', 'tile', 'carpet', 'metal', 'water', 'leaves', 'stairs'] as Surface[]) upgrade(`step_${k}`, (s) => step(s, k), { vars: 6 });
upgrade('step_wet', (s) => { texture(s, 2400, 0.7, 5000, 1, decay(0.004, 0.04, 0.008), 0.004); drops(s, 0.01, 0.15, 6, 0.3); glue(s, 5); });
upgrade('cloth', (s) => rustle(s, 0.005, 0.32, 1, 1100));
upgrade('jump', (s) => { contact(s, 0.003, 600, 0.015, 0.6); texture(s, 1100, 0.8, 5000, 0.4, decay(0.003, 0.03), 0.006); rustle(s, 0.02, 0.26, 0.9, 900); glue(s, 5); });

const def = group('Foley', { level: 0.03, vars: 4, jitter: 0.08, range: 3, gap: 0.08, rate: 24000 });
def('stride_push', 'Extra weight and grit under a running step on hard ground', 0.22, (s) => { body(s, 0.002, 170, 0.02, 1); contact(s, 0.003, 450, 0.018, 0.6, 0.8, 0.004); texture(s, 1600, 0.7, 6000, 0.3, arc(0.03, 0.12), 0.006); glue(s, 5); });
def('stride_soft', 'Drag through grass or leaves on a running step', 0.3, (s) => { texture(s, 1100, 0.6, 5000, 1, arc(0, 0.25, 0.25), 0.005); contact(s, 0.002, 250, 0.02, 0.5, 0.9, 0.005); glue(s, 5); });
def('stride_loose', 'Loose grit kicked back by a running step', 0.3, (s) => { texture(s, 1100, 0.7, 6000, 1, decay(0.01, 0.06, 0.015), 0.003); texture(s, 2200, 0.8, 2500, 0.25, arc(0.05, 0.2)); glue(s, 5); });
def('stride_cloth', 'Clothes swishing on each running stride', 0.28, (s) => rustle(s, 0.005, 0.24, 1, 1000), { level: 0.018 });
def('stride_rattle', 'Zip pulls and keys ticking while sprinting', 0.2, (s) => { for (let i = 0; i < 4; i++) s.bell(s.rand(3500, 6500), [[1, 1, 0.012], [1.47, 0.6, 0.008]], s.rand(0, 0.08), s.rand(0.2, 0.6), 0.0005); glue(s, 5); }, { level: 0.012 });
def('scuff_hard', 'Shoe sole scuffing on pavement in a hard stop or turn', 0.4, (s) => { contact(s, 0.002, 500, 0.015, 0.7); texture(s, 1000, 0.8, 9000, 1, arc(0.005, 0.28, 0.3, 1.2), 0.008, 0.5); contact(s, 0.002, 250, 0.03, 0.5); glue(s, 5); }, { level: 0.045, gap: 0.3 });
def('scuff_soft', 'Foot sliding through grass', 0.45, (s) => { texture(s, 1000, 0.6, 8000, 1, arc(0.005, 0.38, 0.2, 1.2), 0.008, 0.5); texture(s, 400, 0.8, 4000, 0.5, arc(0.005, 0.3, 0.2)); glue(s, 5); }, { level: 0.04, gap: 0.3, vars: 3 });
def('scuff_loose', 'Foot sliding and spraying grit on loose ground', 0.45, (s) => { texture(s, 1000, 0.7, 9000, 1, arc(0.005, 0.36, 0.25, 1.2), 0.004, 0.8); contact(s, 0.003, 300, 0.03, 0.4, 0.8, 0.01); glue(s, 5); }, { level: 0.05, gap: 0.3, vars: 3 });
def('body_rustle', 'Clothing and gear shifting at a start or turn', 0.45, (s) => { rustle(s, 0, 0.3, 1, 800); rustle(s, 0.12, 0.28, 0.5, 1500); contact(s, 0.03, 220, 0.03, 0.4, 1, 0.01); glue(s, 5); }, { level: 0.03, gap: 0.4, vars: 3 });
def('touchdown_hard', 'Weight under a landing from a height', 0.7, (s) => { thump(s, 0, 70, 0.06, 1); contact(s, 0.003, 500, 0.03, 0.9, 0.7); contact(s, 0.05, 600, 0.02, 0.5); rustle(s, 0.02, 0.4, 0.3, 900); glue(s, 4); }, { level: 0.1, vars: 3, gap: 0.2 });
def('touchdown_soft', 'Sink and rustle of landing on soft ground', 0.5, (s) => { body(s, 0.003, 110, 0.05, 1); texture(s, 1000, 0.6, 8000, 0.8, decay(0.003, 0.09, 0.01), 0.005); glue(s, 5); }, { level: 0.06, vars: 3 });
def('puddle_splash', 'Stepping hard into a puddle', 0.6, (s) => { texture(s, 1600, 0.6, 7000, 1, decay(0.003, 0.08, 0.006), 0.006, 1); contact(s, 0.003, 500, 0.03, 0.5); drops(s, 0.05, 0.4, 18, 0.4); glue(s, 5); }, { level: 0.045, vars: 3, gap: 0.5 });
