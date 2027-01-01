import type { V3 } from '../../core/physics.ts';
import { guardSpeech } from './peaceful-audio/events.ts';
import { watchMissions } from './peaceful-audio/friendly.ts';
import { guardService, heardDef } from './peaceful-audio/guard.ts';
import { hushStats } from './peaceful-audio/sounds.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import type { AudioBus, AudioDebug, AudioService, SoundHandle } from './api.ts';
import { radioWaits, watchIgnition } from '../vehicles/nsound/ignition.ts';
import { Clips, indexClips } from './clips.ts';
import { keep, keeps, kept } from '../hud/move-popin/kept.ts';
import { clamp } from './dsp.ts';
import { isOpenAir } from './engines.ts';
import { useFoley } from './gamefx/index.ts';
import { EarlyAudio } from './hillclimb/fzarrive-early.ts';
import { packOn } from './hillclimb/mem-sfx-pack.ts';
import { chaseSound } from '../police/nsound/chase.ts';
import { prepareEarly } from './move-fire/early-work.ts';
import { lend } from '../../core/hillclimb/walkin-folk-reach.ts';
import { Hooks, LIMITS, shadowsVehicle } from './hooks.ts';
import { SOUNDS, normName, resolve, type SoundDef } from './library.ts';
import { BUSES, Mixer, type Loop } from './mixer.ts';
import { driveMixFor } from './nsound/drivemix.ts';
import { Stereo } from './nsound/stereo.ts';
import { STATIONS } from './music.ts';
import { chasePresence } from '../police/nsound/presence.ts';
import { Radio } from './radio.ts';
import { useRecordings } from './recorded/bank.ts';
import { Score } from './score/index.ts';
import { hasVoices, isSolo } from './voice/register.ts';
import { asked as askedVoice, unnamed } from './voice/speakers.ts';

const NOOP: SoundHandle = { stop() {}, setVolume() {}, setPitch() {}, setPosition() {} };
const WARM = ['step_concrete', 'step_asphalt', 'step_grass', 'step_tile', 'step_brick', 'step_carpet', 'step_wood', 'jump', 'land', 'click', 'open', 'close', 'swing', 'punch', 'punch_heavy', 'hurt', 'grunt', 'door', 'door_heavy', 'car_door', 'car_door_open', 'engine_start', 'cash', 'pay', 'radio_tune', 'horn', 'crash_light', 'crash', 'crash_heavy', 'bell', 'engine_sedan', 'skid', 'activity_start', 'activity_success', 'activity_fail', 'chatter', 'bird'].map((n) => SOUNDS.get(n)!);

type AC = typeof AudioContext;
const audioCtor = (): AC | undefined => (globalThis as { AudioContext?: AC; webkitAudioContext?: AC }).AudioContext ?? (globalThis as { webkitAudioContext?: AC }).webkitAudioContext;

const stations = STATIONS.map(({ id, name, genre }) => ({ id, name, genre }));
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

