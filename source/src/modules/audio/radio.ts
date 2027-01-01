import type { Clips } from './clips.ts';
import { sourceBytes, trackSource } from './hillclimb/mem-sfx-radio.ts';
import { radioIn } from './nsound/drivemix.ts';
import { SOUNDS } from './library.ts';
import type { Clip, Mixer } from './mixer.ts';
import { Programme, SONG_BARS, STATIONS, type Station } from './music.ts';
import { fadeIn, holdIn } from './nsound/tunein.ts';
import { Rotation, clipBytes, type Recording, type Shelf } from './score/tracks.ts';

interface Live {
  station: Station; prog: Programme; out: GainNode; sources: Set<AudioBufferSourceNode>;
  index: number; next: number; waiting: boolean; dead: boolean;
  clip: Clip | null;
  until: number;
  titles: { at: number; title: string }[];
  list: Rotation<Recording> | null;
  span: number;
}

const BETWEEN = 1;
const PRELOAD = 8, GAP = 1.2, FORGET = 30;

export class Radio {
  title = '';
  readonly aired: string[] = [];
  private m: Mixer;
  private clips: Clips | null;
  private shelf: Shelf | null = null;
  private seed: number;
  private live: Live | null = null;
  private progs = new Map<string, Programme>();
  private airings = new Map<string, number>();
  private lists = new Map<string, { rot: Rotation<Recording>;   began: number }>();
  private origin: number;
  private tunedAt = -Infinity;
  private soften = false;
  private offAt = 0;

  constructor(m: Mixer, clips: Clips | null, seed: number) {
    this.m = m; this.clips = clips; this.seed = seed;
    this.origin = m.ac.currentTime - 30 - (seed % 40);
  }
  get station() { return this.live?.station ?? null; }

  setShelf(shelf: Shelf) {
    this.shelf = shelf;
    const id = this.live?.station.id;
    if (id) { this.stop(); this.tune(id, false); }
  }
  get bytes() {
    let live = 0;
    if (this.live?.list) for (const s of this.live.sources) live += sourceBytes(s);
    return Math.max(live, this.shelf?.bytes ?? 0) + clipBytes(this.live?.clip);
  }

  tune(id: string | null, fx = true) {
    const m = this.m;
    if (this.live?.station.id === id) return;
    const soft = this.soften;
    this.stop(soft && !id ? 1.2 : 0.3);
    if (fx) m.play(SOUNDS.get('radio_tune')!, { volume: id ? 0.8 : 0.4 });
    const station = STATIONS.find((s) => s.id === id);
    if (!station) return;
    const ac = m.ac, out = ac.createGain();
    holdIn(out, soft ? 2.5 : 0.4, ac.currentTime);
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 45;
    out.connect(hp).connect(radioIn(m));
    let p = this.progs.get(station.id);
    if (!p) this.progs.set(station.id, (p = new Programme(station, this.seed)));
    const elapsed = ac.currentTime - this.origin;
    let index = Math.floor(elapsed / p.barLen);
    if (index % SONG_BARS > SONG_BARS - 6) index += SONG_BARS - (index % SONG_BARS) + 4;
    const live: Live = { station, prog: p, out, sources: new Set(), index, next: ac.currentTime + 0.12, waiting: false, dead: false, clip: null, until: Infinity, titles: [], list: null, span: 0 };
    this.live = live;
    this.title = p.title(live.index);
    const hurried = fx && ac.currentTime - this.tunedAt < 0.8;
    this.tunedAt = ac.currentTime;
    if (this.shelf) { this.open(live, elapsed, hurried); return; }
    const key = `music:${station.id}`;
    if (this.clips?.has(key)) {
      live.waiting = true;
      this.title = '';
      void this.clips.load(key).then((list) => this.single(live, list[0] ?? null, elapsed));
    } else this.update();
  }
  blend(on: boolean) { this.soften = on; }

  private single(live: Live, clip: Clip | null, elapsed: number) {
    live.waiting = false;
    if (live.dead) return;
    live.clip = clip;
    const id = live.station.id, n = this.airings.get(id) ?? 0;
    this.airings.set(id, n + 1);
    if (live.clip && n % 2 === 0) this.air(live, this.m.ac.currentTime + 0.1, elapsed % Math.max(1, live.clip.buffer.duration * 0.6));
    else {
      if (live.clip) live.until = (Math.floor(live.index / SONG_BARS) + BETWEEN) * SONG_BARS;
      this.title = live.prog.title(live.index);
      this.update();
    }
  }

  private open(live: Live, elapsed: number, hurried: boolean) {
    const id = live.station.id, now = this.m.ac.currentTime;
    let l = this.lists.get(id);
    if (!l) { l = { rot: new Rotation(this.shelf!.get(id), this.seed, id), began: NaN }; this.lists.set(id, l); }
    if (!l.rot.size) { this.update(); return; }
    live.waiting = true; this.title = '';
    if (l.rot.size === 1) {
      const r = l.rot.current!;
      void r.load().then((c) => { if (!c) l.rot.drop(r); this.single(live, c, elapsed); });
      return;
    }
    live.list = l.rot;
    for (let i = 0; i < 20 && now - l.began > (l.rot.current?.duration ?? 120) - Math.min(15, (l.rot.current?.duration ?? 120) * 0.2); i++) {
      l.began += (l.rot.current?.duration ?? 120) + GAP;
      l.rot.next();
      if (i === 19) l.began = NaN;
    }
    const go = () => this.play(live, true);
    if (hurried) setTimeout(() => { if (!live.dead) go(); }, 300); else go();
  }

