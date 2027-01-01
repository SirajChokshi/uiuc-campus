
import { SOUNDS, group } from '../catalog.ts';
import { mulberry, type Pcm, type Synth } from '../dsp.ts';
import { installCheckout } from './checkout.ts';
import { Track, mixdown } from './studio.ts';
import { RATE } from './synth.ts';
import type { Drum, Voice } from './voices.ts';

const D = 62;
type N = readonly [beat: number, semi: number, len: number];

class Cue extends Track {
  beat: number;
  take: number; dry: Synth;
  constructor(bpm: number, take: number, dry: Synth) { super(); this.beat = 60 / bpm; this.take = take; this.dry = dry; this.ch({ verb: 0.3 }); }
  coins(t: number, n: number, span: number, a = 0.09) {
    const s = this.dry;
    for (let i = 0; i < n; i++) {
      let at = t + (span * (i + s.rand(0, 0.8))) / n, amp = a * s.rand(0.55, 1);
      const f = s.rand(3100, 4400), p = [[1, 1, 0.08], [s.rand(1.42, 1.6), 0.7, 0.06], [2.2, 0.35, 0.03]] as const;
      for (let b = 0; b < (i % 3 ? 1 : 3); b++) { s.bell(f, p, at, amp, 0.0006); at += 0.07 / (b + 1); amp *= 0.5; }
    }
  }
  t(b: number) { return b * this.beat; }
  mel(v: Voice, notes: readonly N[], vel = 0.8, oct = 0, pan?: number) { for (const [b, s, l] of notes) this.note(v, D + s + oct * 12, this.t(b), this.t(l), vel, pan); return this; }
  chord(v: Voice, b: number, semis: readonly number[], len: number, vel = 0.6, roll = 0.012) {
    const each = vel / Math.sqrt(Math.max(1, semis.length / 2));
    semis.forEach((s, i) => this.note(v, D + s, this.t(b) + i * roll, this.t(len), each, (i / Math.max(1, semis.length - 1) - 0.5) * 1.1));
    return this;
  }
  arp(v: Voice, b: number, semis: readonly number[], gap: number, vel = 0.6, len = 2) {
    semis.forEach((s, i) => this.note(v, D + s, this.t(b) + i * gap, this.t(len), vel * (0.8 + (0.2 * i) / semis.length), (i / Math.max(1, semis.length - 1) - 0.5) * 1.2));
    return this;
  }
  drum(d: Drum, b: number, vel = 0.8, pan = 0) { this.hit(d, this.t(b), vel, pan); return this; }
}

const RISE: N[] = [[0, -5, 0.25], [0.25, 0, 0.25], [0.5, 4, 0.5]];

const defs: Record<string, [desc: string, dur: number, bpm: number, room: number, f: (c: Cue) => void, echo: number, vars: number]> = {};
const def = (id: string, desc: string, dur: number, bpm: number, room: number, f: (c: Cue) => void, echo = 0, vars = 1) => { defs[id] = [desc, dur, bpm, room, f, echo, vars]; };
const LEVEL: Record<string, number> = { objective: 0.085, activity_fail: 0.098, wanted_clear: 0.1, sleep: 0.085, home: 0.095 };
const fresh = group('Stingers', { level: 0.07, bus: 'stinger', jitter: 0, gap: 0.5 });
const add = (id: string, level: number, desc: string, dur: number, room: number, f: (c: Cue) => void, echo = 0, vars = 1) => { fresh(id, desc, dur, () => {}, { level }); def(id, desc, dur, 120, room, f, echo, vars); };

def('activity_start', 'Activity started: a rising call over strings', 2.8, 112, 0.7, (c) => {
  c.ch({ verb: 0.3, echo: 0.3 }); c.arp('pluck', 0, [0, 7, 12, 14, 16], 0.09, 0.7);
  c.ch({ verb: 0.35, wide: 12 }); c.chord('strings', 0.6, [-12, -5, 4, 7, 14], 2.6, 0.7); c.mel('horn', [[0.75, -5, 0.5], [1.25, 0, 2]], 0.7);
  c.ch({ verb: 0.2 }); c.drum('taiko', 0.75, 0.8); c.note('sub', D - 24, c.t(0.75), 0.9, 0.6); c.note('glock', D + 19, c.t(1.25), 1, 0.4, 0.3);
}, 0.2);

