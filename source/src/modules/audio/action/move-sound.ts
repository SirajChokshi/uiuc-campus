import { group, loopGroup } from '../catalog.ts';
import type { Synth } from '../dsp.ts';
import { crunch, hiss, strike, thump } from './impact-sound.ts';
import { add, blank, glue, lay, shape, swell, unit } from './kit.ts';
import { arc, body, contact, done, knocks, roll, rustle, scatter, texture } from './strokes.ts';
import { grind } from './tire-sound.ts';

type Hits = [number, number][];
const rattle = (s: Synth, t: number, span: number, n: number, fall = 3): Hits => Array.from({ length: n }, (_, i) => { const u = i ? s.rng() ** 1.6 : 0; return [t + u * span, Math.exp(-u * fall) * s.rand(0.5, 1)]; });
const sweep = (s: Synth, t: number, d: number, f0: number, f1: number, g: number, at = 0.5, q = 1.2) => {
  const l = s.layer(d); l.noise({ f: f0, to: f1, q, a: 0.001, mod: (u) => swell(u, at, 1.6) }); lay(s, l.buf, g, t);
};

const loops = loopGroup('Stunt loops', { range: 8, level: 0.04, rate: 16000 });
loops('cycle_drag', 'Fallen bicycle sliding on its side', 2, (s) => {
  const b = add(blank(s), unit(grind(s, true, 1.25)), 0.9);
  done(s, add(add(b, knocks(s, scatter(s, 40), 500, 3500, 14, 0.002), 0.6), roll(s, [[300, 1, 0.4, 25, 0.7]]), 1));
}, 'exact', { level: 0.05, rate: 24000 });

let def = group('Stunts', { level: 0.05, vars: 4, jitter: 0.08, range: 6, gap: 0.1, rate: 24000 });
const tire = (s: Synth, t: number, g: number, f = 150) => {
  contact(s, t, f, 0.03, g, 1.4, 0.004);
  const l = s.layer(0.3); l.tone(f * 1.25, { to: f * 0.8, glide: 0.04, d: 0.035, a: 0.004 }); lay(s, l.buf, g * 0.5, t);
};
def('cycle_tumble', 'Bicycle hitting the ground on its side and bouncing', 1.4, (s) => {
  const b = s.rand(0.16, 0.24);
  thump(s, 0, 120, 0.03, 0.7); tire(s, 0.02, 0.6);
  strike(s, [[0, 1], [b, 0.7], [b + 0.15, 0.4], [b + 0.26, 0.25]], 200, 2500, 18, 1, 0.004, 10);
  strike(s, [[0.01, 1], ...rattle(s, 0.02, 0.7, 30, 2.5)], 1200, 7000, 18, 0.6, 0.0015, 10);
  crunch(s, 0, 0.1, 2000, 800, 5000, 4, 0.4);
  const f = s.rand(2000, 2500); s.bell(f, [[1, 1, 0.25], [2.7, 0.4, 0.1]], b, 0.03, 0.001); glue(s, 5);
}, { level: 0.09, gap: 0.5 });
def('cycle_lift', 'Hauling a fallen bike upright', 0.7, (s) => {
  hiss(s, 1500, 0.8, 0.3, arc(0, 0.2)); strike(s, rattle(s, 0.02, 0.25, 8, 1), 800, 4000, 12, 0.5, 0.002, 8); tire(s, 0.4, 0.8); strike(s, rattle(s, 0.4, 0.1, 4), 1500, 5000, 10, 0.3, 0.0015, 6); glue(s, 5);
}, { level: 0.04, gap: 0.5, vars: 2 });

def = group('Climbing and tumbling', { level: 0.05, vars: 4, jitter: 0.08, range: 5, gap: 0.1, rate: 24000 });
def('palm_plant', 'Palm slapping down on a ledge', 0.25, (s) => { contact(s, 0, 1100, 0.008, 1, 0.7, 0.001); body(s, 0, 180, 0.018, 0.8); texture(s, 1400, 0.8, 5000, 0.25, arc(0.02, 0.15)); glue(s, 5); }, { level: 0.045 });
def('vault_over', 'Swinging the body over an obstacle', 0.6, (s) => { sweep(s, 0.05, 0.5, 400, 1000, 0.6, 0.45, 0.8); rustle(s, 0, 0.35, 1, 900); rustle(s, 0.2, 0.35, 0.7, 1500); glue(s, 5); }, { level: 0.035, gap: 0.3, vars: 3 });
def('mantle_haul', 'Hauling up onto a ledge: shoe scraping, knee landing, clothes dragging', 0.8, (s) => {
  texture(s, 900, 0.8, 8000, 0.8, arc(0.04, 0.25, 0.4, 1.2), 0.008, 0.6); rustle(s, 0, 0.5, 0.7, 800);
  body(s, 0.48, 120, 0.03, 0.9); contact(s, 0.48, 500, 0.02, 0.5); rustle(s, 0.45, 0.3, 0.5, 1200); glue(s, 5);
}, { level: 0.04, gap: 0.4, vars: 3 });
def('rail_shake', 'Metal rail or fence shaking under a climber', 0.7, (s) => {
  strike(s, [[0, 1], ...rattle(s, 0.03, 0.4, 16)], 300, 3500, 16, 1, 0.004, 10); body(s, 0, 150, 0.02, 0.5); shape(s.buf, s.rate, (t) => Math.exp(-t / 0.4)); glue(s, 5);
}, { level: 0.04, gap: 0.3, vars: 3 });
def('plank_knock', 'Wooden bench or fence knocking under a climber', 0.4, (s) => { strike(s, [[0, 1], [0.06, 0.35], [0.13, 0.15]], 120, 900, 6, 1, 0.007, 7); body(s, 0, 110, 0.025, 0.6); glue(s, 5); }, { level: 0.045, gap: 0.3, vars: 3 });
