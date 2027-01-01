import { group, type SoundDef } from '../catalog.ts';
import type { Synth } from '../dsp.ts';
import { GAPS, soundOf, type Cue } from './cues.ts';
import { air, glass, glide, grain, hz, latch, partial, room, tock, warm } from './voices.ts';

const def = group('Phone', { bus: 'ui', jitter: 0, rate: 32000 });
type Opts = Partial<Pick<SoundDef, 'vars' | 'jitter'>>;

const dry = (c: Cue, desc: string, dur: number, level: number, make: (s: Synth) => void, o: Opts = {}) =>
  def(soundOf(c), desc, dur, (s) => { make(s); s.filter('hp', 110); }, { level, gap: GAPS[c] / 2, ...o });

function wet(c: Cue, desc: string, dur: number, level: number, mix: number, make: (s: Synth) => void, time = 0.55) {
  let right: Synth | null = null;
  def(soundOf(c), desc, dur, (s) => {
    if (right) { s.buf.set(right.buf); right = null; return; }
    make(s);
    right = s.layer(); right.buf.set(s.buf);
    room(s, mix, time, 0); room(right, mix, time, 1);
    s.filter('hp', 110); right.filter('hp', 110);
  }, { level, gap: GAPS[c] / 2, stereo: true });
}

dry('tap', 'Phone: soft keyboard tap', 0.09, 0.032, (s) => tock(s, 0.001, s.rand(680, 760), 1), { vars: 4, jitter: 0.02 });
dry('move', 'Phone: focus moving, a faint tick', 0.06, 0.015, (s) => tock(s, 0.001, s.rand(1100, 1200), 1, { body: 0.3, edge: 0.6, len: 0.7 }), { vars: 3, jitter: 0.015 });
dry('back', 'Phone: stepping back, a lower tap and a breath of falling air', 0.16, 0.03, (s) => {
  tock(s, 0.001, 560, 1, { edge: 0.7, len: 1.2 });
  air(s, 0.005, 0.13, 2600, 900, 0.25, { peak: 0.3 });
});
dry('toggle', 'Phone: switch sliding over', 0.12, 0.032, (s) => {
  tock(s, 0.001, 950, 0.45, { body: 0.4, len: 0.7 });
  tock(s, 0.034, 800, 1, { len: 0.9 });
});

dry('open', 'Phone: waking as it comes up', 0.32, 0.032, (s) => {
  air(s, 0, 0.18, 700, 2200, 0.45, { peak: 0.5, q: 1 });
  tock(s, 0.06, 640, 0.8, { edge: 0.6, len: 1.3 });
  warm(s, 0.065, 0, 0.3, 0.045, 0.012, 0.7);
});
dry('lock', 'Phone: locking, a firm latch', 0.16, 0.04, (s) => {
  latch(s, 0.001, 2400, 0.5);
  latch(s, 0.024, 1800, 1);
  partial(s, 0.024, 330, 0.6, 0.013, 0.001, 0.5);
  partial(s, 0.024, 690, 0.45, 0.01, 0.001, 0.3);
});
dry('unlock', 'Phone: unlocking, a latch lifting', 0.3, 0.036, (s) => {
  latch(s, 0.001, 1900, 0.5);
  tock(s, 0.05, 860, 0.8, { body: 0.6 });
  air(s, 0.04, 0.2, 1200, 3600, 0.2, { peak: 0.35 });
  glass(s, 0.06, 7, 0.12, 0.06, 0.5);
});

dry('shutter', 'Phone: camera shutter', 0.24, 0.06, (s) => {
  const curtain = (t: number, f: number, a: number) => {
    latch(s, t, f, a);
    grain(s, t, f * 0.55, a, 0.016, 1.2);
    partial(s, t, 450, a * 0.5, 0.012, 0.0008, 0.4);
    for (let i = 1; i < 4; i++) grain(s, t + i * 0.006 + s.rand(0, 0.002), f * s.rand(0.8, 1.3), a * (0.6 / i), 0.003, 1.5);
  };
  curtain(0.001, 3200, 1);
  air(s, 0.01, 0.07, 2500, 4000, 0.2, { q: 2 });
  curtain(0.085, 2500, 0.85);
}, { vars: 2, jitter: 0.01 });

wet('receive', 'Phone: incoming text, three glass notes', 1.3, 0.065, 0.24, (s) => {
  glass(s, 0, 7, 0.8, 0.16);
  glass(s, 0.115, 14, 0.9, 0.17);
  glass(s, 0.25, 12, 1, 0.24);
  warm(s, 0.25, 0, 0.25, 0.2, 0.01, 0.5);
});
wet('notify', 'Phone: notification, two soft glass notes', 1, 0.058, 0.2, (s) => {
  glass(s, 0, 4, 0.85, 0.13, 0.8);
  glass(s, 0.1, 9, 1, 0.19, 0.8);
  warm(s, 0.1, -3, 0.2, 0.15, 0.01, 0.5);
});
dry('send', 'Phone: text sent, a rising whoosh', 0.4, 0.038, (s) => {
  air(s, 0, 0.32, 500, 4800, 1, { q: 1.6, peak: 0.55, curve: 0.8 });
  air(s, 0.04, 0.28, 900, 6500, 0.4, { q: 3, peak: 0.6, curve: 0.8 });
  glide(s, 0.02, 0.26, hz(-5), hz(12), 0.2, 0.6);
  partial(s, 0.2, hz(12), 0.1, 0.03, 0.01);
});

wet('success', 'Phone: done, two rising notes', 0.8, 0.046, 0.18, (s) => {
  warm(s, 0, 0, 0.7, 0.08, 0.006, 1.2);
  glass(s, 0, 0, 0.5, 0.09, 0.7);
  warm(s, 0.09, 7, 0.8, 0.13, 0.006, 1.2);
  glass(s, 0.09, 7, 0.6, 0.14, 0.7);
}, 0.4);
dry('error', 'Phone: refused, two muted knocks', 0.34, 0.045, (s) => {
  for (const [t, n, a] of [[0.001, -10, 1], [0.12, -12, 0.9]]) {
    warm(s, t, n, a, 0.032, 0.004, 2.4);
    partial(s, t, hz(n) * 1.5, a * 0.3, 0.025, 0.004);
    tock(s, t, 520, a * 0.7, { edge: 0.5 });
  }
});
wet('pay', 'Phone: payment made, a bright settled chime', 1.5, 0.075, 0.26, (s) => {
  tock(s, 0.001, 740, 0.5, { edge: 0.6 });
  glass(s, 0.05, 2, 0.55, 0.12);
  glass(s, 0.11, 7, 0.6, 0.14);
  glass(s, 0.18, 12, 1, 0.28);
  glass(s, 0.18, 16, 0.4, 0.22, 0.7);
  glass(s, 0.2, 19, 0.18, 0.18, 0.5);
  warm(s, 0.18, 0, 0.4, 0.25, 0.012, 0.6);
  warm(s, 0.18, -5, 0.25, 0.24, 0.015, 0.5);
}, 0.65);
