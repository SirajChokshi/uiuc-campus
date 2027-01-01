
import { clamp } from '../dsp.ts';
import type { Mixer } from '../mixer.ts';
import { Fader } from './fade.ts';
import { Layers, choose, handoff, hushedSearch, isHot, nextLine, pickShot, OPEN, sameGrid, shade, STAND_IN, swell, type Handoff } from './arrange.ts';
import type { Flavor } from './kinds.ts';
import type { Lay, Move } from './engine.ts';
import type { Want } from './feel.ts';
import { barOf, type Genre, type Part, type Piece } from './pack.ts';
import { TARGET, type Loaded, type Store } from './store.ts';

interface Stem { part: Part; voice: number }

interface Deck {
  id: number; cue: Loaded; genre: Genre;
  zero: number;
  origin: number; top: number;
    bar: number;
    next: number;
  busy: boolean;
  out: GainNode; tone: GainNode; filter: BiquadFilterNode; fader: Fader; sent: number; hz: number;
  srcs: Set<AudioBufferSourceNode>;
  layers: Layers; stems: Stem[]; serial: number;
  lays: Lay[]; moves: Move[];
  opening: { rise: number; prev: Deck | null; plan: Handoff | null } | null;
  under: { deck: Deck; gain: number; at: number } | null;
  mark: Mark | null;
    leave: number;
    stop: number;
  due: number; silent: number;
  value: number; accent: number; seen: number;
  queue: { from: number; src: AudioBufferSourceNode; plain: boolean }[];
  stale: AudioBufferSourceNode[];
}

export interface Mark { what: string; cue: string; at: number; off: number }

const SPAN = 0.4, AHEAD = 1.1, LEAD = 0.1;
const PATIENCE = 2.5;

const HASTE = 0.15;
const isCalm = (g: Genre) => g === 'roam' || g === 'roam_night';

const offGrid = (t: number, origin: number, step: number) => { const k = (t - origin) / step; return Math.abs(k - Math.round(k)) * step; };

export class LayerPlayer {
  mayClose: () => boolean = () => true;
  covered: () => boolean = () => false;
  private scope: { id: string; cues: Partial<Record<Genre, string>> } | null = null;
  bars = 0;
  late = 0;
  readonly marks: Mark[] = [];
  private m: Mixer;
  private store: Store;
  private cues: Piece[];
  private rate: number;
  private out: GainNode;
  private live: Deck | null = null;
  private going = new Set<Deck>();
  private pending: { piece: Piece; since: number; genre: Genre } | null = null;
  private before: Deck | null = null;
  private want: Want | null = null;
  private over = 0;
  private last: Partial<Record<Genre, string>> = {};
  private plays = new Map<string, number>();
  private turn = 0;
  private swept = -Infinity;

  constructor(m: Mixer, store: Store, cues: Piece[]) {
    this.m = m; this.store = store; this.cues = cues; this.rate = m.ac.sampleRate;
    this.out = m.ac.createGain();
    this.out.connect(m.input.music);
  }

  get output(): AudioNode { return this.out; }
  private get now() { return this.m.ac.currentTime; }
  private at(d: Deck, f: number) { return (d.zero + f) / this.rate; }
  private frames(sec: number) { return Math.round(sec * this.rate); }

  within(id: string | null) { if (id !== (this.scope?.id ?? null)) this.scope = id === null ? null : { id, cues: {} }; }

  find(w: Want): Piece | null {
    if (!w.genre) return null;
    const cur = this.pending?.piece ?? this.live?.cue.piece ?? null, g = this.pending?.genre ?? this.live?.genre;
    if (cur && g === w.genre && this.store.usable(cur)) return cur;
    const mine = this.scope?.cues[w.genre], had = mine && this.cues.find((c) => c.id === mine && this.store.usable(c));
    return had || choose(this.cues, w.genre, (c) => this.store.usable(c), w.variant, this.last, w.flavor, cur ?? this.before?.cue.piece ?? null);
  }
  prepare(g: Genre, variant: number, flavor?: Flavor) {
    const c = choose(this.cues, g, (q) => this.store.usable(q), variant, this.last, flavor, this.current);
    if (c) this.store.prepare(c);
  }
  get current(): Piece | null { return this.live?.cue.piece ?? this.pending?.piece ?? null; }
  serves(g: Genre) { return this.cues.some((c) => STAND_IN[g].includes(c.genre) && this.store.usable(c)); }

  crossIn(sec: number) { this.over = sec; }

