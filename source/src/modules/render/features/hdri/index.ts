


import type * as THREE from 'three/webgpu';
import { CHAMPAIGN, sunDirection } from '../../astro.ts';
import { luminance } from '../../atmosphere.ts';
import { memcap } from '../../../../core/memcap/index.ts';
import { defineFeature, type Frame, type Host, type LightState } from '../../features.ts';
import { offer } from '../../memcap/resting.ts';
import { spareSkies } from '../../memcap/skies.ts';
import type { N } from '../../tsl.ts';
import { PRESETS, smooth } from '../../weather.ts';
import { chooseIndoor, entryOf, fadeFor, uOf, type Entry } from './catalog.ts';
import { openAround } from './cloudmask.ts';
import { Dome, blank } from './dome.ts';
import { eveningAt } from './evening.ts';
import { LIKELY, Pace, isCut } from './fades.ts';
import { Library, type Pano } from './library.ts';
import { GREY, SPELLS, share, skyFor, spellAt, thinning, type Spell } from './spells.ts';

export interface HdriService {
  indoor(kind: string): Promise<THREE.Texture | null>;
  indoorFor(kind: string): string | null;
  ready(): Promise<void>;
  state(): { view: number; sun: number; idle: boolean; shown: { id: string; weight: number }[]; cached: number; loading: number };
}

