import type { AssetEntry } from '../../../core/assets.ts';
import { Clips, indexClips } from '../clips.ts';
import type { Pcm } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import { Mixer, type ClipSource } from '../mixer.ts';
import type { Cue } from '../score/director.ts';
import { loudnessOf } from './meter.ts';
import { ScorePlayer } from '../score/player.ts';
import type { Flavor } from './kinds.ts';
import { Engine } from './engine.ts';
import type { Want } from './feel.ts';
import { readPack, type EntryLike, lengthOf, type Files, type Genre, type Piece, type StingEvent } from './pack.ts';
import { LayerPlayer } from './player.ts';
import { Stings, soundOf } from './stings.ts';
import { SLACK, Store, inProcess, request } from './store.ts';
import { Vorbis } from './vorbis.ts';

type Extra = { surge?: boolean; sound?: string; event?: StingEvent; variant?: number; flavor?: Flavor; ease?: number };
export type Step = [at: number, genre: string | null, intensity: number, extra?: Extra];

async function preload(files: Files): Promise<Files> {
  const list = [...(files.entries?.values() ?? [])], bytes = new Map<string, ArrayBuffer>();
  for (const e of list) if (e.extra?.score) { const r = await files.fetch(e.path).catch(() => null); if (r?.ok) bytes.set(e.path, await r.arrayBuffer()); }
  return { entries: files.entries, fetch: async (p) => { const b = bytes.get(p); return b ? new Response(b.slice(0)) : new Response(null, { status: 404 }); } };
}

function stage(seconds: number, rate: number, files: Files) {
  const ac = new OfflineAudioContext(2, Math.round(seconds * rate), rate), m = new Mixer(ac, { reverb: false });
  const clock = clockFor(ac);
  const store = new Store(files, inProcess(new Engine(rate, Vorbis.open)), rate, () => clock.t);
  return { ac, m, clock, store };
}
function clockFor(ac: OfflineAudioContext) {
  const clock = { t: 0 }, make = ac.createGain.bind(ac);
  Object.defineProperty(ac, 'currentTime', { configurable: true, get: () => clock.t });
  ac.createGain = () => { const g = make(); g.disconnect = (() => {}) as GainNode['disconnect']; return g; };
  const biquad = ac.createBiquadFilter.bind(ac);
  ac.createBiquadFilter = () => { const f = biquad(); f.disconnect = (() => {}) as BiquadFilterNode['disconnect']; return f; };
  const source = ac.createBufferSource.bind(ac);
  ac.createBufferSource = () => {
    const n = source(), stop = n.stop.bind(n);
    n.stop = (t?: number) => stop(t ?? clock.t);
    n.disconnect = (() => {}) as AudioBufferSourceNode['disconnect'];
    return n;
  };
  return clock;
}
const done = async (ac: OfflineAudioContext): Promise<Pcm> => {
  delete (ac as { currentTime?: number }).currentTime;
  const b = await ac.startRendering();
  return { rate: b.sampleRate, ch: [b.getChannelData(0), b.getChannelData(1)] };
};
const port = new MessageChannel(), waiting: (() => void)[] = [];
port.port1.onmessage = () => waiting.shift()?.();
const settle = async () => { for (let i = 0; i < 3; i++) await new Promise<void>((ok) => { waiting.push(ok); port.port2.postMessage(0); }); };
const ask = (genre: string | null, intensity: number, o: Extra = {}): Want => ({ genre: genre as Want['genre'], intensity, level: 1, variant: o.variant ?? 0, flavor: o.flavor, surge: !!o.surge, searching: genre === 'search' });