  set(w: Want, dt = 0.1) {
    this.want = w;
    const piece = this.find(w), d = this.live;
    if (!piece || !w.genre) {
      this.over = 0; this.pending = null; this.before = null;
      if (d) this.finish(d);
      for (const g of this.going) if (g.silent === Infinity) this.close(g, this.now, g.leave);
    } else if (d && d.cue.piece === piece) {
      const shifted = d.genre !== w.genre && (d.genre === 'search' || w.genre === 'search');
      d.genre = w.genre;
      if (w.surge && !shifted && isHot(w.genre) && !d.opening && w.intensity - d.value > 0.25) this.restart(d, w);
      else this.follow(d, w, dt, shifted);
    } else if (this.reclaim(piece, w.genre)) {
      this.follow(this.live!, w, dt, false);
    } else if (this.pending?.piece !== piece) this.change(piece, w.genre);
    else this.pending.genre = w.genre;
    this.pump();
  }

  private change(piece: Piece, genre: Genre) {
    const job = (this.pending = { piece, since: this.now, genre }), d = this.live;
    if (d && this.unstarted(d)) this.before = this.withdraw(d);
    else if (d) {
      this.before = d;
      this.retire(d, isHot(d.genre) ? 1.4 : 2.5, PATIENCE);
    }
    if (this.before) this.before.due = this.now + PATIENCE;
    void this.store.load(piece, this.store.warm(piece) ? 0 : 0.7).then((l) => {
      const mine = this.pending === job, w = this.want;
      if (mine) this.pending = null;
      if (!mine || !l || !w?.genre) {
        if (l) this.store.unload(piece);
        if (mine) { if (this.before && this.before.silent === Infinity) this.close(this.before, this.now, this.before.leave); this.before = null; }
        return;
      }
      this.enter(l, w, false);
    });
  }

  private unstarted(d: Deck) { return !!d.opening || (!!d.under && this.going.has(d.under.deck) && this.now + 0.05 < Math.min(d.under.at, this.at(d, 0))); }

  private withdraw(d: Deck): Deck | null {
    let prev = d.opening?.prev ?? null;
    if (d.under) {
      prev = d.under.deck;
      prev.fader.fade(d.under.gain, this.now, 0.005, this.now);
      prev.silent = Infinity;
    }
    this.live = null; this.drop(d);
    if (prev && this.going.has(prev)) { prev.due = this.now + PATIENCE; return prev; }
    return null;
  }

  private reclaim(piece: Piece, genre: Genre) {
    const d = this.live, old = d ? (this.unstarted(d) ? d.opening?.prev ?? d.under?.deck : null) : this.before;
    if (!old || old.cue.piece !== piece || old.genre !== genre || !this.going.has(old)) return false;
    if (d) this.withdraw(d);
    this.pending = this.before = null;
    this.going.delete(old); old.leave = 0; this.live = old;
    this.last[piece.genre] = piece.id;
    return true;
  }

  private restart(d: Deck, w: Want) {
    void this.store.load(d.cue.piece).then((l) => {
      if (!l) return;
      if (this.live !== d || !this.want?.genre) { this.store.unload(d.cue.piece); return; }
      this.before = d; this.retire(d, 0.3, 1);
      this.enter(l, this.want.genre === w.genre ? this.want : w, true);
    });
  }

  private forget() { this.want = null; this.pending = null; this.before = null; }

  private valueOf(d: Deck, w: Want) {
    if (!hushedSearch(d.genre, d.cue.piece)) return w.intensity;
    return Math.min(0.2 * clamp((w.intensity - 0.4) / 0.5), 0.4 * (d.cue.stems[1]?.from ?? 1));
  }
  private toneOf(d: Deck, w: Want) {
    const level = clamp(w.ending || w.level, 0, 1.5), tilt = (1 - d.cue.piece.shape) * (0.02 - 0.16 * (1 - w.intensity));
    const lent = d.genre === 'search' || isCalm(d.genre) ? 1 : 10 ** ((TARGET[d.genre] - TARGET[d.cue.piece.genre]) / 20);
    return level * lent * (isCalm(d.genre) ? 1 : 1 + tilt) * this.shadeOf(d, w).gain;
  }
  private shadeOf(d: Deck, w: Want) {
    const c = d.cue.piece, r = shade(d.genre, w.intensity, c.shape, hushedSearch(d.genre, c), c.stems.length);
    r.hz = r.hz >= OPEN ? this.rate / 2 : Math.min(r.hz, this.rate * 0.45);
    return r;
  }
  private heard(d: Deck, i: number) { return d.layers.on[i] && !(d.stems[i + 1]?.part.swap && d.layers.on[i + 1]); }