def('activity_success', 'Activity complete: brass fanfare over strings and timpani', 3.9, 120, 0.8, (c) => {
  c.ch({ verb: 0.3, wide: 8 });
  c.mel('brass', [...RISE, [1, 9, 0.4], [1.5, 7, 0.25], [1.75, 9, 0.25], [2, 12, 2.6]], 1);
  c.mel('brass', [[1, 4, 0.4], [2, 7, 2.6]], 0.6, 0, -0.4);
  c.chord('brass', 1, [-17, -10, -6, 2], 0.9, 0.6);
  c.chord('brass', 2, [-12, -5, 0, 4], 2.6, 0.8);
  c.ch({ verb: 0.4, wide: 14 }); c.chord('strings', 1.9, [-24, -12, -5, 4, 12, 16], 3, 0.8);
  c.ch({ verb: 0.5, echo: 0.3 }); c.arp('glock', 2, [12, 16, 19, 24, 28], 0.07, 0.5);
  c.ch({ verb: 0.3 });
  c.note('timpani', D - 19, c.t(1), 1, 0.8); c.note('timpani', D - 24, c.t(2), 1, 1); c.note('timpani', D - 24, c.t(1.75), 1, 0.5);
  c.drum('taiko', 2, 0.7); c.drum('crash', 2, 0.9, 0.3); c.note('sub', D - 24, c.t(2), 1.2, 0.7);
}, 0.19);

def('activity_fail', 'Activity failed: a falling line sinks into low strings', 3.6, 96, 0.8, (c) => {
  c.ch({ verb: 0.4 });
  c.mel('horn', [[0, 0, 0.45], [0.5, -2, 0.45], [1, -5, 2.2]], 0.9);
  c.mel('piano', [[0, 7, 1], [0.5, 5, 1], [1, 3, 2.5]], 0.7, 0, 0.3);
  c.ch({ verb: 0.4, wide: 12 }); c.chord('strings', 0, [-16, -9, -4, 0], 1, 0.5); c.chord('darkpad', 0.9, [-24, -17, -9], 2.6, 0.7); c.chord('strings', 1, [-24, -12, -9, -5], 2.6, 0.6);
  c.ch({ verb: 0.3 }); c.drum('taiko', 1, 0.8); c.note('braam', D - 24, c.t(1), 1.2, 0.6); c.drum('downer', 1, 0.6);
});

def('race_start', 'Race begins: engine-like stabs and a rising hit', 2.4, 128, 0.5, (c) => {
  for (const [b, l] of [[0, 0.4], [0.75, 0.4], [1.5, 1.8]] as const) {
    c.ch({ verb: 0.1, cents: -8 }).note('crunch', D - 24, c.t(b), c.t(l), 0.7, -0.7);
    c.ch({ verb: 0.1, cents: 8 }).note('crunch', D - 24, c.t(b) + 0.01, c.t(l), 0.7, 0.7);
    c.ch({ verb: 0.15 }).drum('kick', b, 0.9);
  }
  c.drum('snare', 0.75, 0.8); c.drum('impact', 1.5, 0.6); c.drum('crash', 1.5, 0.8, 0.3);
  c.ch({ verb: 0.3, echo: 0.3, wide: 10 }).chord('supersaw', 1.5, [0, 7, 12, 14], 1.4, 0.6);
}, 0.23);

def('objective', 'New objective or step completed', 1.6, 120, 0.5, (c) => {
  c.ch({ verb: 0.35, echo: 0.25 }); c.mel('vibes', [[0, 7, 1], [0.22, 12, 2]], 0.8); c.mel('marimba', [[0, 0, 1], [0.22, 7, 1]], 0.5, 0, -0.3); c.note('harp', D - 12, c.t(0.22), 1, 0.5);
}, 0.22);

def('checkpoint', 'Checkpoint passed', 1.1, 128, 0.45, (c) => {
  c.ch({ verb: 0.3, echo: 0.3 }); c.arp('pluck', 0, [7, 12, 19], 0.055, 0.8); c.note('glock', D + 24, 0.11, 1, 0.5, 0.4); c.note('sub', D - 12, 0.1, 0.2, 0.5);
}, 0.17);