export async function render(files: Files, seconds: number, steps: Step[], rate = 48000, raw = false, clips: ClipSource | null = null) {
  files = await preload(files);
  const { ac, m, clock, store } = stage(seconds, rate, files), pack = readPack(files.entries!.values());
  if (raw) { (AudioNode.prototype.disconnect as () => void).call(m.input.music); m.input.music.connect(ac.destination); }
  m.clips = clips;
  const p = new LayerPlayer(m, store, pack.cues);
  let heard: { genre: Genre; cue: string | null } = { genre: 'mission', cue: null };
  const st = new Stings(m, store, pack.stings, () => heard);
  p.mayClose = () => !st.closing;
  p.covered = () => st.covered;
  st.hushed = () => pack.cues.some((c) => store.usable(c));
  st.warm(...pack.stings.map((s) => s.event));
  await settle();
  let k = -1, cur = ask(null, 0), peak = 0, glide = { from: 0, to: 0, at: 0, len: 0 };
  const seen: string[] = [], marks = new Set(p.marks);
  for (let t = 0; t < seconds; t += 0.1) {
    clock.t = t;
    while (k + 1 < steps.length && steps[k + 1][0] <= t) {
      const [, g, v, x] = steps[++k];
      glide = { from: cur.genre === g ? cur.intensity : v, to: v, at: t, len: x?.ease ?? 0 };
      cur = ask(g, v, x);
      const name = x?.sound ?? (x?.event && soundOf(x.event));
      if (name) {
        if (cur.genre) heard = { genre: cur.genre, cue: p.find(cur)?.id ?? null };
        if (!SOUNDS.has(name)) continue;
        if (x?.event === 'big_success') st.triumph();
        st.warm(x?.event ?? 'success'); await settle();
        m.play(SOUNDS.get(name)!, { force: true }); await settle();
      }
    }
    if (glide.len > 0) cur.intensity = glide.from + (glide.to - glide.from) * Math.min(1, (t - glide.at) / glide.len);
    p.set(cur, 0.1); cur.surge = false;
    await settle();
    for (const q of p.marks) marks.add(q);
    const i = p.info, line = `${i.cue}:${i.layers.join('+')}${i.genre ? `@${i.genre}` : ''}`;
    if (i.genre) heard = { genre: i.genre, cue: i.cue };
    peak = Math.max(peak, store.bytes);
    if (seen[seen.length - 1]?.split(' ')[1] !== line) seen.push(`${t.toFixed(1)} ${line}`);
  }
  const pcm = await done(ac);
  return { pcm, seen, marks: [...marks], late: p.late, failed: [...store.bad], compressed: peak, stinger: st.last };
}

function wav(seconds: number, rate: number, f: (i: number) => number) {
  const n = Math.round(seconds * rate), b = new ArrayBuffer(44 + n * 4), v = new DataView(b);
  [0x52494646, 0, 0x57415645, 0x666d7420].forEach((x, i) => v.setUint32(i * 4, x));
  v.setUint32(4, 36 + n * 4, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); v.setUint32(36, 0x64617461); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { const s = Math.round(f(i) * 32000); v.setInt16(44 + i * 4, s, true); v.setInt16(46 + i * 4, s, true); }
  return b;
}

export async function measure(rate = 48000) {
  const off = Math.round(rate / 10), entries = new Map<string, EntryLike>(), bytes = new Map<string, ArrayBuffer>();
  const file = rate, add = (id: string, score: object, b: ArrayBuffer) => { entries.set(id, { id, category: 'audio', path: id, tags: ['score'], extra: { score: { beats_per_bar: 4, bars: 2, role: 'loop', mix_lufs: -9, shape: 0, ...score } } }); bytes.set(id, b); };
  const sine = (i: number) => 0.3 * Math.sin((2 * Math.PI * 250 * i) / file);
  let seed = 1; const noise = Float32Array.from({ length: file * 4 }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.8);
  add('s0', { cue: 's', mood: 'chase', bpm: 120 }, wav(4, file, sine));
  add('l0', { cue: 'l', mood: 'drive', bpm: 120 }, wav(4, file, (i) => noise[i]));
  add('l1', { cue: 'l', mood: 'drive', bpm: 120, from: 0.1, stem: 1 }, wav(4, file, (i) => -noise[i]));
  add('k0', { cue: 'k', mood: 'search', bpm: 100 }, wav(4.8, file, (i) => (i % Math.round(file * 2.4) - off < 48 && i % Math.round(file * 2.4) >= off ? 0.5 : 0)));
  add('j0', { cue: 'j', mood: 'mission', bpm: 150 }, wav(3.2, file, (i) => (i % Math.round(file * 1.6) - off < 48 && i % Math.round(file * 1.6) >= off ? 0.5 : 0)));
  const files: Files = { entries, fetch: async (p) => new Response(bytes.get(p)!.slice(0)) };

  const a = (await render(files, 7, [[0, 'chase', 0.5]], rate, true)).pcm.ch[0];
  const start = Math.round(0.1 * rate);
  let amp = 0; for (let i = rate; i < 2 * rate; i++) amp = Math.max(amp, Math.abs(a[i]));
  let seam = 0; for (let i = rate; i < 6.5 * rate; i++) seam = Math.max(seam, Math.abs(a[i] - amp * Math.sin((2 * Math.PI * 250 * (i - start)) / rate)));
  const b = (await render(files, 3, [[0, 'drive', 0.5]], rate, true)).pcm.ch[0];
  let leak = 0; for (const x of b) leak = Math.max(leak, Math.abs(x));
  const c = await render(files, 9, [[0, 'search', 0.5], [3, 'mission', 0.5]], rate, true), x = c.pcm.ch[0];
  const hits: number[] = []; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > 1e-6 && i - (hits[hits.length - 1] ?? -1e9) > rate / 2) hits.push(i);
  return { amp, seam, leak, hits: hits.map((h) => Math.round(((h - start) / rate) * 1000) / 1000), late: c.late };
}

