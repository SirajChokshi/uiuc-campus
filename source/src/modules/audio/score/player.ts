import { clamp } from '../dsp.ts';
import { calmMood } from '../peaceful-audio/music.ts';
import type { Mixer } from '../mixer.ts';
import { tierOf, type ScoreMood } from './compose.ts';
import type { Cue, Mood } from './director.ts';

interface Stream { mood: ScoreMood; variant: number; night: boolean; out: GainNode; filter: BiquadFilterNode; srcs: Set<AudioBufferSourceNode>; bar: number; next: number; waiting: boolean; tier: number; dead: boolean; sent: number; cutoff: number; faded: number }

const GAIN: Record<ScoreMood, number> = { explore: 0.8, quest: 0.7, drive: 0.6, chase: 0.6 };
const calm = (m: ScoreMood) => m === 'explore' || m === 'quest';
const AHEAD = 0.7;

export class ScorePlayer {
  private m: Mixer;
  private out: GainNode;
  private live: Stream | null = null;
  private fading = new Set<Stream>();
  private cue: Cue | null = null;
  private lite: boolean;
  bars = 0;
  late = 0;

  constructor(m: Mixer, lite = false) {
    this.m = m; this.lite = lite;
    this.out = m.ac.createGain();
    const hp = m.ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38;
    this.out.connect(hp).connect(m.input.music);
  }

  set(cue: Cue, ahead = AHEAD) {
    if (calmMood(cue.mood) !== cue.mood) cue = { ...cue, mood: calmMood(cue.mood) };
    this.cue = cue;
    const s = this.live, ac = this.m.ac, now = ac.currentTime;
    if (cue.mood === 'silent') { if (s) this.end(s, calm(s.mood) ? 2.5 : 1.6); return; }
    const drop = !!s && s.mood === cue.mood && !calm(s.mood) && s.tier >= 0 && s.tier <= 1 && tierOf(cue.intensity) >= s.tier + 2;
    if (!s || s.mood !== cue.mood || drop) {
      if (s) this.end(s, drop ? 0.3 : calm(cue.mood) ? 2 : 0.8);
      if (this.fading.size > 2) for (const f of this.fading) { if (this.fading.size <= 2) break; this.kill(f); this.fading.delete(f); }
      const out = ac.createGain(), filter = ac.createBiquadFilter(), g = this.gain(cue);
      const fade = calm(cue.mood) ? 3 : 0.15;
      out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(g, now + fade);
      filter.type = 'lowpass'; filter.Q.value = 0.3; filter.frequency.value = this.cutoff(cue);
      filter.connect(out).connect(this.out);
      this.live = { mood: cue.mood, variant: cue.variant, night: cue.night, out, filter, srcs: new Set(), bar: 0, next: now + 0.05, waiting: false, tier: drop ? s!.tier : -1, dead: false, sent: g, cutoff: this.cutoff(cue), faded: now + fade };
    } else {
      const g = this.gain(cue);
      if (Math.abs(g - s.sent) > 0.02 && now >= s.faded) { s.sent = g; s.out.gain.setTargetAtTime(g, now, 0.5); }
      const c = this.cutoff(cue);
      if (Math.abs(c - s.cutoff) > s.cutoff * 0.08) { s.cutoff = c; s.filter.frequency.setTargetAtTime(c, now, 0.4); }
    }
    this.pump(ahead);
  }

  private gain(c: Cue) { return c.mood === 'silent' ? 0 : GAIN[c.mood] * c.level * (calm(c.mood) ? 1 : 0.8 + 0.25 * c.intensity); }
  private cutoff(c: Cue) { return c.mood === 'chase' || c.mood === 'drive' ? 5000 * 3.2 ** clamp(c.intensity * 1.3) : 16000; }

  pump(ahead = AHEAD) {
    const s = this.live, cue = this.cue, now = this.m.ac.currentTime;
    if (!s || !cue || s.waiting || s.next > now + ahead) return;
    let tier = tierOf(cue.intensity);
    if (s.tier >= 0 && tier !== s.tier && tierOf(cue.intensity + (tier > s.tier ? -0.03 : 0.05)) === s.tier) tier = s.tier;
    const prev = s.tier;
    s.waiting = true; s.tier = tier;
    const req = { mood: s.mood, tier, prev, bar: s.bar++, variant: s.variant, night: s.night, lite: this.lite };
    this.m.job({ kind: 'score', req }, (d) => {
      s.waiting = false;
      if (s.dead) return;
      const t = this.m.ac.currentTime;
      let at = s.next;
      if (at < t + 0.02) { if (req.bar > 0) this.late++; at = t + 0.04; }
      const src = this.m.ac.createBufferSource();
      src.buffer = this.m.buffer(d.pcm);
      src.connect(s.filter);
      s.srcs.add(src);
      src.onended = () => { s.srcs.delete(src); src.disconnect(); src.buffer = null; if (s.dead && !s.srcs.size) this.drop(s); };
      src.start(at);
      s.next = at + d.length!;
      this.bars++;
      this.pump(ahead);
    }, true);
  }

  private end(s: Stream, sec: number) {
    const t = this.m.ac.currentTime;
    this.live = null; s.dead = true;
    const g = s.out.gain;
    if (t < s.faded) { if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else { const v = g.value; g.cancelScheduledValues(t); g.setValueAtTime(v, t); } }
    g.setTargetAtTime(0, t, sec / 4);
    if (!s.srcs.size) { this.drop(s); return; }
    this.fading.add(s);
    for (const src of s.srcs) try { src.stop(t + sec * 1.3); } catch {   }
  }
  private kill(s: Stream) { for (const src of s.srcs) { src.onended = null; try { src.stop(); } catch {   } src.disconnect(); } s.srcs.clear(); }
  private drop(s: Stream) { this.fading.delete(s); s.filter.disconnect(); s.out.disconnect(); }

  get info() {
    let bytes = 0, chunks = 0;
    for (const s of [this.live, ...this.fading]) if (s) for (const src of s.srcs) { chunks++; if (src.buffer) bytes += src.buffer.length * src.buffer.numberOfChannels * 4; }
    return { mood: (this.live?.mood ?? 'silent') as Mood, tier: this.live?.tier ?? -1, bars: this.bars, late: this.late, chunks, bytes };
  }
}
