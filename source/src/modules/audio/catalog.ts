import type { Gender } from '../characters/api.ts';
import { Synth, crossfadeLoop, fadeEdges, mulberry, normalize, wrapLoop, type Pcm } from './dsp.ts';
import { inVoice } from './voice/synth.ts';

export type Bus = 'sfx' | 'ambience' | 'music' | 'ui' | 'stinger';

export interface SoundDef {
  name: string;
  group: string;
  desc: string;
  dur: number;
  make: (s: Synth, bare?: boolean) => void;
  level: number;
  bus: Bus;
  loop?: 'fade' | 'wrap' | 'exact';
  stereo?: boolean;
  vars: number;
  jitter: number;
  range: number;
  gap: number;
  rate: number;
}

type Opts = Partial<Pick<SoundDef, 'level' | 'bus' | 'vars' | 'jitter' | 'range' | 'gap' | 'rate' | 'stereo'>>;

export const SOUNDS = new Map<string, SoundDef>();

export function group(name: string, defaults: Opts = {}) {
  return (id: string, desc: string, dur: number, make: SoundDef['make'], o: Opts = {}) => {
    SOUNDS.set(id, { name: id, group: name, desc, dur, make, level: 0.12, bus: 'sfx', vars: 1, jitter: 0.03, range: 6, gap: 0.03, rate: 32000, ...defaults, ...o });
  };
}
export function loopGroup(name: string, defaults: Opts = {}) {
  return (id: string, desc: string, dur: number, make: SoundDef['make'], mode: SoundDef['loop'] = 'fade', o: Opts = {}) => {
    SOUNDS.set(id, { name: id, group: name, desc, dur, make, loop: mode, level: 0.06, bus: 'sfx', vars: 1, jitter: 0, range: 8, gap: 0, rate: 24000, ...defaults, ...o });
  };
}

const XF = 0.5;

function renderChannel(d: SoundDef, variant: number, ch: number, bare: boolean) {
  const extra = d.loop === 'fade' ? XF : d.loop === 'wrap' ? 3 : 0;
  const s = new Synth(d.dur + extra, mulberry(variant * 7919 + ch * 104729 + 17, d.name), d.rate);
  d.make(s, bare);
  if (d.loop === 'fade') return crossfadeLoop(s.buf, d.rate, XF);
  if (d.loop === 'wrap') return wrapLoop(s.buf, d.rate, d.dur);
  if (d.loop === 'exact') return s.buf;
  return fadeEdges(s.buf, d.rate, 0.0005, Math.min(0.5, d.dur * 0.15));
}

export function renderSound(d: SoundDef, variant = 0, bare = false, gender?: Gender | null): Pcm {
  const ch = inVoice(gender, () => (d.stereo ? [renderChannel(d, variant, 0, bare), renderChannel(d, variant, 1, bare)] : [renderChannel(d, variant, 0, bare)]));
  return normalize({ rate: d.rate, ch }, d.level, !!d.loop);
}