export async function levels(files: Files, rate = 32000) {
  files = await preload(files);
  const pack = readPack(files.entries!.values()), out: Record<string, number[]> = {};
  for (const c of pack.cues) {
    const one: Files = { entries: new Map([...files.entries!].filter(([, e]) => (e.extra?.score as { cue?: string; role?: string } | undefined)?.cue === c.id && ((e.extra?.score as { role?: string }).role ?? 'loop') === 'loop')), fetch: files.fetch };
    const row: number[] = [];
    for (const v of [0, 0.5, 1]) { const r = await render(one, 14, [[0, c.genre, v]], rate, true); row.push(Math.round(loudnessOf(r.pcm.ch.map((q) => q.subarray(4 * rate)), rate).integrated * 10) / 10); }
    out[c.id] = row;
  }
  return out;
}

export async function procedural(seconds: number, steps: [number, string, number][], rate = 48000) {
  const ac = new OfflineAudioContext(2, seconds * rate, rate), m = new Mixer(ac, { reverb: false }), clock = clockFor(ac);
  const p = new ScorePlayer(m);
  let k = 0;
  for (let t = 0; t < seconds; t += 0.1) { clock.t = t; while (k + 1 < steps.length && steps[k + 1][0] <= t) k++; p.set({ mood: steps[k][1], intensity: steps[k][2], level: 1, night: false, variant: 2 } as Cue); }
  return done(ac);
}

export function toWav(p: Pcm) {
  const n = p.ch[0].length, b = new Uint8Array(44 + n * 4), v = new DataView(b.buffer);
  b.set(new Uint8Array(wav(0, p.rate, () => 0)));
  v.setUint32(4, 36 + n * 4, true); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) v.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, p.ch[c][i])) * 32767, true);
  let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768));
  return btoa(s);
}

const only = (files: Files, keep: (e: EntryLike, s: { cue?: string; role?: string }) => boolean): Files =>
  ({ entries: new Map([...files.entries!].filter(([, e]) => !!e.extra?.score && keep(e, e.extra.score as { cue?: string }))), fetch: files.fetch });

function passage(c: Piece, len: number): Step[] {
  const g = c.genre, k = len / 24, at = (t: number) => Math.round(t * k * 10) / 10;
  switch (g) {
    case 'chase': return [[0, g, 0.35, { event: 'spotted' }], [at(5), g, 0.95, { ease: 5 * k }], [at(14), 'search', 0.8], [at(14.2), 'search', 0.4, { ease: 4 * k }], [at(19), g, 0.9], [at(24), 'search', 0.6], [at(27), null, 0, { event: 'escaped' }]];
    case 'drive': return [[0, g, 0.15, { event: 'start' }], [3.5, g, 0.75, { surge: true }], [Math.max(6, at(10)), g, 0.55, { ease: 3 * k }], [at(15), g, 1, { ease: 4 * k, event: 'checkpoint' }], [at(26), null, 0, { event: 'success' }]];
    case 'mission': return [[0, g, 0.2, { event: 'start' }], [at(6), g, 0.45, { ease: 4 * k }], [at(14), g, 0.85, { ease: 5 * k, event: 'checkpoint' }], [at(26), null, 0, { event: 'success' }]];
    case 'search': return [[0, g, 0.9], [at(4), g, 0.35, { ease: 14 * k }], [at(26), null, 0, { event: 'escaped' }]];
    default: return [[0, g, 0.25], [at(7), g, 0.45, { ease: 4 * k }], [at(15), g, 0.8, { ease: 4 * k }], [at(26), null, 0]];
  }
}