function createAudio(ctx: Ctx) {
  guardSpeech(ctx.events);
  watchMissions(ctx);
  const flags = (ctx.state.flags ??= {});
  let ac: AudioContext | null = null, mixer: Mixer | null = null, hooks: Hooks | null = null, radio: Radio | null = null;
  const early = new EarlyAudio();
  let available = false, errors = 0, authored = 0, started = false;
  let volume = 1;
  const busVol = new Map<AudioBus, number>(BUSES.map((b) => [b, clamp(kept(ctx.state, `audio.${b}`, () => num(flags[`audio.${b}`], 1)), 0, 1.5)]));
  let dial: string | null = typeof flags['audio.station'] === 'string' ? (flags['audio.station'] as string) || null : 'synth';
  if (dial && !stations.some((s) => s.id === dial)) dial = 'synth';
  let onAir: string | null = null;
  const counts: Record<string, number> = {}, recent: string[] = [];
  const waiting = new Set<() => void>();
  let index: ReturnType<typeof indexClips> = { index: new Map(), extra: new Map() };

  const safe = <T>(f: () => T, fallback: T): T => {
    try { return f(); } catch (e) { if (errors++ < 3) console.warn('[audio]', e); return fallback; }
  };
  available = safe(() => !!audioCtor(), false);
  index = safe(() => indexClips(ctx.assets?.entries?.values() ?? []), index);
  const find = (name: string, loop = false): SoundDef | undefined => (typeof name === 'string' ? resolve(name, loop) ?? index.extra.get(normName(name)) : undefined);
  const nameOf = (id: string | null) => stations.find((s) => s.id === id)?.name ?? null;
  const seated = () => { const pl = ctx.services.player, v = pl?.vehicle; return !!v && !isOpenAir(v) && (pl.mode === 'drive' || v.driver === 'player'); };
  let wasSeated = false;
  let recordings: ReturnType<typeof useRecordings> = null;

  const tune = (id: string | null, fx: boolean, quiet = false) => {
    if (id === onAir) return;
    onAir = id;
    radio?.tune(id, fx);
    if (!quiet) ctx.events.emit('audio:station', { station: nameOf(id) });
    score.tuned(id, fx);
  };
  const stereo = new Stereo();
  const choose = (id: string | null) => { if (stereo.takes(ctx, id)) return tune(id, true); dial = id; flags['audio.station'] = id ?? ''; tune(id, true); };

  const attach = () => {
    if (!mixer || hooks || !started) return;
    hooks = lend(ctx, 'audiohooks', new Hooks(ctx, mixer));
    hooks.listen();
    safe(() => chaseSound(ctx, mixer!), null);
    const mx = mixer; safe(() => useFoley(mx, ctx.assets, ctx, ctx.config.seed), null);
    safe(() => chasePresence(ctx, mx, hooks!.engines), null);
  };

  const build = () => {
    if (!ac || mixer) return;
    const l = LIMITS[ctx.config.quality] ?? LIMITS.high;
    const mx = new Mixer(ac, { threaded: true, seed: ctx.config.seed, maxVoices: l.voices, reverb: l.reverb, hrtf: l.hrtf });
    packOn(ac);
    const clips = index.index.size ? new Clips(ac, ctx.assets, index.index, index.extra) : null;
    mx.clips = clips;
    recordings = safe(() => useRecordings(mx, ctx.assets, clips, ctx.config.quality === 'low'), null);
    mx.space.keep();
    mx.speakerAt = (d, at) => unnamed(ctx.services, d, at);
    mx.setVolume(volume);
    safe(() => driveMixFor(mx, ctx), null);
    for (const [b, v] of busVol) mx.setBus(b, v);
    mx.onPlay = (n, a) => { if (a) authored++; counts[n] = (counts[n] ?? 0) + 1; recent.push(n); if (recent.length > 24) recent.shift(); };
    mixer = mx;
    radio = new Radio(mx, clips, ctx.config.seed);
    early.later(() => { if (onAir) radio!.tune(onAir, false); attach(); for (const f of waiting) f(); waiting.clear(); });
    if (clips) for (const d of WARM) if (clips.has(d.name)) void clips.load(d.name);
    mx.prewarm(WARM);
    early.later(() => score.attach(mx));
    if (ctx.config.quality === 'high' || ctx.config.quality === 'ultra') mx.prepareAhead(clips ? (n) => clips.load(n) : undefined);
  };

  const unlock = () => safe(() => {
    if (!available) return;
    try {
      early.handOver();
      ac ??= new (audioCtor()!)();
      if (ac.state !== 'running' && ac.state !== 'closed') Promise.resolve(ac.resume()).catch(() => {});
      build();
    } catch (e) {
      mixer = null; radio = null; hooks = null; available = false; waiting.clear();
      throw e;
    }
  }, undefined);

  if (available && typeof addEventListener === 'function') {
    const evs = ['pointerdown', 'pointerup', 'keydown', 'touchend', 'click'];
    const handler = () => { if (!live()) unlock(); };
    for (const e of evs) addEventListener(e, handler, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => safe(() => {
      if (!ac) return;
      Promise.resolve(document.hidden ? ac.suspend() : ac.resume()).catch(() => {});
    }, undefined));
    ctx.ui?.addEventListener('click', (e) => safe(() => {
      const t = (e.target as Element | null)?.closest?.('button, [role="button"], [role="menuitem"], select, input[type="checkbox"]');
      if (t && !(t as HTMLButtonElement).disabled) hooks?.auto('click');
    }, undefined), true);
  }
  ctx.events.on('game:pause', (e) => safe(() => mixer?.setPaused(!!e?.paused), undefined));

  const live = () => (mixer && ac?.state === 'running' ? mixer : null);

  const service: AudioService = {
    play(name, opts) {
      safe(() => {
        const m = live();
        if (!m) return;
        const n = normName(name ?? '');
        if (n === 'chimes' || n === 'altgeld_chimes') { hooks?.ringAt(opts?.at ?? null, num(opts?.volume, 1)); return; }
        const asked = find(name), d = asked && heardDef(asked, opts?.at);
        if (!d || d.loop) return;
        const voice = askedVoice(ctx.services, opts);
        if (!voice.gender && asked !== d && isSolo(asked) && hasVoices(d)) voice.gender = unnamed(ctx.services, asked, opts?.at);
        const o = { at: opts?.at && { x: opts.at.x, y: opts.at.y, z: opts.at.z }, volume: opts?.volume, pitch: voice.pitch === undefined ? opts?.pitch : (opts?.pitch ?? 1) * voice.pitch, voice: voice.voice, gender: voice.gender };
        if (hooks) hooks.request(d, o); else m.play(d, o);
      }, undefined);
    },
    loop(name, opts) {
      return safe((): SoundHandle => {
        if (!available) return NOOP;
        const asked = find(name, true), d = asked && heardDef(asked, opts?.at);
        if (!d || (!d.loop && d.group !== 'Assets') || shadowsVehicle(ctx, d.name, opts?.at)) return NOOP;
        let real: Loop | null = null, vol = opts?.volume, pitch: number | undefined, at: V3 | undefined = opts?.at && { x: opts.at.x, y: opts.at.y, z: opts.at.z };
        const voice = askedVoice(ctx.services, opts);
        const go = () => { real = mixer!.loop(d, { at, volume: vol, pitch, voice: voice.voice, gender: voice.gender }); };
        if (mixer) go(); else waiting.add(go);
        return {
          stop: () => safe(() => { waiting.delete(go); real?.stop(); }, undefined),
          setVolume: (v) => safe(() => { vol = v; real?.setVolume(v); }, undefined),
          setPitch: (p) => safe(() => { pitch = p; real?.setPitch(p); }, undefined),
          setPosition: (p) => safe(() => { if (p) { at = { x: p.x, y: p.y, z: p.z }; real?.setPosition(at); } }, undefined),
        };
      }, NOOP);
    },
    get volume() { return volume; },
    set volume(v) { safe(() => { volume = clamp(num(v, volume)); mixer?.setVolume(volume); }, undefined); },
    get station() { return nameOf(onAir); },
    get ready() { return !!live(); },
    stations,
    get nowPlaying() { return onAir && radio?.title ? radio.title : null; },
    setStation(id) { safe(() => { const st = id === null ? null : stations.find((s) => s.id === id || s.name === id); if (st !== undefined) choose(st?.id ?? null); }, undefined); },
    nextStation() {
      safe(() => {
        const i = stations.findIndex((s) => s.id === onAir);
        choose(i + 1 < stations.length ? stations[i + 1].id : null);
      }, undefined);
    },
    warm(names) { const go = () => safe(() => { for (const n of [...names].reverse()) { const d = find(n); if (d && !d.loop) mixer?.load(d, () => {}); } }, undefined); if (mixer) go(); else if (available) waiting.add(go); },
    has(name) { return safe(() => !!find(name), false); },
    setBusVolume(bus, v) { safe(() => { if (!busVol.has(bus)) return; const c = clamp(num(v, 1), 0, 1.5); busVol.set(bus, c); if (keeps(ctx.state)) keep(ctx.state, `audio.${bus}`, c); else flags[`audio.${bus}`] = c; mixer?.setBus(bus, c); }, undefined); },
    getBusVolume(bus) { return busVol.get(bus) ?? 1; },
    thunder(distance = 800) { safe(() => { if (!hooks || !live()) return; hooks.amb.externalThunder = true; hooks.amb.thunder(num(distance, 800)); }, undefined); },
    health: () => ({ state: !available ? 'unavailable' : ac?.state ?? '', voices: mixer?.voices.size ?? 0, errors: errors + (hooks?.errors ?? 0) }),
    debug(): AudioDebug {
      return safe(() => ({
        state: !available ? 'unavailable' : live() ? 'running' : 'locked', voices: mixer?.voices.size ?? 0, loops: mixer?.loops.size ?? 0, authored,
        sources: [...(mixer?.loops ?? [])].flatMap((l) => (l.voice && l.at ? [{ name: l.def.name, ...l.at }] : [])),
        recent: [...recent], counts: { ...counts }, ambience: hooks?.amb.levels() ?? {}, engines: hooks?.engines.tracks.size ?? 0,
        level: mixer?.meter() ?? 0, errors: errors + (hooks?.errors ?? 0), score: score.debug(), space: hooks?.amb.space?.debug?.(), recordings: recordings?.debug(), hushed: hushStats(),
      }), { state: 'unavailable', voices: 0, loops: 0, authored: 0, recent: [], counts: {}, ambience: {}, engines: 0, level: 0, errors } as AudioDebug);
    },
  };

  guardService(service, NOOP);
  const score = new Score(ctx, { service, radio: () => radio, stations, retune: () => { if (wasSeated) tune(score.admit(dial), false, true); } });

  watchIgnition(ctx);
  return {
    service,
    start() {
      safe(() => { started = true; attach(); }, undefined); score.start();
      early.schedule(ctx, () => available && !ac, () => new (audioCtor()!)(), (c) => { ac = c; build(); }, () => {
        const [c, m, r] = [ac, mixer, radio]; ac = mixer = radio = null;
        if (m) safe(() => prepareEarly(ctx, m, () => early.waiting), undefined);
        return () => { [ac, mixer, radio] = [c, m, r]; m!.setVolume(volume); for (const [b, v] of busVol) m!.setBus(b, v); };
      });
    },
    update(dt: number) {
      safe(() => {
        const here = seated() && !radioWaits(ctx, wasSeated || !!onAir);
        if (here !== wasSeated) { wasSeated = here; tune(here ? score.admit(dial) : null, false); }
        if (here && dt > 0 && ctx.input.pressed('radio')) service.nextStation();
        score.update(dt);
        if (!live()) return;
        safe(() => hooks?.update(dt), undefined);
        mixer?.update(dt || 1 / 60);
        radio?.update();
      }, undefined);
    },
  };
}

let audio: ReturnType<typeof createAudio> | null = null;

export default defineModule({
  name: 'audio',
  order: 56,
  init(ctx) { audio = createAudio(ctx); ctx.services.audio = audio.service; },
  start() { audio?.start(); },
  lateUpdate(dt) { audio?.update(dt); },
});
