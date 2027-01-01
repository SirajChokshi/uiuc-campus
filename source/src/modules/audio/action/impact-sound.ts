import { group } from '../catalog.ts';
import { Biquad, TAU, type Synth } from '../dsp.ts';
import { add, band, blank, burst, decay, filt, glue, grit, lay, modes, noise, pipe, resonate, shape, smear, swell, unit, upgrade, wander } from './kit.ts';
import { grind, squeal } from './tire-sound.ts';

export function thump(s: Synth, t: number, f: number, d: number, g: number) {
  const l = s.layer(d * 6 + 0.02);
  l.tone(f * 1.9, { to: f, glide: d * 0.7, d, amp: 0.6, a: 0.0015 });
  l.tone(f * 3.1, { to: f * 1.6, glide: d * 0.6, d: d * 0.6, amp: 0.25, a: 0.0015 });
  l.noise({ kind: 'lp', f: f * 4, amp: 1.2, d: d * 0.8, a: 0.001 });
  lay(s, l.drive(1.8).buf, g, t);
}
export function strike(s: Synth, hits: readonly (readonly [t: number, a: number])[], lo: number, hi: number, q: number, g: number, len = 0.003, n = 10) {
  const x = blank(s);
  for (const [t, a] of hits) burst(s, x, t, len, a);
  lay(s, resonate(x, s.rate, modes(s, lo, hi, n, q, 0.5, 0.7)), g);
}
export function crunch(s: Synth, t: number, d: number, perSec: number, lo: number, hi: number, q: number, g: number, len = 0.004) {
  const clump = wander(s, 30), env = decay(t, d, 0.004);
  const x = smear(s, grit(s, blank(s), perSec * 1.4, (u) => env(u) * Math.max(0.1, 1 + clump(u)), 2), len);
  lay(s, resonate(x, s.rate, modes(s, lo, hi, 12, q, 0.4, 0.7)), g);
}
export function hiss(s: Synth, f: number, q: number, g: number, env: (t: number) => number) { lay(s, shape(band(s, f, q), s.rate, env), g); }

function crumple(s: Synth, t: number, span: number, g: number, k = 1) {
  const hits = Array.from({ length: Math.round(8 + 30 * k) }, (_, i) => { const u = i ? s.rng() ** 1.8 : 0; return [t + u * span, (1 - u * 0.8) * s.rand(0.4, 1)] as const; });
  strike(s, hits, 120, 900, 8, g * 0.8, 0.008, 10);
  strike(s, hits, 800, 6000, 14, g * 0.8, 0.004, 10);
  crunch(s, t, span * 0.5, 4000 * k + 1500, 500, 6000, 6, g * 0.5, 0.004);
}
function debris(s: Synth, t: number, span: number, n: number, g: number) {
  const metal: [number, number][] = [], bits: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const u = s.rng() ** 1.3;
    let at = t + u * span * 0.7, a = (1 - u * 0.6) * s.rand(0.4, 1), gap = s.rand(0.08, 0.22);
    const to = s.rng() < 0.4 ? metal : bits;
    for (let b = 0; b < 4 && a > 0.08; b++) { to.push([at, a]); at += gap; gap *= 0.6; a *= 0.55; }
  }
  if (metal.length) strike(s, metal, 500, 4000, 14, g * 0.7, 0.002, 8);
  if (bits.length) strike(s, bits, 900, 6000, 5, g, 0.002, 8);
}
function shards(s: Synth, t: number, span: number, g: number) {
  crunch(s, t, span * 0.3, 2500, 2500, 9000, 10, g, 0.0015);
  hiss(s, 5000, 0.7, g * 0.6, decay(t, 0.08));
}
function crash(s: Synth, k: number) {
  thump(s, 0, 62 - 15 * k, 0.06 + 0.1 * k, 1.2);
  hiss(s, 900, 0.5, 0.9, decay(0, 0.03 + 0.1 * k, 0.001));
  strike(s, [[0, 1], [s.rand(0.05, 0.12), 0.5]], 80, 500, 6, 0.9, 0.01);
  crumple(s, 0.005, 0.12 + 0.7 * k, 0.5 + 1.1 * k, k);
  if (k > 0.3) debris(s, 0.25, 0.6 + k * 0.9, Math.round(6 + 14 * k), 0.25 * k + 0.1);
  if (k > 0.4) shards(s, 0.04, 1.2, k > 0.8 ? 0.6 : 0.2);
  s.echo(0.047, 0.2, 2500);
  glue(s.filter('hp', 30), 3.5);
}