  private enter(l: Loaded, w: Want, again: boolean) {
    const now = this.now, c = l.piece, genre = w.genre!, ac = this.m.ac, rate = this.rate;
    const old = this.before;
    const prev = old && this.going.has(old) && old.silent === Infinity ? old : null;
    this.before = null; this.last[c.genre] = c.id; this.turn++;
    if (this.scope && genre !== 'search') this.scope.cues[genre] = c.id;

    const bar = barOf(c) * rate, out = ac.createGain(), tone = ac.createGain(), filter = ac.createBiquadFilter();
    filter.type = 'lowpass'; filter.Q.value = -3;
    out.connect(filter).connect(tone).connect(this.out);
    const d: Deck = {
      id: ++this.store.serial, cue: l, genre, zero: 0, origin: 0, top: 0, bar, next: 0, busy: false, out, tone, filter, fader: new Fader(out.gain, now), sent: 1, hz: OPEN,
      srcs: new Set(), layers: new Layers(), stems: [], serial: 0, lays: [], moves: [], opening: null, under: null, mark: null, leave: 0, stop: Infinity, due: 0, silent: Infinity, value: 0, accent: -Infinity, seen: 0, queue: [], stale: [],
    };
    d.sent = this.toneOf(d, w); tone.gain.value = d.sent;
    d.hz = filter.frequency.value = this.shadeOf(d, w).hz;
    const v = (d.value = this.valueOf(d, w));
    const soonest = now + LEAD, has = (p: Part) => l.frames.has(p.id);
    const locked = !!prev && !again && sameGrid(prev.cue.piece, c);
    const grid = prev ? this.at(prev, prev.origin) : 0, oldBar = prev ? prev.bar / rate : 1;
    let plan: Handoff | null = null;
    if (prev) {
      if (again) {
        const beat = oldBar / prev.cue.piece.beats, at = grid + nextLine(soonest - grid, beat);
        plan = { at, rise: 0.01, fall: 0.25, fallAt: at, parts: prev.cue.piece.beats };
      } else plan = handoff(soonest + 0.05, grid, oldBar, prev.cue.piece.beats, genre, locked);
    }
    const lost = hushedSearch(genre, c);
    const hit = prev && !locked && !lost ? pickShot(c.transition.filter((p) => !again || !p.lead), has, v, this.turn) : null;
    const intro = locked || again || lost || (hit && genre === 'chase') ? null : pickShot(c.intro, has, v, this.turn);
    const bridge = intro ? null : hit;
    let lead = 0;
    if (bridge?.lead && plan) {
      lead = this.span(d, bridge);
      const at = grid + nextLine(soonest + lead / rate - grid, oldBar);
      plan = { ...plan, at, fallAt: plan.fallAt + at - plan.at, parts: 1 };
    }
    d.zero = this.frames(plan ? plan.at : soonest) - lead;
    if (prev && plan) {
      prev.due = Infinity;
      d.mark = { what: again ? 'surge' : 'switch', cue: c.id, at: plan.at, off: offGrid(this.at(d, lead), grid, oldBar / plan.parts) };
    }
    if (intro) this.shot(d, intro, lead);
    d.top = lead + (intro ? this.span(d, intro) : 0);
    let from = 0;
    if (locked && prev) { from = (d.zero + d.top - prev.zero - prev.origin) % l.loop; if (from < 0) from += l.loop; }
    else if (!intro && c.starts.length) {
      const n = (this.plays.get(c.id) ?? -1) + (again ? 0 : 1);
      this.plays.set(c.id, Math.max(0, n)); from = Math.round(c.starts[Math.max(0, n) % c.starts.length] * bar);
    }
    d.origin = d.top - from;
    if (bridge) { this.shot(d, bridge, 0); d.accent = d.top; }
    d.layers.reset(l.stems.map((p) => p.from));
    d.layers.open(v);
    l.stems.forEach((p, i) => this.mount(d, p, d.top, from, d.layers.on[i] && !(l.stems[i + 1]?.swap && d.layers.on[i + 1]) ? 1 : 0));
    const rise = this.over || (lead ? 0.05 : plan?.rise) || (isHot(genre) ? 0.01 : intro ? 0.25 : 2.5);
    this.over = 0;
    d.seen = Math.floor((d.top - d.origin) / bar);
    d.opening = { rise, prev, plan };
    if (!plan) this.mark('start', c.id, this.at(d, d.top), 0);
    this.live = d;
    void this.store.settled(l).then(() => this.join(d));
    this.fill(d);
  }