def('collect', 'Collectible picked up', 1.3, 120, 0.5, (c) => {
  c.ch({ verb: 0.4, echo: 0.3 }); c.arp('kalimba', 0, [12, 16, 19, 24], 0.05, 0.8); c.note('glock', D + 31, 0.17, 1, 0.45, 0.4); c.note('celesta', D + 19, 0.15, 1, 0.4, -0.4);
}, 0.15);

def('unlock_reward', 'Reward or area unlocked', 3.2, 120, 0.8, (c) => {
  c.ch({ verb: 0.45, echo: 0.25 }); c.arp('harp', 0, [-7, 0, 2, 4, 9, 12, 14, 16, 21], 0.055, 0.7); c.arp('glock', 0.9, [16, 24], 0.12, 0.5);
  c.ch({ verb: 0.4, wide: 14 }); c.chord('strings', 0.2, [-19, -12, -8, -5, 2], 2.8, 0.6); c.mel('horn', [[0.8, -5, 0.4], [1.2, 0, 1.8]], 0.6);
  c.ch({ verb: 0.3 }).note('timpani', D - 19, c.t(1.2), 1, 0.5);
}, 0.24);

def('level_up', 'Rank up', 2.8, 128, 0.6, (c) => {
  c.ch({ verb: 0.3, echo: 0.3, wide: 10 }); c.mel('lead', [...RISE, [1, 7, 0.5], [1.5, 12, 2]], 0.9);
  c.chord('supersaw', 1.5, [-5, 0, 4, 7], 2, 0.7);
  c.ch({ verb: 0.2 }); c.drum('snare', 1, 0.6); c.drum('kick', 1.5, 0.9); c.drum('crash', 1.5, 0.8); c.note('synthbass', D - 24, c.t(1.5), 0.9, 0.8);
}, 0.23);

def('wanted', 'Wanted level raised: tense stabs', 2.2, 138, 0.7, (c) => {
  c.ch({ verb: 0.3 });
  for (const b of [0, 0.5]) { c.chord('brass', b, [-24, -17, -12, -11], 0.3, 0.9, 0); c.drum('taiko', b, 0.9); c.drum('anvil', b, 0.35, 0.4); }
  c.note('braam', D - 24, c.t(1), 1, 0.8); c.ch({ verb: 0.4, wide: 12 }).chord('strings', 0.8, [12, 13], 2.2, 0.35); c.drum('impact', 1, 0.45);
});

def('wanted_clear', 'Escaped the police: tension resolving', 3.2, 100, 0.8, (c) => {
  c.ch({ verb: 0.4, wide: 10 });
  c.chord('rhodes', 0, [-7, 0, 2, 7], 1.2, 0.7, 0.02);
  c.chord('rhodes', 1.25, [-12, -5, 2, 4, 7], 2.6, 0.8, 0.03);
  c.chord('strings', 1.2, [-24, -12, -5, 4, 14], 2.4, 0.5);
  c.ch({ verb: 0.5, echo: 0.3 }).mel('celesta', [[0.5, 7, 1], [1, 9, 1], [1.5, 16, 2]], 0.6);
  c.ch({ verb: 0.1 }).note('sub', D - 24, c.t(1.25), 1.3, 0.6);
}, 0.3);

def('busted', 'Arrested', 3.6, 100, 0.8, (c) => {
  c.ch({ verb: 0.35, wide: 8 });
  c.chord('brass', 0, [-24, -17, -12, -9], 0.4, 1, 0); c.drum('taiko', 0, 1); c.drum('anvil', 0, 0.4);
  c.chord('brass', 0.75, [-23, -16, -11, -7], 2.5, 1); c.drum('impact', 0.75, 0.9); c.note('braam', D - 23, c.t(0.75), 1.6, 0.8);
  c.chord('strings', 0.8, [-11, -4, 1], 3, 0.5);
});

def('death', 'Player down', 4.6, 80, 1, (c) => {
  c.ch({ verb: 0.45 }); c.drum('impact', 0, 1); c.note('timpani', D - 24, 0, 1, 0.9); c.note('braam', D - 24, 0.02, 2, 0.8);
  c.ch({ verb: 0.5, wide: 14 }); c.chord('strings', 0.2, [-24, -17, -9, 1], 3.4, 0.8); c.chord('choir', 0.5, [-12, -9, -5], 3, 0.5);
  c.ch({ verb: 0.6, echo: 0.3 }).mel('fmbell', [[1, 0, 2], [2, 1, 2], [3, -5, 2]], 0.5);
}, 0.4);