function pop(s: Synth, t: number, g: number, f = 160) {
  const l = s.layer(0.3), x = blank(l), d = s.rand(0.005, 0.014);
  burst(l, x, 0, d, 1, 0.0003);
  grit(l, x, 1500, decay(0, d * 2.5, 0.001), 1);
  const p = add(blank(l), unit(pipe(filt(x.slice(), s.rate, 'lp', 1600), s.rate, f * s.rand(0.75, 1.3), 0.35, 0.4)), 0.6);
  add(p, unit(filt(x.slice(), s.rate, 'lp', f * 2.2)), 1);
  add(p, unit(filt(x, s.rate, 'bp', f * 12, 0.5)), 0.45);
  shape(p, s.rate, decay(0, d * 3, 0.0003));
  for (let i = 0; i < p.length; i++) p[i] = Math.tanh(p[i] * 0.6);
  lay(s, p, g, t);
}
function crackle(s: Synth, n: number, span: number, f = 160) {
  let t = 0.005;
  for (let i = 0; i < n && t < span; i++) { const u = t / span; pop(s, t, (1 - u * 0.7) * (0.15 + 0.85 * s.rng() ** 2), f); t += 0.03 + s.rng() ** 2 * 0.22 + u * 0.05; }
  hiss(s, f * 2, 0.8, 0.3, decay(0, span * 0.5, 0.02));
  glue(s, 5);
}

export const PASS_PEAK = 0.28;
function passBy(s: Synth, f: number, weight: number, peak = PASS_PEAK) {
  const dur = s.dur, lo = new Biquad('bp', f, 0.8, s.rate), hi = new Biquad('bp', f * 3, 1.2, s.rate), x = blank(s), y = blank(s), z = blank(s);
  let c = 0;
  const turb = wander(s, 25);
  for (let i = 0; i < x.length; i++) {
    const t = i / s.rate, rel = t - peak;
    const w = rel < 0 ? peak * 0.4 : (dur - peak) * 0.28, e = Math.exp(-((rel / w) ** 2) * 0.5) * Math.sin(Math.PI * Math.min(1, (t / dur))) ** 0.5;
    if ((i & 31) === 0) { const d = 1 + 0.45 * Math.tanh(-rel / (peak * 0.35)); lo.set('bp', f * d, 0.8, s.rate); hi.set('bp', f * 3.2 * d, 1.2, s.rate); }
    const n = s.rng() * 2 - 1, m = e * (1 + 0.25 * turb(t));
    x[i] = lo.run(n) * m; y[i] = hi.run(n) * e * e * 1.3; z[i] = (c += (n - c) * 0.02) * e;
  }
  lay(s, x, 1); lay(s, y, 0.4); lay(s, z, weight);
}