  private mount(d: Deck, p: Part, at: number, from: number, gain: number, index = d.stems.length) {
    const s: Stem = { part: p, voice: d.serial++ };
    d.stems.splice(index, 0, s);
    d.lays.push({ voice: s.voice, file: p.id, at, from, loop: d.cue.loop, gain, trim: p.trim });
    return s;
  }
  private shot(d: Deck, p: Part, at: number, gain = 1) { d.lays.push({ voice: d.serial++, file: p.id, at, from: 0, loop: 0, gain, trim: p.trim }); }
  private span(d: Deck, p: Part) { const bars = p.bars || Math.max(1, Math.round((d.cue.frames.get(p.id) ?? d.bar) / d.bar)); return Math.round(bars * d.bar); }

  private join(d: Deck) {
    if (d !== this.live || !this.store.gather(d.cue).length) return;
    const keep = new Map(d.stems.map((s, i) => [s.part, d.layers.on[i]]));
    const at = Math.max(d.next, d.top);
    d.cue.stems.forEach((p, i) => { if (!keep.has(p)) this.mount(d, p, at, at - d.origin, 0, i); });
    d.layers.reset(d.stems.map((s) => s.part.from), d.stems.map((s) => keep.get(s.part) ?? false));
  }


  private line(d: Deck, step = d.bar) { const f = Math.max(d.next, d.top); return Math.round(d.origin + nextLine(f - d.origin, step)); }

  private follow(d: Deck, w: Want, dt: number, shifted: boolean) {
    const v = this.valueOf(d, w), g = this.toneOf(d, w), now = this.now;
    const ease = shifted ? (d.genre === 'search' ? 0.45 : 0.15) : isCalm(d.genre) ? 1.5 : 0.7, hz = this.shadeOf(d, w).hz;
    if (Math.abs(g - d.sent) > 0.015) { d.sent = g; d.tone.gain.setTargetAtTime(g, now, ease); }
    if (Math.abs(hz - d.hz) > d.hz * 0.04 || (shifted && hz !== d.hz)) { d.hz = hz; d.filter.frequency.setTargetAtTime(hz, now, ease); }
    if (d.opening) return;
    const jump = shifted || v - d.value > 0.3;
    const moves = d.layers.update(dt, v, d.genre === 'search' ? 'chase' : d.genre, shifted || (v < d.value - 0.35));
    const rising = moves.filter((k) => k.on).length, sec = d.bar / this.rate;
    const found = shifted && d.genre === 'chase' && (rising > 0 || d.stems.length === 1);
    const surge = (rising > 0 && isHot(d.genre) && (rising > 1 || jump)) || (found && d.cue.piece.transition.length > 0);
    let grid = d.bar;
    if (shifted && (moves.length || surge)) {
      this.hasten(d);
      const beats = d.cue.piece.beats, half = beats % 2 === 0 ? d.bar / 2 : d.bar / beats;
      if (this.line(d) - d.next > this.frames(0.9)) grid = this.line(d, half) - d.next > this.frames(0.9) ? d.bar / beats : half;
    }
    for (const { i, on } of moves) {
      const s = d.stems[i], step = on && s.part.quick && !shifted ? d.bar / d.cue.piece.beats : grid, at = this.line(d, step);
      const len = this.frames(!on && shifted ? clamp(sec * 0.6, 0.8, 1.4) : swell(d.genre, sec, on, on && surge));
      d.moves.push({ voice: s.voice, at, len, to: this.heard(d, i) ? 1 : 0, lin: s.part.swap });
      if (s.part.swap) d.moves.push({ voice: d.stems[i - 1].voice, at, len, to: this.heard(d, i - 1) ? 1 : 0, lin: true });
      this.mark(on ? 'in' : 'out', s.part.layer, this.at(d, at), offGrid(at, d.origin, step) / this.rate);
    }
    if (surge && (rising > 1 || found)) {
      const p = pickShot(d.cue.piece.transition.filter((q) => !q.lead), (q) => d.cue.frames.has(q.id), v, this.turn++), at = this.line(d, grid);
      if (p && at - d.accent > d.bar * (shifted ? 4 : 8)) { this.shot(d, p, at); d.accent = at; }
    }
    d.value = v;
  }