def('home', 'Arriving home: warm keys', 3, 90, 0.6, (c) => {
  c.ch({ verb: 0.4, wide: 10 }); c.chord('rhodes', 0, [-7, 0, 4, 7, 11], 3, 0.8, 0.07); c.mel('kalimba', [[1, 14, 1], [1.5, 16, 1]], 0.4, 0, 0.3);
});

def('sleep', 'Going to sleep: drifting lullaby', 4.4, 90, 0.9, (c) => {
  c.ch({ verb: 0.5, echo: 0.2 }); c.mel('celesta', [[0, 16, 1], [0.6, 12, 1], [1.2, 9, 1], [1.8, 7, 1], [2.6, 4, 2]], 0.7, 0, 0.2);
  c.ch({ verb: 0.5, wide: 14 }).chord('glasspad', 0, [-12, -5, 4, 7], 3.6, 0.6);
}, 0.4);

def('discover', 'Discovered a place of interest', 2.8, 100, 0.8, (c) => {
  c.ch({ verb: 0.45, echo: 0.3 }); c.arp('harp', 0, [0, 7, 12, 14, 19], 0.09, 0.75, 3); c.mel('whistle', [[0.8, 12, 1.8]], 0.3, 0, 0.2);
  c.ch({ verb: 0.5, wide: 14 }).chord('strings', 0.3, [-12, -5, 4, 7, 14], 2.4, 0.45);
}, 0.27);

def('heal', 'Health restored', 1.4, 120, 0.5, (c) => { c.ch({ verb: 0.4 }).arp('harp', 0, [7, 11, 14, 19], 0.07, 0.7); });

add('medal_bronze', 0.075, 'Bronze medal: a warm low chime under the fanfare', 1.5, 0.6, (c) => {
  c.ch({ verb: 0.4 }); c.arp('vibes', 0, [7, 12, 16], 0.08, 0.8); c.note('marimba', D, 0.16, 0.6, 0.5);
});
add('medal_silver', 0.085, 'Silver medal: a bright bell run over the fanfare', 1.5, 0.7, (c) => {
  c.ch({ verb: 0.45, echo: 0.25 }); c.arp('celesta', 0, [12, 16, 19, 24, 26], 0.06, 0.8); c.note('glock', D + 31, 0.3, 1, 0.5, 0.4);
}, 0.18);
add('medal_gold', 0.095, 'Gold medal: a cascade of harp and bells over the fanfare', 1.5, 0.8, (c) => {
  c.ch({ verb: 0.45, echo: 0.25 }); c.arp('harp', 0, [0, 4, 7, 12, 14, 16, 19, 24, 26], 0.045, 0.75);
  c.arp('glock', 0.2, [19, 24, 28, 31], 0.08, 0.6); c.drum('tamb', 0.8, 0.4, 0.3); c.drum('crash', 0.8, 0.35, -0.3);
  c.ch({ verb: 0.5, wide: 14 }).chord('choir', 0.6, [12, 16, 19], 1.2, 0.35);
}, 0.18);

const TIPS: number[][] = [[7, 12, 16], [4, 7, 12], [9, 12, 16]];
add('tip_paid', 0.095, 'Tip earned: a nod on mallets and coins in the jar', 1.4, 0.4, (c) => {
  const n = TIPS[c.take];
  c.ch({ verb: 0.3 }); c.arp(c.take === 1 ? 'kalimba' : 'marimba', 0, n, 0.07, 0.85); c.note('vibes', D + n[2], 0.14, 0.8, 0.45, 0.3);
  c.coins(0.16, 5, 0.22, 0.05);
}, 0, 3);
add('tip_great', 0.095, 'Five-star tip: a sparkling run and a shower of coins', 1.5, 0.5, (c) => {
  const n = [[0, 4, 7, 12, 14], [2, 4, 7, 12, 16], [7, 9, 12, 14, 19]][c.take];
  c.ch({ verb: 0.35, echo: 0.2 }); c.arp('marimba', 0, n.slice(0, 4), 0.06, 0.8); c.arp('glock', 0.12, n.slice(2).map((x) => x + 12), 0.06, 0.5);
  c.chord('vibes', 0.48, [0, 7, 16], 1.2, 0.45);
  c.coins(0.2, 10, 0.4, 0.05);
}, 0.16, 3);
add('tip_none', 0.06, 'No tip: a polite shrug on pizzicato', 1, 0.35, (c) => {
  c.ch({ verb: 0.25 }); c.mel('pizz', [[0, 2, 0.4], [0.3, 0, 0.8]], 0.9); c.mel('marimba', [[0, 2, 0.4], [0.3, 0, 0.8]], 0.5);
});