upgrade('crash_light', (s) => crash(s, 0.15), { dur: 0.7 });
upgrade('crash', (s) => crash(s, 0.55), { dur: 1.4, vars: 4 });
upgrade('crash_heavy', (s) => crash(s, 1), { dur: 2.6, vars: 3 });
upgrade('backfire', (s) => { pop(s, 0.002, 1); if (s.rng() < 0.6) pop(s, s.rand(0.06, 0.13), 0.55); glue(s, 4.5); }, { dur: 0.45, vars: 4 });
upgrade('gear_shift', (s) => { thump(s, 0, 85, 0.025, 1); strike(s, [[0.004, 1], [0.035, 0.5]], 300, 1800, 6, 0.35); hiss(s, 1200, 0.8, 0.15, decay(0, 0.04, 0.01)); glue(s, 5); }, { dur: 0.25, vars: 3, level: 0.028 });
upgrade('scrape', (s) => { const w = s.dur * 0.9; lay(s, shape(grind(s, false, s.rand(0.85, 1.2)), s.rate, (t) => swell(t / w, 0.15, 1)), 1); thump(s, 0, 90, 0.03, 0.4); glue(s, 4); }, { vars: 3 });
upgrade('tire_chirp', (s) => { const w = s.dur * 0.9; lay(s, shape(squeal(s, blank(s), s.rand(900, 1100), 1, false, (t) => 1.08 - 0.3 * t), s.rate, (t) => swell(t / w, 0.2, 1.3)), 1); hiss(s, 500, 0.8, 0.3, (t) => swell(t / w, 0.2)); glue(s, 4); }, { vars: 3 });
upgrade('screech', (s) => { const w = s.dur * 0.95; lay(s, shape(squeal(s, squeal(s, blank(s), 1050, 1, false, (t) => 1.08 - 0.12 * t), 1400, 0.4, false, (t) => 1.08 - 0.12 * t), s.rate, (t) => swell(t / w, 0.1, 0.8)), 1); glue(s, 4); });
upgrade('pass_by', (s) => passBy(s, 600, 0.5, 0.75));
upgrade('handbrake', (s) => { strike(s, Array.from({ length: 7 }, (_, i) => [i * 0.022 + i * i * 0.0015, 0.6 + i * 0.06] as const), 900, 4000, 8, 1, 0.0015); thump(s, 0.2, 140, 0.015, 0.4); glue(s, 5); });

let def = group('Driving', { level: 0.06, vars: 3, jitter: 0.06, range: 8, gap: 0.15 });
def('gear_shift_hard', 'Fast upshift bite on a performance gearbox', 0.4, (s) => { thump(s, 0, 70, 0.04, 1); strike(s, [[0.002, 1], [0.02, 0.6]], 250, 2500, 5, 0.5); hiss(s, 700, 0.6, 0.6, decay(0, 0.05, 0.004)); glue(s, 4); }, { level: 0.05 });
def('gear_shift_heavy', 'Gearbox clunk in a truck or bus', 0.5, (s) => { thump(s, 0, 55, 0.05, 1); strike(s, [[0.005, 1], [0.06, 0.5]], 150, 1200, 7, 0.6, 0.006); hiss(s, 3500, 0.8, 0.15, decay(0, 0.07, 0.01)); glue(s, 4.5); }, { level: 0.045 });
def('exhaust_crackle', 'Crackle from the exhaust on lifting off', 1.1, (s) => crackle(s, 8, 0.85), { level: 0.06, gap: 0.8 });
def('exhaust_burble', 'Low burble from the exhaust while slowing', 1.1, (s) => { crackle(s, 16, 0.95, 95); s.filter('lp', 900); }, { level: 0.045, gap: 0.8 });
def('turbo_blowoff', 'Turbo blow-off valve releasing', 0.6, (s) => {
  hiss(s, 3200, 0.9, 1, decay(0, 0.14, 0.012)); hiss(s, 6000, 1.5, 0.4, decay(0, 0.08, 0.01)); hiss(s, 1600, 1.5, 0.3, decay(0, 0.1, 0.015));
  s.filter('lp', 9000);
}, { level: 0.035, gap: 0.8 });
def('turbo_flutter', 'Fluttering turbo surge on lifting off', 0.7, (s) => {
  const hz = s.rand(16, 22), env = (t: number) => Math.exp(-t / 0.2) * (0.15 + 0.85 * Math.max(0, Math.sin(TAU * hz * t * (1 - t * 0.25)))) * Math.min(1, t / 0.01);
  hiss(s, 2200, 1, 1, env); hiss(s, 900, 1.2, 0.6, env);
}, { level: 0.04, gap: 1, vars: 2 });
def('boost_surge', 'Exhaust snarl as boost kicks in', 0.9, (s) => {
  pop(s, 0.005, 0.9, 110); pop(s, 0.07, 0.6, 120); pop(s, 0.15, 0.4, 130);
  thump(s, 0, 55, 0.12, 0.8);
  const r = wander(s, 40);
  lay(s, resonate(shape(noise(s), s.rate, (t) => Math.max(0, swell(t / 0.8, 0.2) * (1 + 0.6 * Math.sin(TAU * (90 + 80 * t) * t) + 0.5 * r(t)))), s.rate, modes(s, 100, 900, 8, 3)), 0.7);
  hiss(s, 900, 0.7, 0.5, (t) => swell(t / 0.8, 0.25)); hiss(s, 3000, 1, 0.2, (t) => swell(t / 0.8, 0.5));
  glue(s, 4);
}, { level: 0.065, gap: 1, vars: 2 });
def('engine_misfire', 'Cough from a damaged engine', 0.5, (s) => { pop(s, 0.01, 0.8, 90); pop(s, s.rand(0.08, 0.16), 0.5, 100); hiss(s, 400, 0.8, 0.6, decay(0, 0.08, 0.01)); strike(s, [[0.02, 1], [0.07, 0.6], [0.11, 0.4]], 400, 2500, 8, 0.35); s.filter('lp', 2500); glue(s, 4); }, { level: 0.05, gap: 0.4 });