  private hasten(d: Deck) {
    if (d.busy || d.moves.length || d.lays.length || d.stale.length) return;
    let k = d.queue.length;
    while (k > 0 && d.queue[k - 1].plain && this.at(d, d.queue[k - 1].from) >= this.now + HASTE) k--;
    if (k === d.queue.length) return;
    const back = d.queue.splice(k);
    d.next = back[0].from;
    d.stale = back.map((q) => q.src);
  }
  private cut(d: Deck) {
    for (const s of d.stale) { d.srcs.delete(s); s.onended = null; try { s.stop(); } catch {   } s.disconnect(); s.buffer = null; }
    d.stale = [];
  }


  private finish(d: Deck) {
    if (this.unstarted(d)) { this.withdraw(d); return; }
    const c = d.cue.piece, pos = this.frames(this.now) - d.zero, close = this.mayClose();
    const p = pos >= d.top && close ? pickShot(c.outro, (q) => d.cue.frames.has(q.id), d.value, this.turn++) : null;
    if (!p) { this.bow(d, close); return; }
    const at = this.line(d);
    this.retire(d, 0.1, 0);
    const calm = isCalm(d.genre), gone = this.frames(calm ? clamp(d.bar / this.rate / 3, 0.5, 1) : 0.15);
    for (const s of d.stems) d.moves.push({ voice: s.voice, at, len: gone, to: 0 });
    this.shot(d, p, at, calm ? 0.7 + 0.3 * (d.layers.count / d.stems.length) ** 2 : 1);
    d.stop = at + (d.cue.frames.get(p.id) ?? 0);
    d.silent = this.at(d, d.stop) + 0.05;
    this.mark('outro', d.cue.piece.id, this.at(d, at), offGrid(at, d.origin, d.bar) / this.rate);
  }

  private bow(d: Deck, ending: boolean) {
    const c = d.cue.piece, bar = d.bar / this.rate, now = this.now, calm = isCalm(d.genre);
    if (!ending && this.covered()) {
      this.retire(d, 1.4, 0); this.close(d, now, 1.4);
      return;
    }
    const len = c.fade ? clamp(c.fade * bar, 0.5, 12) : clamp((calm ? 2 : 1.5) * bar, calm ? 4 : 2.4, calm ? 8 : 4.5);
    const t0 = this.at(d, d.origin), soon = Math.max(now + 0.03, this.at(d, d.top)), wait = calm ? 3 : 1.3;
    let step = bar, at = t0 + nextLine(soon - t0, step);
    if (at - soon > wait && c.beats % 2 === 0) { step = bar / 2; at = t0 + nextLine(soon - t0, step); }
    if (at - soon > wait) { step = bar / c.beats; at = t0 + nextLine(soon - t0, step); }
    this.retire(d, len, 0);
    this.close(d, at, len);
    d.filter.frequency.setTargetAtTime(Math.min(d.hz, c.shape > 0 ? 500 : 1500), at, len / 2.5);
    this.mark('fade', c.id, at, offGrid(at, t0, step));
  }

  private retire(d: Deck, sec: number, wait: number) {
    if (this.live === d) this.live = null;
    d.leave = sec; d.due = this.now + wait;
    if (d.opening) { if (d.opening.prev) d.opening.prev.due = this.now + PATIENCE; this.drop(d); return; }
    this.going.add(d);
  }
  private close(d: Deck, at: number, sec: number) {
    d.fader.fade(0, at, sec, this.now);
    d.silent = d.fader.end + 0.05;
    if (d.leave && this.at(d, d.next) < d.silent) this.fill(d);
  }
  private drop(d: Deck) {
    this.going.delete(d);
    if (this.before === d) this.before = null;
    d.leave ||= 1; d.silent = -1;
    for (const s of d.srcs) { s.onended = null; try { s.stop(); } catch {   } s.disconnect(); }
    d.srcs.clear(); d.queue = []; d.stale = [];
    d.out.disconnect(); d.filter.disconnect(); d.tone.disconnect();
    this.store.end(d.id);
    this.store.unload(d.cue.piece);
  }


  pump() {
    const now = this.now;
    for (const d of this.going) {
      if (d.silent === Infinity && now >= d.due) this.close(d, now, d.leave);
      if (now > d.silent + 0.1) { this.drop(d); continue; }
      this.fill(d);
    }
    const d = this.live;
    if (d) {
      if (!d.opening) { const b = Math.floor((now * this.rate - d.zero - d.origin) / d.bar); if (b > d.seen && now >= this.at(d, d.top)) { this.bars += 1; d.seen = b; } }
      this.fill(d);
    }
    if (now - this.swept > 5) { this.swept = now; this.store.sweep(); }
  }