export async function inspect(files: Files, rate = 48000) {
  files = await preload(files);
  const pack = readPack(files.entries!.values()), { store } = stage(0.1, rate, files), problems: string[] = pack.rejected.map((id) => `${id}: not understood (check cue, mood, bpm, bars, role, event)`);
  const e = new Engine(rate, Vorbis.open);
  for (const c of pack.cues) {
    const want = lengthOf(c);
    for (const p of [...c.stems, ...c.intro, ...c.outro, ...c.transition]) {
      const r = await files.fetch(p.path);
      if (!r.ok) { problems.push(`${p.id}: cannot read ${p.path}`); continue; }
      const o = e.handle({ op: 'open', file: p.id, bytes: await r.arrayBuffer() }) as { frames: number } | null;
      if (!o) { problems.push(`${p.id}: not Ogg Vorbis or 16-bit WAV`); continue; }
      e.handle({ op: 'close', file: p.id });
      if (p.role === 'loop' && Math.abs(o.frames / rate - want) > SLACK) problems.push(`${p.id}: lasts ${(o.frames / rate).toFixed(3)} s but ${c.bars} bars at ${c.bpm} bpm take ${want.toFixed(3)} s`);
    }
    const l = await store.load(c);
    if (l) store.unload(c); else if (!problems.some((q) => q.startsWith(c.stems[0].id))) problems.push(`${c.id}: silent or unreadable`);
  }
  for (const p of pack.stings) {
    const ok = await store.take(p), w = ok ? await request(store.host, { op: 'whole', file: p.id }) : null;
    if (!w) problems.push(`${p.id}: missing, silent or not Ogg Vorbis`);
  }
  return { problems, cues: pack.cues.map((c) => ({ id: c.id, genre: c.genre, bpm: c.bpm, bars: c.bars, seconds: lengthOf(c), stems: c.stems.length, shape: c.shape })), stingers: pack.stings.length };
}

export async function preview(files: Files, what: { cue?: string; seconds?: number; steps?: Step[]; loop?: boolean }) {
  files = await preload(files);
  const pack = readPack(files.entries!.values());
  let use = files, steps = what.steps, len = what.seconds ?? 0;
  if (what.cue) {
    const c = pack.cues.find((q) => q.id === what.cue)!;
    use = only(files, (e, s) => s.cue === c.id || (pack.stings.some((q) => q.id === e.id && (!q.cue || q.cue === c.id))));
    if (what.loop) {
      use = only(files, (_, s) => s.cue === c.id && (s.role ?? 'loop') === 'loop');
      len = lengthOf(c) + 8; steps = [[0, c.genre, 1]];
    } else { len ||= 32; steps ??= passage(c, ((len - 8) * 24) / 26); }
  } else if (!steps) {
    const named = pack.stings;
    len = 1 + named.reduce((n, q) => n + Math.min(q.seconds || 3, 6) + 0.5, 0);
    use = only(files, (e) => named.some((q) => q.id === e.id));
    let t = 0.5; steps = [];
    for (const q of named) { steps.push([t, null, 0, { event: q.event }]); t += Math.min(q.seconds || 3, 6) + 0.5; }
  }
  let clips: ClipSource | null = null;
  if (steps.some((s) => s[3]?.event) && typeof fetch === 'function') {
    const lib = (await fetch('/world/resources/manifest.json').then((q) => (q.ok ? q.json() : null)).catch(() => null)) as { assets?: AssetEntry[] } | null;
    const names = ['cheer', 'ooh', 'notify', 'select', 'back'], { index, extra } = indexClips(lib?.assets ?? []);
    const rec = new Clips(new OfflineAudioContext(2, 1, 48000), { fetch: (q: string) => fetch(`/world/resources/${q}`) }, index, extra);
    await Promise.all(names.filter((n) => rec.has(n)).map((n) => rec.load(n)));
    clips = rec;
  }
  const r = await render(use, len || Math.max(...steps.map((s) => s[0])) + 6, steps, 48000, false, clips);
  if (what.loop) { const cut = Math.max(0, r.pcm.ch[0].length - 16 * r.pcm.rate); r.pcm.ch = r.pcm.ch.map((x) => x.subarray(cut)); }
  const l = loudnessOf(r.pcm.ch, r.pcm.rate);
  let peak = 0; for (const x of r.pcm.ch) for (const v of x) peak = Math.max(peak, Math.abs(v));
  return { wav: toWav(r.pcm), seen: r.seen, marks: r.marks.map((m) => `${m.at.toFixed(2)}s ${m.what} ${m.cue}`), lufs: l.integrated, momentary: l.momentary, peak: 20 * Math.log10(peak || 1e-9), failed: r.failed };
}