def('bump_suspension', 'Suspension taking a curb or pothole', 0.55, (s) => {
  thump(s, 0, s.rand(55, 70), 0.05, 1.2);
  strike(s, [[0.005, 1], [s.rand(0.08, 0.14), 0.35]], 150, 1600, 6, 0.5, 0.005);
  crunch(s, 0.01, 0.07, 300, 500, 3000, 5, 0.2);
  hiss(s, 350, 0.8, 0.5, decay(0, 0.04)); glue(s, 4.5);
}, { level: 0.07, vars: 4, gap: 0.1, jitter: 0.1 });
def('bump_bike', 'Bike or scooter knocking over a bump', 0.4, (s) => { thump(s, 0, 110, 0.025, 1); strike(s, [[0.003, 1], [0.05, 0.5], [0.09, 0.3]], 500, 3500, 12, 0.5, 0.002); glue(s, 5); }, { level: 0.045, gap: 0.1 });
def('road_joint', 'One axle crossing a slab joint', 0.2, (s) => { thump(s, 0, 75, 0.022, 1); strike(s, [[0.002, 1]], 150, 700, 4, 0.5, 0.004, 5); glue(s, 5); }, { level: 0.03, gap: 0.03, jitter: 0.1, rate: 16000 });
def('tire_gravel_kick', 'Gravel flung up when pulling away', 0.7, (s) => { crunch(s, 0, 0.2, 2000, 600, 4000, 3, 1, 0.003); hiss(s, 500, 0.7, 0.5, decay(0, 0.2, 0.02)); glue(s, 4); }, { level: 0.05, gap: 0.8, vars: 2 });

def('whoosh_car', 'Rush of air as another car passes close', 0.9, (s) => passBy(s, s.rand(550, 750), 0.6), { level: 0.07, gap: 0.12, rate: 24000 });
def('whoosh_heavy', 'Heavy rush of air as a bus or truck passes', 1.3, (s) => passBy(s, s.rand(300, 400), 1.1, 0.38), { level: 0.09, gap: 0.3, vars: 2, rate: 24000 });
def('whoosh_post', 'Quick flick of air passing a post or tree', 0.55, (s) => passBy(s, s.rand(1100, 1500), 0.2, 0.16), { level: 0.035, gap: 0.25, rate: 24000 });