  private fill(d: Deck) {
    if (d.busy || d.silent < 0 || d.next >= d.stop) return;
    const t = this.at(d, d.next);
    if (t >= d.silent || t > this.now + AHEAD) return;
    if (!d.opening && t < this.now - 0.005) { this.late++; d.next = this.frames(this.now + 0.05) - d.zero; d.queue = []; }
    const from = d.next, n = Math.min(this.frames(SPAN), d.stop - from);
    if (n <= 0) return;
    d.busy = true; d.next = from + n;
    const { moves, lays } = d; d.moves = []; d.lays = [];
    const plain = !moves.length && !lays.length && !d.opening;
    this.store.render(d.id, from, n, moves, lays, (ch) => { d.busy = false; this.place(d, from, ch, plain); });
  }

  private place(d: Deck, from: number, ch: Float32Array[], plain: boolean) {
    if (d.silent < 0) return;
    const ac = this.m.ac, now = ac.currentTime;
    let t = this.at(d, from), skip = 0;
    const o = d.opening;
    if (o) {
      d.opening = null;
      if (t < now + 0.02) {
        const lag = this.frames(now + 0.04) - (d.zero + from), wait = lag / this.rate;
        if (o.plan) o.plan = { ...o.plan, at: o.plan.at + wait, fallAt: o.plan.fallAt + wait };
        d.zero += lag; t = this.at(d, from);
        if (o.plan) this.late++;
      }
      d.fader.fade(d.cue.gain, t, o.rise, now);
      for (const g of this.going) {
        if (g.silent !== Infinity) { if (g.stop < Infinity && g.silent - now > 1) this.close(g, t, 0.6); continue; }
        if (g === o.prev && o.plan) { d.under = { deck: g, gain: g.fader.value(o.plan.fallAt), at: o.plan.fallAt }; this.close(g, o.plan.fallAt, o.plan.fall); } else this.close(g, t, 0.6);
      }
      this.bars++;
      if (d.mark) this.mark(d.mark.what, d.mark.cue, d.mark.at, d.mark.off);
    }
    if (!o && t < now) { skip = Math.ceil((now - t) * this.rate) + 64; this.late++; if (skip >= ch[0].length) { this.fill(d); return; } }
    if (t >= d.silent) { this.fill(d); return; }
    if (d.stale.length) this.cut(d);
    const src = ac.createBufferSource();
    src.buffer = this.m.buffer({ rate: this.rate, ch });
    src.connect(d.out);
    d.srcs.add(src);
    src.onended = () => { d.srcs.delete(src); src.disconnect(); src.buffer = null; };
    src.start(this.at(d, from + skip), skip / this.rate);
    while (d.queue.length && this.at(d, d.queue[0].from) <= now) d.queue.shift();
    d.queue.push({ from, src, plain: plain && !skip });
    this.fill(d);
  }

  private mark(what: string, cue: string, at: number, off: number) {
    this.marks.push({ what, cue, at, off });
    if (this.marks.length > 40) this.marks.shift();
  }

  get idle() { return !this.live && !this.going.size && !this.pending; }

  dispose() {
    this.forget();
    if (this.live) { const d = this.live; this.live = null; this.drop(d); }
    for (const d of [...this.going]) this.drop(d);
    this.out.disconnect();
  }

  get info() {
    let bytes = this.store.bytes, chunks = 0;
    for (const d of this.going) for (const s of d.srcs) { chunks++; if (s.buffer) bytes += s.buffer.length * 8; }
    const d = this.live;
    if (d) for (const s of d.srcs) { chunks++; if (s.buffer) bytes += s.buffer.length * 8; }
    return {
      cue: d?.cue.piece.id ?? '', title: d?.cue.piece.title ?? '', genre: (d?.genre ?? '') as Genre | '', value: d?.value ?? 0,
      layers: d ? d.stems.filter((_, i) => this.heard(d, i)).map((s) => s.part.layer) : [],
      bar: d && !d.opening ? Math.floor((((this.now * this.rate - d.zero - d.origin) % d.cue.loop) + d.cue.loop) % d.cue.loop / d.bar) : -1,
      chunks, bytes,
    };
  }
}