const BRIGHT = 3.4;
const SPREAD = 2.12;
const PATIENCE = { capture: 30000, live: 4000 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const ease = (x: number) => x * x * (3 - 2 * x);

interface Layer { pano: Pano; weight: number; slot: number }

function create(h: Host) {
  const ctx = h.ctx, entries: Entry[] = [];
  try {
    for (const a of ctx.assets?.find?.('hdri') ?? []) { try { const e = entryOf(a); if (e) entries.push(e); } catch {   } }
  } catch { return null; }
  const outside = entries.filter((e) => !e.indoor), inside = entries.filter((e) => e.indoor);
  if (!SPELLS.some((s) => skyFor(s, outside))) return null;
  const upload = (t: THREE.Texture) => { (ctx.renderer as N).initTexture?.(t); };
  const lib = new Library(ctx.assets, { sky: 2048, light: 512 }, 2, upload);
  const rooms = new Library(ctx.assets, { sky: 512, light: 512 }, Infinity, () => {});
  const o = ctx.data?.manifest?.frame?.origin ?? CHAMPAIGN;
  const u = h.sky.u;

  const chosen = new Map<Spell, Entry | null>();
  const pick = (spell: Spell) => {
    let e = chosen.get(spell);
    if (e === undefined || (e && lib.failed.has(e))) chosen.set(spell, (e = skyFor(spell, outside.filter((x) => !lib.failed.has(x)))));
    return e;
  };
  let spell: Spell | null = null, held: Entry | null = null, ahead: Entry | null = null;
  const best = (sunY: number, keep: Spell | null) => {
    const W = h.state.weather;
    if (share(sunY, W.cover, W.fog) <= 0) return null;
    return pick(spellAt(W.cover, keep));
  };

  const dome = new Dome(h), none = blank();
  let layers: Layer[] = [];
  let snapNext = true, lastHour = h.state.hour, lastCover = h.state.weather.cover, pending = 0;
  let viewNow = 0;
  let awaited: Entry | null = null;
  let pace = 0, calm = 10, moved = 0, swelled = 0, hurried = false;
  const tempo = new Pace();
  let fading: Pano | null = null;

  const place = (pano: Pano) => {
    const l = { pano, weight: 0, slot: layers.some((x) => x.slot === 0) ? 1 : 0 };
    layers.push(l);
    const s = dome.slots[l.slot], c = pano.stats.clear!, img = pano.sky!.image as { width: number; height: number };
    s.sky.value = pano.sky;
    s.clear.value.set(c.level, c.blue, 1 / img.width, 1 / img.height);
    s.shape.value.w = c.blue > 0 ? clamp(Math.log(BRIGHT) / Math.log(Math.max(c.bright, 1.3)), 0.8, 1.6)
      : clamp(Math.log(SPREAD) / Math.log(Math.max(c.bright, 1.1)), 0.8, 2.5);
    return l;
  };
  const drop = (l: Layer) => {
    layers = layers.filter((x) => x !== l);
    const s = dome.slots[l.slot];
    s.sky.value = none; s.shape.value.z = 0;
  };

  const steer = (s: LightState, dt: number, snap: boolean) => {
    spell = spellAt(s.weather.cover, snap ? null : spell);
    held = best(h.env.sunDirection.y, spell);
    const want = held ? lib.peek(held) : null;
    if (snap) {
      awaited = held && !want ? held : null;
      if (awaited) arrive(awaited);
      pace = 0; calm = 10; hurried = false; tempo.reset(); fading = want;
      for (const l of layers) drop(l);
      if (want) place(want).weight = 1;
      return;
    }
    if (dt > 0) {
      pace = Math.max(s.fast ? 3 : moved / dt, pace * Math.exp(-dt / 1.5));
      tempo.note(swelled, dt);
      moved = swelled = 0;
      calm = s.fast || pace > 0.5 ? 0 : calm + dt;
    }
    const rushing = calm < 0.3;
    hurried ||= rushing;
    if (held && !want && !rushing && lib.loading < 2) void lib.load(held);
    if (held && !want) return;
    awaited = null;
    if (want !== fading) { fading = want; tempo.begin(pace, layers.length > 0); }
    const step = dt / (hurried ? fadeFor(Infinity, 0) : tempo.now(pace));
    let cur = layers.find((l) => l.pano === want);
    if (want && !cur && layers.length < 2) cur = place(want);
    const out = want && !cur ? Math.max(step, dt / 0.5) : step, gone = share(h.env.sunDirection.y, s.weather.cover, s.weather.fog) <= 0;
    for (const l of layers) {
      if (l === cur) l.weight = Math.min(1, l.weight + step);
      else if (gone || (l.weight -= out) <= 0) drop(l);
    }
    if (hurried && !rushing && (want ? layers.length === 1 && cur?.weight === 1 : !layers.length)) hurried = false;
  };

  const apply = (s: LightState) => {
    const W = s.weather, sun = h.env.sunDirection;
    const k = share(sun.y, W.cover, W.fog) * (pick(GREY) ? 1 : 1 - smooth(0.72, 0.84, W.cover));
    const total = layers.reduce((a, l) => a + ease(l.weight), 0), norm = total > 1 ? 1 / total : 1;
    let view = 0, open = 0;
    const lead = layers.length === 2 && total * k > 0.01 && layers.every((l) => l.weight > 0) ? layers[1] : null;
    dome.lead.value.set(lead ? lead.slot : -1, lead ? lead.weight : 0, 0, 0);
    for (const l of layers) {
      const { entry: e, stats, v0 } = l.pano, slot = dome.slots[l.slot];
      const w = ease(l.weight) * norm * k, src = stats.dir ?? e.dir;
      const aimed = e.light !== 'none' && !!src && Math.hypot(src[0], src[2]) > 0.05;
      const turn = aimed ? uOf(src![0], src![2]) - uOf(sun.x, sun.z) : 0, elev = (c: number) => clamp(Math.asin(clamp(c, -1, 1)), 0.2, 1.3);
      const shown = elev(sun.y), taken = aimed ? elev(src![1]) : shown, bent = shown + clamp(taken - shown, -0.12, 0.12);
      const warp = aimed ? 0.6 : 0;
      slot.map.value.set(turn - Math.floor(turn), v0, warp, Math.atan2(sun.z, sun.x));
      slot.shape.value.set(shown, bent, w, slot.shape.value.w);
      const at = openAround(stats.open, aimed ? uOf(src![0], src![2]) : uOf(sun.x, sun.z), lerp(shown, bent, warp));
      open += w * smooth(0.2, 0.85, at);
      view += w;
    }
    viewNow = view;
    dome.show.value = view;
    dome.open.value = view > 1e-4 ? open / view : 1;
    dome.hide(view > 0.999);
    const c = u.cloudSun.value as THREE.Vector3, cl = luminance([c.x, c.y, c.z]), low = smooth(0.5, 0.2, sun.y);
    const tint = (v: number) => (cl > 0.01 ? lerp(1, clamp(v / cl, 0.7, 1.5), 0.25 + 0.5 * low) : 1);
    dome.warm.value.set(tint(c.x), tint(c.y), tint(c.z));
    const ev = eveningAt(sun.y, h.shared.exposure ? 0.75 : 1, [c.x, c.y, c.z]);
    dome.glowLit.value.set(...ev.lit); dome.glowShade.value.set(...ev.shade);
    dome.dusk.value.x = ev.amount; dome.dusk.value.y = ev.late;
    dome.thin.value = thinning(sun.y);
    const a = u.cloudAmbient.value as THREE.Vector3;
    dome.floor.value = Math.max(Math.min(cl, 0.9) * 0.3, luminance([a.x, a.y, a.z]) * 1.1 * smooth(-0.1, -0.02, sun.y));
    dome.deck.value = s.deck;
    const wet = smooth(0.42, 0.62, W.gloom) * smooth(0, 0.4, W.rain), heavy = smooth(0.62, 1, W.gloom);
    dome.wet.value.set(wet, heavy, 1.15, lerp(1.13, 1.4, heavy));
  };

  const step = (dt: number) => {
    const s = h.state;
    steer(s, dt, h.capture || snapNext);
    apply(s);
  };

  const arrive = (e: Entry): void => void lib.load(e).then(() => {
    if (awaited !== e || layers.length) return;
    steer(h.state, 0, true);
    apply(h.state);
  });

  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      const e = best(h.env.sunDirection.y, h.capture || snapNext ? null : spell);
      if (!e || lib.peek(e)) break;
      await lib.load(e);
    }
    if (h.capture || snapNext) step(0);
  };

  h.shared.hdri = {
    indoor: async (kind) => {
      const e = chooseIndoor(inside, String(kind ?? ''));
      return (e && (await rooms.load(e)))?.light ?? null;
    },
    indoorFor: (kind) => chooseIndoor(inside, String(kind ?? ''))?.id ?? null,
    ready: settle,
    state: () => ({ view: viewNow, sun: lerp(1, dome.open.value, Math.min(1, viewNow)), idle: dome.hides, shown: layers.map((l) => ({ id: l.pano.entry.id, weight: l.weight })), cached: lib.count, loading: lib.loading }),
  } satisfies HdriService;
  Object.defineProperty(h.shared, 'hdriReady', { get: settle, enumerable: true, configurable: true });
  void settle();
  ctx.chunks?.alongside?.push(() => {
    if (!h.capture && !snapNext && !awaited) return Promise.resolve();
    return new Promise<void>((done) => {
      const t = setTimeout(done, h.capture ? PATIENCE.capture : PATIENCE.live);
      void settle().finally(() => { clearTimeout(t); done(); });
    });
  });

  let looked = '', lived = 0, settled = false, hidden = false;
  offer(h.shared, h.sky.clouds.rest);
  const soon = () => {
    const W = h.state.weather, goal = PRESETS[h.env.weather] ?? W, y = sunDirection((h.state.hour + 24 + 0.75 * Math.sign(h.env.timeScale || 1)) % 24, o.lat, o.lon)[1];
    return share(y, goal.cover, goal.fog) > 0 ? pick(spellAt(goal.cover, spell)) : null;
  };
  offer(h.shared, spareSkies(lib.slots, (e) => (e === held || e === awaited || layers.some((l) => l.pano.entry === e) || e === best(h.env.sunDirection.y, spell) || e === soon() ? true : e === ahead ? false : undefined)));
  return {
    start() {
      dome.attach();
      if (h.shared.exposure) { dome.look.value.set(1, 1, 0.2, 0.97); dome.tone.value.set(0.7, 0.9, 0.35, 0.85); }
      const clouds = h.sky.clouds, draw = clouds.render.bind(clouds);
      let warm = false, idle = false;

      clouds.render = (r, cam, snap, samples, blend) => {
        hidden = dome.hides && warm;
        if (hidden) { idle = true; return; }
        warm = true;
        draw(r, cam, snap || idle, samples, blend);
        idle = false;
      };
    },
    solve(s: LightState) {
      const turned = Math.abs(((s.hour - lastHour + 36) % 24) - 12), jumped = Math.abs(s.weather.cover - lastCover);
      if (isCut(turned, jumped, Math.max(pending, 0.1), s.fast)) snapNext = true;
      else { moved += turned; swelled += jumped; }
      lastHour = s.hour; lastCover = s.weather.cover;
      step(pending);
      pending = 0;
    },
    update(dt: number) {
      pending += dt;
      if (h.capture || h.state.fast || calm < 1) return;
      settled ||= (lived += dt) > 10;
      const W = h.state.weather, k = `${Math.floor(h.state.hour * 4)}/${W.cover.toFixed(1)}/${h.env.weather}/${settled}`;
      if (k === looked) return;
      looked = k;
      const next = (h.state.hour + 24 + 0.75 * Math.sign(h.env.timeScale || 1)) % 24;
      const goal = PRESETS[h.env.weather] ?? W, y = sunDirection(next, o.lat, o.lon)[1];
      const e = share(y, goal.cover, goal.fog) > 0 ? pick(spellAt(goal.cover, spell)) : null;
      const then = settled ? PRESETS[LIKELY[h.env.weather] as keyof typeof PRESETS] : undefined;
      ahead = e !== held ? e : then && !memcap.tight() ? pick(spellAt(then.cover, spell)) : null;
      if (ahead === held) ahead = null;
      if (ahead && !lib.loading) void lib.load(ahead);
      else if (ahead) looked = '';
    },
    preRender(f: Frame) {
      h.sky.clouds.rest.step(!hidden, f.dt);
      lib.trim((e) => e === held || e === ahead || layers.some((l) => l.pano.entry === e));
      snapNext = false;
    },
  };
}

export default defineFeature({ name: 'hdri', order: 16, on: ['high', 'ultra'], create });