def = group('Crash layers', { level: 0.1, vars: 3, jitter: 0.08, range: 12, gap: 0.15 });
def('hit_mass', 'Deep body blow under a crash', 1, (s) => { thump(s, 0, 48, 0.13, 1); hiss(s, 220, 0.7, 0.5, decay(0, 0.12)); glue(s, 3); }, { level: 0.11, rate: 16000, vars: 2 });
def('hit_cabin', 'Crash felt from inside the cabin: boom and shaking trim', 1, (s) => {
  thump(s, 0, 55, 0.1, 1.2); strike(s, [[0, 1], [0.07, 0.6]], 80, 400, 5, 0.8, 0.01, 6);
  crunch(s, 0.02, 0.2, 250, 400, 2500, 6, 0.35); glue(s, 4);
}, { level: 0.08, rate: 24000, vars: 2 });
def('hit_crumple', 'Sheet metal crumpling', 1, (s) => { crumple(s, 0, 0.6, 1); glue(s, 4); }, { level: 0.09 });
def('hit_plastic', 'Bumper plastic cracking and knocking', 0.5, (s) => { strike(s, [[0, 1], [0.04, 0.6], [0.11, 0.3]], 250, 1800, 4, 1, 0.004, 8); crunch(s, 0, 0.06, 900, 1200, 5000, 3, 0.6, 0.002); thump(s, 0, 100, 0.03, 0.6); glue(s, 4.5); }, { level: 0.08 });
def('hit_debris', 'Broken trim and glass settling on the road', 2, (s) => { debris(s, 0, 1.8, 22, 1); crunch(s, 0.1, 0.5, 500, 2000, 7000, 6, 0.3, 0.002); glue(s, 5); }, { level: 0.06, gap: 0.5 });
def('hit_sideswipe', 'Glancing hit that drags along the flank', 1, (s) => {
  thump(s, 0, 80, 0.04, 0.6); crumple(s, 0, 0.12, 0.6, 0.4);
  lay(s, shape(grind(s, false, s.rand(0.85, 1.15)), s.rate, (t) => swell(t / 0.9, 0.08, 1.8)), 1); glue(s, 4);
}, { level: 0.1 });
def('hit_pole', 'Metal pole ringing after a hit', 1.6, (s) => {
  thump(s, 0, 90, 0.04, 0.7);
  const f = s.rand(130, 200);
  strike(s, [[0, 1], [0.03, 0.3]], f, f * 12, 45, 1, 0.004, 9);
  strike(s, [[0.04, 0.6], [0.1, 0.4], [0.17, 0.25]], 800, 3500, 10, 0.3, 0.003, 6);
  shape(s.buf, s.rate, (t) => Math.exp(-t / 0.6)); glue(s, 4.5);
}, { level: 0.09 });
def('hit_hollow', 'Hollow metal bin or container booming', 1.2, (s) => { thump(s, 0, 80, 0.06, 0.6); strike(s, [[0, 1], [0.12, 0.5], [0.2, 0.25]], 180, 3000, 20, 1, 0.006, 12); glue(s, 4); }, { level: 0.09, vars: 2 });
def('hit_tree', 'Dull thud and shaken leaves from hitting a tree', 1.2, (s) => {
  thump(s, 0, 70, 0.07, 1.2); strike(s, [[0, 1], [0.02, 0.4]], 120, 700, 4, 0.8, 0.008, 6);
  crunch(s, 0.05, 0.35, 1500, 1500, 6000, 1.5, 0.3, 0.004); glue(s, 4);
}, { level: 0.09, vars: 2 });
def('hit_hedge', 'Ploughing into a hedge or bush', 1, (s) => { crunch(s, 0, 0.25, 3000, 500, 5000, 1.5, 1, 0.005); hiss(s, 1500, 0.6, 0.6, decay(0, 0.2, 0.03)); strike(s, [[0.05, 1], [0.13, 0.7], [0.2, 0.5]], 600, 2500, 3, 0.3, 0.002, 5); thump(s, 0, 70, 0.05, 0.4); glue(s, 4); }, { level: 0.08, vars: 2 });
def('hit_masonry', 'Gritty impact and falling grit against a wall', 1.2, (s) => { thump(s, 0, 60, 0.08, 1); hiss(s, 600, 0.5, 0.8, decay(0, 0.05, 0.001)); crunch(s, 0.02, 0.3, 1500, 500, 5000, 2, 0.5, 0.003); glue(s, 4); }, { level: 0.09, vars: 2 });
def('hit_fence', 'Wire fence shuddering after a hit', 1.3, (s) => {
  strike(s, Array.from({ length: 40 }, (_, i) => { const t = i ? s.rng() ** 1.5 * 0.9 : 0; return [t, Math.exp(-t / 0.3)] as const; }), 400, 5000, 15, 1, 0.002, 12);
  thump(s, 0, 90, 0.04, 0.5); glue(s, 4);
}, { level: 0.09, vars: 2 });
def('wreck_ignite', 'Whump of a wrecked engine catching fire', 1.8, (s) => {
  thump(s, 0.02, 45, 0.25, 1); hiss(s, 300, 0.6, 1, decay(0, 0.4, 0.08)); hiss(s, 1000, 0.6, 0.4, decay(0, 0.25, 0.06));
  crunch(s, 0.1, 0.6, 200, 1500, 5000, 2, 0.2, 0.002); glue(s, 3.5);
}, { level: 0.14, range: 20, vars: 1, rate: 24000 });