def('countdown', 'Countdown beat', 0.6, 120, 0.4, (c) => { c.ch({ verb: 0.25 }); c.note('piano', D + 7, 0, 0.3, 0.9); c.note('pluck', D + 19, 0, 0.2, 0.6); c.drum('taikohi', 0, 0.6); });
def('countdown_go', 'Final "go" hit', 1.4, 120, 0.6, (c) => {
  c.ch({ verb: 0.35, wide: 10 }); c.chord('brass', 0, [7, 12, 16], 1, 1); c.arp('pluck', 0, [12, 19, 24], 0.04, 0.7); c.drum('kick', 0, 0.9); c.drum('crash', 0, 0.8);
});
def('timer_tick', 'Low-time warning tick', 0.15, 120, 0.2, (c) => { c.ch({ verb: 0 }); c.note('pizz', D + 24, 0, 0.1, 0.8); c.drum('rim', 0, 0.5); });
def('notify', 'Gentle notification', 1, 120, 0.4, (c) => { c.ch({ verb: 0.3 }); c.mel('celesta', [[0, 12, 1], [0.2, 19, 1]], 0.8); });
def('message', 'Incoming text message', 0.9, 120, 0.3, (c) => { c.ch({ verb: 0.2 }); c.mel('kalimba', [[0, 14, 1], [0.16, 19, 1], [0.32, 26, 1]], 0.8); });
def('phone_open', 'Phone coming up', 0.45, 120, 0.2, (c) => { c.ch({ verb: 0.15 }); c.mel('marimba', [[0, 12, 1], [0.12, 19, 1]], 0.8); });
def('phone_close', 'Phone put away', 0.4, 120, 0.2, (c) => { c.ch({ verb: 0.15 }); c.mel('marimba', [[0, 19, 1], [0.11, 12, 1]], 0.8); });
def('save', 'Game saved', 1, 120, 0.4, (c) => { c.ch({ verb: 0.3 }); c.mel('rhodes', [[0, 7, 0.5], [0.2, 14, 1]], 0.8); });
def('no_money', 'Insufficient funds', 0.5, 120, 0.2, (c) => { c.ch({ verb: 0.15 }); c.mel('pizz', [[0, -4, 0.3], [0.25, -5, 0.4]], 1); c.mel('marimba', [[0, -4, 0.3], [0.25, -5, 0.4]], 0.6); });

export const OWN_STINGERS = new Set(['activity_start', 'activity_success', 'activity_fail']);

for (const [id, [desc, dur, bpm, room, f, echo, vars]] of Object.entries(defs)) {
  const d = SOUNDS.get(id);
  if (!d) continue;
  const takes = Array.from({ length: vars }, (_, i) => mulberry(i * 7919 + 17, id)());
  let pending: Pcm | null = null;
  const make = (s: Synth) => {
    if (pending) { s.buf.set(pending.ch[1].subarray(0, s.buf.length)); pending = null; return; }
    const c = new Cue(bpm, vars > 1 ? Math.max(0, takes.indexOf(s.rng())) : 0, s); f(c);
    const pcm = mixdown(c.evs, 0, { gain: 0.5, room, tone: 11000, pump: 0, delay: echo, fb: 0.3 }, dur);
    for (let i = 0; i < Math.min(s.buf.length, pcm.ch[0].length); i++) { const x = s.buf[i]; s.buf[i] = pcm.ch[0][i] + x; pcm.ch[1][i] += x * 0.8; }
    pending = pcm;
  };
  Object.assign(d, { desc, dur, make, rate: RATE, stereo: true, vars, ...(LEVEL[id] ? { level: LEVEL[id] } : {}) });
}
installCheckout();