  private play(live: Live, joining: boolean, ahead?: number) {
    const rot = live.list!, l = this.lists.get(live.station.id)!;
    const r = joining ? rot.current : rot.next();
    if (!r) { this.compose(live, ahead); return; }
    live.waiting = true;
    if (joining) this.title = r.title;
    void r.load().then((c) => {
      live.waiting = false;
      if (!c) rot.drop(r);
      if (live.dead) return;
      if (!c) { l.began = NaN; this.play(live, joining, ahead); return; }
      const now = this.m.ac.currentTime, len = c.buffer.duration;
      r.duration = len;
      let offset = 0, at = Math.max(live.next + (joining ? 0 : GAP), now + 0.05);
      if (joining) {
        offset = Number.isNaN(l.began) ? (now - this.origin) % (len * 0.4) : now - l.began;
        if (offset < 0 || offset > len * 0.85) offset = 0;
        at = now + 0.1;
      }
      l.began = at - offset;
      this.start(live, c, at, offset, r.ended ? 0.05 : 3);
      live.next = at + len - offset; live.span = len - offset;
      this.aired.push(r.id); if (this.aired.length > 16) this.aired.shift();
      this.update(ahead);
    });
  }
  private compose(live: Live, ahead?: number) {
    live.list = null; live.until = Infinity;
    if (!this.title) this.title = live.prog.title(live.index);
    this.update(ahead);
  }

  private start(live: Live, c: Clip, at: number, offset: number, fade: number) {
    const left = c.buffer.duration - offset;
    const g = this.m.ac.createGain();
    g.gain.setValueAtTime(c.gain, at + Math.max(0, left - fade)); g.gain.linearRampToValueAtTime(0, at + left);
    g.connect(live.out);
    const src = trackSource(this.m.ac, c.buffer); src.connect(g);
    live.sources.add(src);
    src.onended = () => { live.sources.delete(src); src.disconnect(); g.disconnect(); src.buffer = null; };
    fadeIn(live.out, at); src.start(at, offset);
    this.announce(live, at, c.title || live.station.genre);
  }

  private air(live: Live, at: number, offset: number) {
    const c = live.clip!;
    this.start(live, c, at, offset, 3);
    live.next = at + c.buffer.duration - offset;
    live.index = (Math.floor(live.index / SONG_BARS) + 1) * SONG_BARS;
    live.until = live.index + BETWEEN * SONG_BARS;
  }

  private announce(live: Live, at: number, title: string) {
    if (at <= this.m.ac.currentTime + 0.3 || !this.title) { this.title = title; return; }
    const prev = live.titles.length ? live.titles[live.titles.length - 1].title : this.title;
    if (prev !== title) live.titles.push({ at, title });
  }

  private source(live: Live, b: AudioBuffer) {
    const src = this.m.ac.createBufferSource(); src.buffer = b;
    src.connect(live.out);
    live.sources.add(src);
    src.onended = () => { live.sources.delete(src); src.disconnect(); src.buffer = null; };
    return src;
  }

  update(ahead = 1.5) {
    const live = this.live, now = this.m.ac.currentTime;
    if (!live) { if (this.shelf && now - this.offAt > FORGET) { this.shelf.clear(); this.offAt = Infinity; } return; }
    if (live.list && live.next - now < live.span - 1) { live.span = 0; this.shelf!.trim(); }
    while (live.titles.length && live.titles[0].at <= now) this.title = live.titles.shift()!.title;
    if (live.waiting) return;
    if (live.list) { if (live.next <= now + Math.max(ahead, PRELOAD)) this.play(live, false, ahead); return; }
    if (live.next > now + ahead) return;
    if (live.clip && live.index >= live.until) { this.air(live, Math.max(live.next, now + 0.03), 0); this.update(ahead); return; }
    live.waiting = true;
    this.m.job({ kind: 'bar', station: live.station.id, seed: this.seed, index: live.index++ }, (d) => {
      live.waiting = false;
      if (live.dead) return;
      const at = Math.max(live.next, this.m.ac.currentTime + 0.03);
      fadeIn(live.out, at); this.source(live, this.m.buffer(d.pcm)).start(at);
      live.next = at + d.length!;
      this.announce(live, at, d.title ?? '');
      this.update(ahead);
    });
  }

  stop(fade = 0.3) {
    const live = this.live;
    if (!live) return;
    this.live = null; this.title = ''; live.dead = true; this.offAt = this.m.ac.currentTime;
    const t = this.m.ac.currentTime;
    live.out.gain.cancelScheduledValues(t); live.out.gain.setValueAtTime(live.out.gain.value, t); live.out.gain.setTargetAtTime(0, t, fade / 5);
    for (const s of live.sources) try { s.stop(t + fade * 1.3); } catch {   }
  }
}
