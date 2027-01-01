import { SOUNDS, group } from '../catalog.ts';
import type { Synth } from '../dsp.ts';
import { formants, voiceHz } from '../voice/synth.ts';
import { arc, body, contact, rustle, texture } from './strokes.ts';
import { hiss } from './impact-sound.ts';
import { decay, glue, lay, swell } from './kit.ts';

const def = group('Melee layers', { level: 0.07, vars: 5, jitter: 0.07, range: 6, gap: 0.05, rate: 24000 });

function drum(s: Synth, t: number, f: number, d: number, g: number, drop = 2.2) {
  const l = s.layer(d * 6 + 0.02), hz = f * s.rand(0.92, 1.08);
  l.tone(hz * drop, { to: hz, glide: d * 0.6, d, a: 0.002 });
  l.noise({ kind: 'lp', f: hz * 5, amp: 0.9, d: d * 0.6, a: 0.002 });
  lay(s, l.drive(1.8).buf, g, t);
}
function air(s: Synth, d: number, f0: number, f1: number, g: number, at = 0.4) {
  const l = s.layer(d); l.noise({ f: f0, to: f1, q: 1.2, a: 0.001, mod: (u) => swell(u, at, 1.6) }); lay(s, l.buf, g, 0);
}

def('melee_snap', 'Crisp smack on top of a landed blow', 0.16, (s) => {
  const d = s.rand(0.005, 0.013);
  contact(s, 0, s.rand(1300, 2400), d, s.rand(0.6, 1), 0.7, 0.0008); contact(s, 0.002, s.rand(650, 1100), s.rand(0.01, 0.022), s.rand(0.5, 1.1));
  contact(s, s.rand(0.004, 0.012), s.rand(1000, 1800), 0.006, s.rand(0.2, 0.6));
  texture(s, s.rand(900, 1500), 0.7, 5000, s.rand(0.1, 0.25), decay(0.005, s.rand(0.015, 0.035), 0.004), 0.004);
  glue(s, 6);
}, { level: 0.06 });
def('melee_knock', 'Solid midrange knock of a blow meeting a body', 0.3, (s) => {
  const d = s.rand(0.022, 0.034);
  drum(s, 0, s.rand(150, 210), d, 1); contact(s, 0, s.rand(380, 560), d * 0.9, 0.9, 1, 0.002);
  rustle(s, 0.01, 0.16, 0.18, 1000); glue(s, 3);
}, { level: 0.11 });
def('melee_weight', 'Deep weight under a heavy blow', 0.5, (s) => {
  drum(s, 0, s.rand(62, 78), s.rand(0.06, 0.085), 1.2, 2.8); drum(s, 0.004, 130, 0.035, 0.5);
  hiss(s, 240, 0.8, 0.4, decay(0, 0.07, 0.006)); s.filter('hp', 30); glue(s, 3);
}, { level: 0.12, gap: 0.1 });
def('melee_guard', 'Blow caught on raised forearms', 0.3, (s) => {
  const f = s.rand(190, 260);
  drum(s, 0, f, s.rand(0.02, 0.03), 0.9, 1.6); contact(s, 0, f * 2.2, 0.02, 0.8, 1.8, 0.002); contact(s, s.rand(0.008, 0.02), f * 3, 0.012, s.rand(0.3, 0.6), 1.5);
  rustle(s, 0, s.rand(0.14, 0.24), s.rand(0.3, 0.5), 900); s.filter('lp', 2200); glue(s, 3.5);
}, { level: 0.08, gap: 0.08 });
def('melee_slip', 'Close rush of a blow passing wide on a clean dodge', 0.4, (s) => {
  const d = s.rand(0.26, 0.36);
  contact(s, 0, s.rand(1400, 1900), 0.01, 0.35); contact(s, 0.004, s.rand(600, 800), 0.02, 0.3, 3);
  air(s, d * 0.6, s.rand(900, 1300), s.rand(2200, 2600), 0.8, 0.15); air(s, d, s.rand(1100, 1500), s.rand(300, 420), 1, 0.2); glue(s, 6);
}, { level: 0.07, gap: 0.2 });
def('melee_swish', 'Quick jab cutting the air', 0.25, (s) => {
  air(s, s.rand(0.16, 0.22), s.rand(600, 850), s.rand(1600, 2100), 1, s.rand(0.25, 0.4)); rustle(s, 0, 0.15, 0.4, 1400);
}, { level: 0.035, gap: 0.1 });
def('melee_heave', 'Broad rush of air behind a heavy swing', 0.45, (s) => {
  const d = s.rand(0.32, 0.42);
  air(s, d, s.rand(220, 320), s.rand(700, 1000), 1, s.rand(0.3, 0.45)); air(s, d * 0.7, 700, 1400, 0.35, 0.35); rustle(s, 0, d, 0.45, 900);
}, { level: 0.05, gap: 0.15 });
def('melee_dodge', 'Clothes and a pushing shoe as a fighter slips aside', 0.45, (s) => {
  const d = s.rand(0.28, 0.38);
  contact(s, 0, 450, 0.02, 0.5); air(s, d, s.rand(900, 1200), s.rand(350, 500), 0.8, 0.3); rustle(s, 0.01, d, 1, s.rand(1000, 1400));
  hiss(s, 1300, 0.9, 0.3, arc(0, 0.12, 0.2)); glue(s, 5);
}, { level: 0.055, gap: 0.2 });
def('melee_floor', 'A knocked-down fighter landing flat', 0.7, (s) => {
  const b = s.rand(0.06, 0.2), lie = s.rand(0.05, 0.09);
  drum(s, 0, s.rand(72, 100), lie, 1.2, 2); contact(s, 0.004, s.rand(340, 520), 0.035, 0.8, 0.8, 0.004);
  drum(s, b, 110, 0.04, s.rand(0.4, 0.8)); contact(s, b + s.rand(0.03, 0.1), s.rand(700, 1100), 0.015, 0.3); rustle(s, 0.01, s.rand(0.3, 0.55), s.rand(0.3, 0.5), 1000); glue(s, 3.5);
}, { level: 0.1, gap: 0.25, vars: 4 });
def('melee_body', 'Hollow, padded thud of a blow to the ribs', 0.35, (s) => {
  const f = s.rand(105, 140), d = s.rand(0.03, 0.048);
  drum(s, 0, f, d, 1.1, 1.9); contact(s, 0, f * 2.6, d * 0.8, s.rand(0.6, 0.9), 1.3, 0.002); contact(s, 0.003, s.rand(600, 900), 0.012, s.rand(0.25, 0.5));
  rustle(s, 0.01, s.rand(0.15, 0.25), 0.22, 850); s.filter('hp', 30); glue(s, 3);
}, { level: 0.11 });
def('melee_brace', 'Shoulders and feet setting as an opponent loads a blow', 0.5, (s) => {
  const d = s.rand(0.36, 0.46);
  contact(s, 0, 500, 0.018, 0.35); rustle(s, 0, d, 0.8, s.rand(900, 1300)); air(s, d, s.rand(300, 400), s.rand(800, 1100), 0.7, 0.7);
  hiss(s, 1200, 1, 0.25, arc(0.02, 0.14, 0.3)); glue(s, 5);
}, { level: 0.055, gap: 0.3 });

def('stumble_steps', 'Hurried, uneven steps catching balance', 0.6, (s) => {
  [[0, 1], [0.13, 0.7], [0.32, 0.5]].forEach(([t, g]) => { const u = t > 0 ? t + s.rand(0, 0.04) : 0; body(s, u, 120, 0.025, g * 0.8); contact(s, u, 700, 0.015, g * 0.7); texture(s, 1100, 0.8, 6000, g * 0.4, arc(u, 0.1, 0.2), 0.005); });
  glue(s, 5);
}, { level: 0.04, gap: 0.4, vars: 3 });

function grunt(s: Synth, t: number, f: number, dur = 0.22, to = 0.8) {
  const l = s.layer(dur);
  l.tone(f, { wave: 'saw', to: f * to, dur, a: 0.02, r: dur * 0.5, vib: [28, 0.03] });
  l.noise({ f: 1000, dur, amp: 0.15, a: 0.02, r: dur * 0.5 });
  const up = formants(f);
  s.mix(l.layer(dur).mix(l).filter('bp', 650 * up, 2.5), t, 1.2);
  s.mix(l.filter('bp', 1150 * up, 3), t, 0.8);
}

const voice = group('Fight voices', { level: 0.14, vars: 3, jitter: 0.07, range: 6, gap: 0.06 });
if (!SOUNDS.has('grunt_effort')) voice('grunt_effort', 'Short effort grunt when throwing a punch', 0.3, (s) => { grunt(s, 0, voiceHz(s.rng()), 0.15, 0.95); }, { level: 0.05, gap: 0.1 });
if (!SOUNDS.has('grunt_heavy')) voice('grunt_heavy', 'Harder grunt on a heavy hit or knockdown', 0.6, (s) => { grunt(s, 0, voiceHz(s.rng() * 0.7), 0.38, 0.9); }, { level: 0.085, gap: 0.15 });
