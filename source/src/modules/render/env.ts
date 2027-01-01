import * as THREE from 'three/webgpu';
import type { Building } from '../../core/data.ts';
import type { V3 } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { EnvService, EnvUniforms, FixedLamps, Weather, WindowView } from './api.ts';
import { CHAMPAIGN, equatorial, hourAngle, hourAtElevation, moonDirection, parseTime, sunDirection, wrapHour, type Dir } from './astro.ts';
import { Atmosphere, luminance, type RGB } from './atmosphere.ts';
import { duskFill, duskGlare, settleDusk } from './duskglare.ts';
import type { Frame, Host } from './features.ts';
import { LightCache } from './hillclimb/gpu-lcache-main.ts';
import { loadFeatures } from './load-features.ts';
import { Daylight, InteriorVolume, isShell, type Lit } from './interior.ts';
import { headroom } from './headroom.ts';
import { Headlamps } from './headlamps.ts';
import { braked, clockPace, startHour } from '../activities/nmission/clock.ts';
import { LampPool, type Lamp } from './lamps.ts';
import { fixedLamps } from './lightpop/fixed.ts';
import { cullsLights } from './light-bins.ts';
import { makeCloudNoise, makeNoise } from './noise.ts';
import { glint } from './glint.ts';
import { Post } from './post.ts';
import { Copies } from './memcap/copies.ts';
import { holdResting, offer } from './memcap/resting.ts';
import { Lightning, Precipitation } from './precip.ts';
import { BOLT_TINT } from './lightning.ts';
import { QUALITY, type Preset } from './quality.ts';
import { steadyPasses } from './rtt.ts';
import { Shelter } from './shelter.ts';
import { installLighting, makeSurfaceUniforms, sideAlpha } from './shading.ts';
import { Sky } from './sky.ts';
import { savedSky } from '../hud/nsave/sky.ts';
import { makeSun } from './sun.ts';
import { Adaptation, enclosure, held, isOpen, isWalked } from './threshold.ts';
import { T, uf, u3, type N } from './tsl.ts';
import { WEATHERS, WeatherModel, clamp01, playable, smooth } from './weather.ts';

const ANY = () => true;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const set = (u: N, c: RGB, k = 1) => u.value.set(c[0] * k, c[1] * k, c[2] * k);
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const add = (a: RGB, b: RGB): RGB => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const desat = (a: RGB, t: number): RGB => { const l = luminance(a); return mixc(a, [l, l, l], t); };


const SUN_E = 5.6;
const SKY_E = 4.5;
const NIGHT_ZENITH: RGB = [0.007, 0.012, 0.026];
const NIGHT_HORIZON: RGB = [0.04, 0.042, 0.056];
const MOONLIGHT: RGB = [0.62, 0.74, 1.0];

export class Env implements EnvService {
  timeScale = 60;
  readonly sunDirection = new THREE.Vector3(0, 1, 0);
  get lightDirection(): THREE.Vector3 { return this.sun.light.position; }
  readonly wind = new THREE.Vector3();
  readonly uniforms: EnvUniforms;
  private ctx: Ctx;
  private q: Preset;
  private lat: number;
  private lon: number;
  private hour: number;
  private lastHour: number;
  private stops: number[];
  private skip = 0;
  private held = 0;
  private model: WeatherModel;
  private atmo = new Atmosphere();
  private sky: Sky;
  private sun: ReturnType<typeof makeSun>;
  private lamps: LampPool;
  private surf = makeSurfaceUniforms();
  private room = new InteriorVolume();
  private precip: Precipitation;
  private shelter: Shelter;
  private bolt: Lightning;
  private post: Post;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.CubeRenderTarget | null = null;
  private envAge = 0;
  private envKey: number[] = [];
  private key: number[] = [];
  private ambL = 1;
  private bakedL = 1;
  private wantAmb = 0.3;
  private flash = 0;
  private snap = true;
  private snapLamps = true;
  private nightV = 0;
  private inside = false;
  private building: Building | null = null;
  private shell = false;
  private open = false;
  private eased = false;
  private adapt = new Adaptation();
  readonly daylight = new Daylight();
  private lampLevel = 0;
  private glare = 0;
  private windAngle: number;
  private tmp: Dir = [0, 0, 0];
  private moon = new THREE.Vector3();
  private lastDraw = 0;
  private lastFrame = -1;
  private frameDt = 0;
  readonly host: Host;
  private fx: ReturnType<typeof loadFeatures>;
  private frame: Frame = { dt: 0, index: 0, width: 1, height: 1, snap: true, groundY: 0, prevViewProj: new THREE.Matrix4() };
  private size = new THREE.Vector2();

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const { scene, camera, renderer, config } = ctx;
    const q = (this.q = QUALITY[config.quality] ?? QUALITY.high);
    const o = ctx.data.manifest.frame?.origin ?? CHAMPAIGN;
    this.lat = o.lat; this.lon = o.lon;
    const at = (e: number, rising = false) => hourAtElevation(e, rising, this.lat, this.lon);
    this.hour = parseTime(config.params.get('time'), this.lat, this.lon) ?? savedSky(ctx).hour ?? startHour(config); this.timeScale = clockPace(config);
    this.lastHour = Math.floor(this.hour);
    this.stops = [at(6, true), 10, 13, 15.75, at(17), at(5), at(-5), 22.5].sort((a, b) => a - b);

    const w = playable(config.params.get('weather'), config.capture);
    this.model = new WeatherModel(w ?? playable(savedSky(ctx).weather) ?? 'clear', ctx.rng('env.weather'));
    this.model.auto = !w;
    this.windAngle = -Math.PI / 4 + (ctx.rng('env.wind')() - 0.5);

    const U = (this.uniforms = { night: uf(), wetness: uf(), snow: uf(), rain: uf(), indoors: uf(), sunDirection: u3(), lightColor: u3(), ambientColor: u3(), fogColor: u3(), wind: u3() });

    const noise = makeNoise(ctx.rng('env.noise'));
    this.sky = new Sky(noise, makeCloudNoise(ctx.rng('env.clouds')), q.cloudDetail);
    scene.background = null;
    scene.fog = null;
    scene.add(this.sky.mesh);

    this.sun = makeSun(renderer.shadowMap.enabled ? q.cascades : [], q.shadowSize);
    scene.add(this.sun.light);
    if (this.sun.cascades) this.sun.cascades.eager = config.capture;
    this.lamps = new LampPool(scene, q.lamps, cullsLights(renderer), (x, z, y) => ctx.services.world?.groundY(x, z, y) ?? ctx.geo.height(x, z));
    if (!config.capture) this.lamps.fadeRemoved();
    this.host = {
      ctx, env: this, quality: config.quality, capture: config.capture, webgpu: !!(renderer as N).backend?.isWebGPUBackend, preset: q,
      atmo: this.atmo, sky: this.sky, sun: this.sun, lamps: this.lamps, room: this.room, noise, post: null as N, shared: {},
      state: { hour: this.hour, weather: this.model.now, night: 0, deck: 0, direct: [1, 1, 1], keyDir: new THREE.Vector3(0, 1, 0), skyLight: [1, 1, 1], ambient: 0.3, fog: [1, 1, 1], ground: [0, 0, 0], lampLevel: 0, indoors: false, shell: false, building: null, fast: false },
    };
    this.host.shared.shelter = this.shelter = new Shelter(ctx);
    this.fx = loadFeatures(this.host);
    const cache = LightCache.make(this.host, this.fx);
    const fogs = this.fx.features.filter((f) => f.fog);
    scene.fogNode = this.sky.fogNode(this.room.mask(T.positionWorld), q.ao ? sideAlpha : undefined,
      fogs.length ? (b, c, src, inside) => fogs.reduce((acc: N, f) => f.fog!(b, acc, src, inside), c) : undefined);
    installLighting(renderer, scene, { lamps: this.lamps.node, sun: this.sun.light, side: !!q.ao, surface: this.surf, room: this.room, noise, own: [U.wetness, U.snow], ripples: q.cloudDetail > 1, features: this.fx.features, cache, beam: config.quality === 'low' || config.params.get('fx')?.split(',').includes('none') ? undefined : new Headlamps(() => ctx.services.vehicles?.current, () => this.nightV) });
    this.precip = new Precipitation(scene, ctx.rng('env.precip'), q.particles, this.shelter.within(this.room));
    this.bolt = new Lightning(scene, ctx.rng('env.lightning'), (p, distance) => ctx.events.emit('env:lightning', { ...p, distance }), noise, this.sky.u.pixelAngle);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    steadyPasses();
    this.post = this.host.post = new Post(renderer, scene, camera, q, noise, this.fx.features, this.fx.needs);
    if (config.capture) renderer.frameAutoUpdate = false;

    ctx.events.on('interior:enter', (s) => { this.building = s.building; this.setIndoors(true); });
    ctx.events.on('interior:floor', () => { if (this.inside) this.setIndoors(true); });
    ctx.events.on('interior:exit', () => this.setIndoors(false));
    ctx.events.on('player:teleport', () => { this.snapLamps = true; });

    this.setTime = this.setTime.bind(this);
    this.setWeather = this.setWeather.bind(this);
    this.setIndoors = this.setIndoors.bind(this);
    this.addLamp = this.addLamp.bind(this);
    this.blow(0);
    this.solve();
    this.refreshEnv();
    ctx.render = () => this.render();
  }

  private tickSpares?: (dt: number) => void;

  start() {
    for (const f of this.fx.features) f.start?.();
    if (!this.host.capture) {
      const copies = Copies.watch(this.ctx.renderer, this.post.graph.pass.renderTarget);
      if (copies) offer(this.host.shared, copies);
      this.tickSpares = holdResting(this.host.shared);
    }
    this.solve();
  }

  get time() { return this.hour; }
  set time(h: number) { if (Number.isFinite(h)) { this.hour = wrapHour(h); this.solve(); } }
  get weather() { return this.model.weather; }
  get night() { return this.nightV; }
  get wetness() { return this.model.wetness; }
  get snow() { return this.model.snowCover; }
  get rain() { return this.model.now.rain; }
  get sunThrough() { return this.model.now.sun; }
  get indoors() { return this.inside; }
  sheltered(x: number, y: number, z: number) { return this.shelter.grid.covers(x, y, z); }
  get autoWeather() { return this.model.auto; }
  set autoWeather(v: boolean) { this.model.auto = !!v; }

  setTime(h: number) {
    if (!Number.isFinite(h)) return;
    this.hour = wrapHour(h);
    this.skip = 0;
    this.snap = true;
    this.solve();
    this.tickHour();
  }

  setWeather(w: Weather, instant = false) {
    const next = playable(w, this.ctx.config.capture);
    if (!next) { console.warn(`env: unknown weather "${w}"`); return; }
    if (next === this.model.weather && !instant) return;
    this.change(next, instant ? 0 : 20);
  }

  private change(w: Weather, seconds: number) {
    const changed = w !== this.model.weather;
    this.model.set(w, seconds);
    if (seconds <= 0) { this.snap = true; this.blow(0); this.solve(); }
    if (changed) this.ctx.events.emit('env:weather', { weather: w });
  }

  setIndoors(on: boolean) {
    on = !!on;
    const state = on ? this.ctx.services.interiors?.inside : null, p = this.ctx.services.player?.position;
    const b = on ? state?.building ?? this.building ?? (p ? this.ctx.geo.buildingAt(p.x, p.z) : undefined) ?? null : null;
    const was = this.open, closed = this.inside && !this.open && !this.eased, before = this.inside, leak = this.room.sunLeak.value;
    this.inside = on;
    this.building = b;
    const authored = !!state && isShell(this.ctx.scene, this.ctx.services.interiors.floor);
    this.shell = authored && this.sun.light.castShadow;
    this.room.sunLeak.value = this.shell ? 1 : 0;
    const here = state ? this.ctx.services.interiors.floor : null;
    const rooms = b && here && isOpen(here) ? enclosure(state!.interior?.floors?.find((q) => q.level === here.level)?.rooms) : [];
    this.open = rooms.length > 0;
    const ease = on ? !!b && isWalked(here) && !this.open : this.eased;
    const left = !on && (was || (!before && this.adapt.value > 0));
    if (!(this.open || ease || left) || closed) this.snapLamps = true;
    this.adapt.step(on, 0, this.snapLamps || this.ctx.config.capture);
    const cut = this.snapLamps || this.ctx.config.capture;
    this.eased = ease && (on || !cut);
    this.lamps.linger = this.eased && on;
    if (this.eased && !cut && (before !== on || on)) this.lamps.cross(1.5);
    if (!on) { if (this.eased) this.room.sunLeak.value = leak; else this.room.clear(); }
    else if (this.open) {
      this.room.set(rooms, here!.floorY - 0.6, here!.floorY + (here!.height || 3.2) + 0.6);
      this.room.storey.value.set(here!.floorY, here!.height || 3.2);
    }
    else if (!b) { this.room.set(null); this.room.storey.value.set(p?.y ?? 0, 3.2); }
    else {
      const live = state ? this.ctx.services.interiors.floor : null;
      const floors = (state?.interior?.floors ?? []).filter((f) => !live || f.level === live.level);
      const polys = [b.polygon, ...floors.flatMap((f) => [...(f.outline ? [f.outline] : []), ...(f.rooms ?? []).map((r) => r?.polygon)])].filter((q) => q?.[0]?.length > 2);
      const base = Number.isFinite(b.baseY) ? b.baseY : 0;
      const lo = Math.min(0, ...floors.map((f) => f.y)), hi = Math.max(b.height, ...floors.map((f) => f.y + f.height), live ? live.floorY - base + live.height : 0, authored ? 0 : headroom(live) - base);
      const rooms: Lit[] = (live?.rooms ?? []).filter((r) => r.room?.polygon?.[0]?.length > 2).map((r) => ({ polygon: r.room.polygon, area: r.area, windows: r.windows ?? [] }));
      this.room.set(polys, Math.min(base + lo, live?.sunk ? live.floorY - live.sunk : Infinity) - 1, base + hi + 0.5, this.shell ? [] : rooms);
      this.room.storey.value.set(live ? live.floorY : p?.y ?? base, live?.height || 3.2);
    }
    this.solve();
  }

  showWindowView(view: WindowView | null, strength = 1): number { return this.host.shared.windowView?.show(view, strength) ?? 0; }

  addLamp(at: V3, color?: THREE.ColorRepresentation, intensity?: number, range?: number, down?: boolean) {
    if (this.open && [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([x, z]) => this.room.contains(at.x + x, at.y, at.z + z))) return this.lamps.addInner(at, color, intensity, range);
    return this.lamps.add(at, color, intensity, range, this.inside && !this.building, down);
  }

  dimLamp(lamp: () => void, share: number) { this.lamps.dim(lamp, share); }

  private fixed?: FixedLamps;
  fixedLamps() { return (this.fixed ??= fixedLamps(this.lamps, () => (this.inside && !this.open ? -1 : clamp01(this.lampLevel)), () => this.host.shared.homeLamps)); }

  private isIndoorLamp = (l: Lamp) => {
    if (l.indoors) return true;
    const f = this.ctx.services.interiors?.inside ? this.ctx.services.interiors.floor : null;
    return f ? this.room.contains(l.x, l.y, l.z, f.floorY - 0.5, f.floorY + f.height + 0.5) : this.room.contains(l.x, l.y, l.z);
  };

  private tickHour() {
    const h = Math.floor(this.hour);
    if (h !== this.lastHour) { this.lastHour = h; this.ctx.events.emit('env:hour', { hour: h }); }
  }

  private blow(dt: number) {
    const t = this.ctx.time, p = this.model.now;
    this.windAngle += Math.sin(t * 0.01) * dt * 0.002;
    const gust = p.wind * (1 + 0.2 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.9)), cx = Math.cos(this.windAngle), cz = Math.sin(this.windAngle);
    this.wind.set(cx * gust, 0, cz * gust);
    const off = this.sky.u.cloudOffset.value, drift = (0.0008 + p.wind * 0.0003) * dt;
    off.x += cx * drift; off.y += cz * drift;
  }

  update(dt: number) {
    const { input, services, camera, time } = this.ctx;
    if (this.inside && !this.building && (services.interiors?.inside || (services.player && this.ctx.geo.buildingAt(services.player.position.x, services.player.position.z)))) this.setIndoors(true);
    if (input.pressed('time')) {
      const target = this.hour + this.skip;
      this.skip += Math.min(...this.stops.map((s) => wrapHour(s - target)).filter((d) => d > 0.25));
      this.held = 0;
    }
    let hours = braked(this, this.hour, (dt * (Number.isFinite(this.timeScale) ? this.timeScale : 0)) / 3600, dt, this.skip > 0 || this.held > 0.4);
    if (input.held('time')) {
      this.held += dt;
      if (this.held > 0.4) { this.skip = 0; hours += dt * 3; }
    } else this.held = 0;
    if (this.skip > 0) {
      const s = Math.min(this.skip, Math.max(1.5, this.skip * 3) * dt);
      this.skip -= s;
      hours += s;
    }
    if (input.pressed('weather')) {
      const cycle: Weather[] = WEATHERS.filter((k) => k !== 'snow'), w = cycle[(cycle.indexOf(this.weather) + 1) % cycle.length];
      this.change(w, 5);
      services.hud?.toast(`Weather: ${w[0].toUpperCase()}${w.slice(1)}`, 2);
    }

    this.hour = wrapHour(this.hour + hours);
    const w = this.model.update(dt, Math.max(0, hours), 1 - this.nightV, this.hour);
    if (w) this.ctx.events.emit('env:weather', { weather: w });
    this.blow(dt);
    this.sky.u.time.value = this.surf.time.value = time % 3600;
    const p = this.model.now;
    this.bolt.update(dt, p.storm, camera, this.groundY());
    this.precip.update(dt, p.rain, p.snow, this.wind.x, this.wind.z);
    this.envAge += dt;
    this.frameDt += dt;
    this.adapt.step(this.inside, dt, this.snapLamps || this.ctx.config.capture);
    this.solve();
    for (const f of this.fx.features) f.update?.(dt);
    this.tickSpares?.(dt);
    this.tickHour();
  }

  private groundY() {
    const c = this.ctx.camera.position;
    return this.ctx.services.world?.groundY(c.x, c.z, c.y) ?? this.ctx.geo.height(c.x, c.z);
  }

  private solve() {
    const p = this.model.now, u = this.sky.u, a = this.atmo;
    const sd = this.sunDirection.fromArray(sunDirection(this.hour, this.lat, this.lon, undefined, this.tmp));
    const md = this.moon.fromArray(moonDirection(this.hour, this.lat, this.lon, undefined, this.tmp));
    const y = sd.y;
    if (a.update(y)) this.sky.upload(a);

    this.nightV = smooth(0.1, -0.12, y);
    const night = this.nightV, day = 1 - night;
    const deck = smooth(0.6, 1, p.cover);
    const flash = (this.flash = this.bolt.flash);

    const skyL = luminance(a.mean);
    const adapt = Math.min(9, Math.max(1, (0.028 / Math.max(skyL, 1e-5)) ** 0.5));
    const gain = SKY_E * adapt * smooth(-0.28, -0.12, y);
    const clearMean = scale(a.mean, gain), clearHor = scale(a.horizon, gain);

    const tr = a.transmittance(0.25, Math.max(y, 0.01));
    const tl = Math.max(luminance(tr), 1e-4);
    let sunC = desat(scale(tr, 1 / tl), lerp(0.22, 0.3, smooth(0.5, 0.1, y)));
    sunC = [Math.min(sunC[0], 1.6), sunC[1], Math.max(sunC[2], 0.35)];
    const sunI = SUN_E * tl ** 0.55 * smooth(-0.01, 0.08, y);

    const moonI = 0.55 * smooth(0.0, 0.2, md.y) * smooth(-0.06, -0.2, y);

    const dayL = (0.55 + 0.45 * smooth(0, 0.6, y)) * smooth(-0.14, 0.12, y);
    const deckL = lerp(0.6, 0.16, p.gloom) * dayL;
    const deckC = add(scale([0.9, 0.96, 1.05], deckL), scale([0.03, 0.03, 0.036], night));

    const nightZ = scale(NIGHT_ZENITH, night), nightH = scale(NIGHT_HORIZON, night);
    u.sunDir.value.copy(sd);
    const hl = Math.hypot(sd.x, sd.z) || 1;
    u.sunAz.value.set(sd.x / hl, sd.z / hl);
    set(u.skyGain, [gain, gain, gain]);
    u.skySat.value = lerp(0.95, 1.15, smooth(0.4, 0.05, y));
    u.envSat.value = 0.6;
    set(u.sunDisc, sunC, 40 * Math.min(1, tl * 2) * (1 - deck));
    set(u.nightZenith, nightZ); set(u.nightHorizon, nightH);
    set(u.veil, deckC); u.veilAmount.value = Math.max(deck * 0.85, smooth(0.004, 0.02, p.fog) * 0.7);
    u.moonDir.value.copy(md);
    u.moonGlow.value = lerp(0.25, 1, night) * (1 - deck);
    u.stars.value = smooth(-0.08, -0.22, y) * (1 - deck);
    const ha = hourAngle(this.hour, this.lon);
    const ex = equatorial(ha, 0, this.lat), ey = equatorial(ha - Math.PI / 2, 0, this.lat), ez = equatorial(0, Math.PI / 2, this.lat);
    (u.starRot.value as THREE.Matrix3).set(...ex, ...ey, ...ez);

    const ct = a.transmittance(5, y + 0.035), cl = luminance(ct);
    const cloudSun: RGB = cl > 1e-4 ? scale(mixc(desat(scale(ct, 1 / cl), 0.15), [1.5, 0.95, 0.6], 0.3 * smooth(0.3, 0, y)), 1.05 * cl ** 0.65 * (1 - p.gloom * 0.85) * lerp(1, 0.35, deck)) : [0, 0, 0];
    const useMoon = y < -0.12;
    u.cloudLightDir.value.copy(useMoon ? md : sd);
    set(u.cloudSun, useMoon ? scale(MOONLIGHT, moonI * 0.035) : cloudSun);
    const cloudAmb = mixc(add(scale(desat(clearMean, 0.45), 1.7), scale(mixc(nightH, nightZ, 0.4), 1.1)), scale(deckC, 1.05), deck);
    set(u.cloudAmbient, cloudAmb);
    u.cover.value = p.cover; u.gloom.value = p.gloom;
    u.cirrus.value = 1 - smooth(0.4, 0.8, p.cover);
    const even = flash * 0.3;
    set(u.flash, [0.7, 0.78, 1], even * 0.8);
    u.flashDir.value.copy(this.bolt.dir);

    const ambient = mixc(add(clearMean, mixc(nightZ, nightH, 0.5)), deckC, deck);
    const thick = smooth(0.002, 0.015, p.fog);
    const fogC = add(mixc(mixc(add(desat(clearHor, lerp(0.1, -0.3, smooth(0.4, 0.05, y))), nightH), deckC, Math.max(deck, thick * 0.8)), scale(deckC, 1.05), thick * 0.5), scale([0.6, 0.7, 1], even * 0.25));
    set(u.fogColor, fogC);
    set(u.fogSun, sunC, sunI * 0.07 * p.sun);
    u.fogDensity.value = p.fog; u.fogHeight.value = p.fogHeight;
    u.fogStart.value = this.fogStart();
    const direct = y > -0.06 ? scale(sunC, sunI * p.sun) : scale(MOONLIGHT, moonI * lerp(0.25, 1, p.sun));
    const albedo: RGB = mixc([0.16, 0.15, 0.12], [0.7, 0.72, 0.75], this.model.snowCover);
    const irr = add(ambient, scale(direct, Math.max(0.15, (y > -0.06 ? y : md.y)) / Math.PI));
    set(u.ground, [irr[0] * albedo[0] * 1.6, irr[1] * albedo[1] * 1.6, irr[2] * albedo[2] * 1.6]);

    const L = this.sun.light, k = y > -0.06 ? sd : md;
    L.position.set(k.x, Math.max(k.y, 0.12), k.z).normalize();
    const keyC = direct, keyI = Math.max(keyC[0], keyC[1], keyC[2], 1e-5);
    L.color.setRGB(keyC[0] / keyI, keyC[1] / keyI, keyC[2] / keyI);
    L.intensity = keyI;
    this.sun.strength.value = lerp(0.35, 1, smooth(0.05, 0.6, p.sun));
    if (this.sun.cascades) {
      this.sun.cascades.lazy = p.sun < 0.25 ? 3 : night > 0.9 ? 2 : 1;
      this.sun.cascades.coarse = this.inside && (!this.shell || (!!this.sun.cascades.moonOnly && y <= -0.06));
    }

    this.ambL = Math.max(luminance(ambient), 1e-4);
    this.wantAmb = lerp(0.11, lerp(0.2, 0.36, deck) * lerp(1, 0.8, p.gloom), smooth(-0.2, 0.25, y));
    const envI = THREE.MathUtils.clamp(this.wantAmb / this.ambL, 0.3, 8);
    set(this.room.ambient, mixc([0.37, 0.345, 0.31], [0.36, 0.32, 0.27], night));
    set(this.room.day, mixc([0.9, 0.97, 1.08], sunC, 0.3 * p.sun), 0.3 * day * lerp(1, 0.55, p.gloom));
    this.room.dayDir.value.set(sd.x / hl, sd.z / hl);
    this.daylight.update(y, p);

    this.lampLevel = smooth(0.25, 0.7, night + p.gloom * 0.35 * deck);

    const U = this.uniforms as Record<keyof EnvUniforms, N>;
    U.night.value = night; U.wetness.value = this.model.wetness; U.snow.value = this.model.snowCover;
    U.rain.value = p.rain; U.indoors.value = this.inside ? 1 : 0;
    U.sunDirection.value.copy(sd); U.wind.value.copy(this.wind);
    set(U.lightColor, keyC); set(U.ambientColor, desat(ambient, 0.4), envI); set(U.fogColor, fogC);
    this.surf.wet.value = this.model.wetness; this.surf.snow.value = this.model.snowCover; this.surf.rain.value = p.rain;

    set(this.precip.u.color, add(scale(add(ambient, scale(direct, 0.08)), 1.3), [0.05, 0.05, 0.06]));

    const P = this.post.u, golden = smooth(0.35, 0.08, y) * day * p.sun;
    const g = this.inside ? 0 : 1, gn = night * g, gg = golden * g;
    const dark = smooth(0, -0.15, y), busy = this.glare;
    P.exposure.value = this.inside ? (this.shell ? 0.88 : 1.05) : lerp(lerp(0.9, 1.0, smooth(0.5, 0.1, y)) + 0.15 * deck, 1.2, night);
    P.lift.value = this.inside ? 0.15 : lerp(0.2, 0.6, night);
    P.saturation.value = this.inside ? 1.02 : p.saturation * lerp(1, 0.88, night);
    P.calm.value = this.inside ? 0.05 : 0.16;
    P.contrast.value = this.inside ? 1.1 : lerp(1.07, 1.05, deck * g);
    set(P.shadowTint, this.inside ? [1, 0.99, 0.98] : mixc([0.99, 1, 1.02], [0.95, 0.99, 1.06], Math.max(gn, gg * 0.5)));
    set(P.highTint, mixc([1.01, 1, 0.985], [1.04, 1, 0.95], gg));
    P.bloom.value = lerp(0.18, 0.34, gn) + thick * 0.15 * g;
    P.threshold.value = lerp(1.6, 0.9, gn);
    P.edgeEase.value = gn;
    P.ao.value = 1;
    P.aoPower.value = this.inside ? 1.7 : lerp(1.3, 1.5, deck);
    P.vignette.value = this.inside ? 0.26 : lerp(0.2, 0.3, gn);

    const O = this.post.occ, F = this.post.refl, wetOn = !!this.q.ssr && !this.inside && this.model.wetness > 0.05 && this.model.snowCover < 0.5;
    const ad = this.adapt.value;
    O.radius.value = this.eased ? lerp(1.3, 0.9, ad) : this.inside ? 0.9 : 1.3;
    const early = (this.inside && !this.open && !this.eased) || this.host.shared.exposure ? 0 : duskGlare(busy, night, dark);
    if (early > 0 && !this.inside) {
      const e = settleDusk(P.exposure.value, P.lift.value, lerp(0.9, 1.0, smooth(0.5, 0.1, y)) + 0.15 * deck, night, dark, early);
      P.exposure.value = e.exposure; P.lift.value = e.lift;
    }
    this.adapt.step(this.inside, 0, this.snapLamps || this.ctx.config.capture);
    this.adapt.blend(P);
    if (this.eased) {
      if (!this.inside && this.adapt.value <= 0) { this.eased = false; this.room.clear(); this.room.sunLeak.value = 0; }
      else { this.room.on.value = held(this.adapt.value); u.fogStart.value = this.fogStart(); }
    }
    O.contact.value = wetOn || this.inside || !L.castShadow ? 0 : smooth(0.2, 0.8, luminance(keyC));
    O.light.value.copy(L.position);
    this.surf.gloss.value = wetOn ? 1 : 0;
    this.surf.fog.value = p.fog;
    this.surf.glint.value = glint(p.sun, flash);
    F.on.value = wetOn ? smooth(0.05, 0.6, this.model.wetness) : 0;
    F.ripple.value = p.rain;
    set(F.sky, mixc(fogC, ambient, 0.4), Math.min(envI, 1.5) * 0.8);

    const st = this.host.state;
    Object.assign(st, { hour: this.hour, weather: p, night, deck, direct: keyC, skyLight: ambient, ambient: this.wantAmb, fog: fogC, lampLevel: this.lampLevel, indoors: this.inside, shell: this.shell, open: this.open, adapted: this.adapt.value, building: this.building, fast: this.fast });
    st.ground = [u.ground.value.x, u.ground.value.y, u.ground.value.z];
    st.keyDir.copy(L.position);
    if (this.fx.features.length) {
      for (const f of this.fx.features) f.solve?.(st);
      this.wantAmb = st.ambient;
    }
    if (dark > 0 && !this.inside) {
      const out = this.eased ? 1 - this.adapt.value : 1;
      const fill = 1 - 0.25 * busy * dark * out, moon = y < -0.1 ? 1 - lerp(0.15, 0.5, busy) * dark * out : 1;
      this.wantAmb = st.ambient = st.ambient * fill;
      U.ambientColor.value.multiplyScalar(fill);
      L.intensity *= moon;
      st.direct = scale(st.direct, moon);
      U.lightColor.value.multiplyScalar(moon);
    } else if (dark > 0 && (this.open || this.eased)) {
      const out = this.eased ? 1 - this.adapt.value : 1;
      const fill = 1 - 0.25 * busy * dark * out, moon = y < -0.1 ? 1 - lerp(0.15, 0.5, busy) * dark * out : 1;
      this.wantAmb = st.ambient = st.ambient * fill;
      U.ambientColor.value.multiplyScalar(fill);
      L.intensity *= moon;
      st.direct = scale(st.direct, moon);
      U.lightColor.value.multiplyScalar(moon);
    }

    if (early > 0) {
      const fill = this.eased ? lerp(1, duskFill(busy, dark, early), 1 - this.adapt.value) : duskFill(busy, dark, early);
      this.wantAmb = st.ambient = st.ambient * fill;
      U.ambientColor.value.multiplyScalar(fill);
    }

    this.key = [y, sd.x, p.cover, p.gloom, Math.log(p.fog) * 0.2, this.model.snowCover];
    this.strikeLight(flash, night);
  }

  private strikeLight(flash: number, night: number) {
    const b = this.bolt, L = this.sun.light, u = this.sky.u;
    const level = lerp(1.6, 1, night);
    b.expose(level);
    set(u.flashAir, BOLT_TINT, flash * 0.22 * level);
    if (this.inside || b.held <= 0) return;

    const dark = smooth(-0.04, -0.12, this.sunDirection.y) * b.held;
    if (dark >= 1 && b.armed) { L.position.copy(b.key); this.host.state.keyDir.copy(b.key); }
    L.intensity *= 1 - dark;
    if (flash <= 0) return;
    const k = flash * this.wantAmb * lerp(8, 24, night), was = L.intensity;
    const c: RGB = [L.color.r * was + BOLT_TINT[0] * k, L.color.g * was + BOLT_TINT[1] * k, L.color.b * was + BOLT_TINT[2] * k];
    const top = Math.max(...c);
    L.color.setRGB(c[0] / top, c[1] / top, c[2] / top);
    L.intensity = top;
    this.sun.strength.value = lerp(this.sun.strength.value, 0.9, Math.min(1, flash * 4));
  }

  private fogStart() {
    if (this.eased) return lerp(this.shelter.clear, 15, this.adapt.value);
    return this.inside && !this.open ? 15 : this.shelter.clear;
  }

  private get fast() { return this.skip > 0 || this.held > 0.4 || Math.abs(this.timeScale) > 600; }

  private refreshEnv() {
    const diff = this.envKey.length ? Math.max(...this.key.map((v, i) => Math.abs(v - this.envKey[i]))) : 1;
    const fast = this.fast;
    if (this.snap || !this.envRT || this.host.envStale || diff > 0.12 || (diff > 0.01 && this.envAge > (fast ? 0.3 : this.q.envEvery))) {
      this.host.envStale = false;
      for (const f of this.fx.features) f.bakeEnv?.();
      this.envRT = this.pmrem.fromScene(this.sky.envScene, 0, 0.1, 100, { size: this.q.envSize, renderTarget: this.envRT });
      this.ctx.scene.environment = this.envRT.texture;
      this.envKey = this.key;
      this.bakedL = this.ambL;
      this.envAge = 0;
    }
    this.ctx.scene.environmentIntensity = THREE.MathUtils.clamp(this.wantAmb / this.bakedL, 0.3, 8) * (1 + this.flash * (this.inside ? 1.5 : 1.2));
  }

  private render() {
    const { camera, renderer, time } = this.ctx, p = this.model.now;
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const f = this.frame;
    f.dt = this.frameDt; f.snap = this.snap || this.snapLamps || f.index === 0; f.groundY = this.groundY();
    renderer.getDrawingBufferSize(this.size); f.width = this.size.x; f.height = this.size.y;
    this.sky.u.fogBase.value = f.groundY;
    const h = renderer.domElement.height || 720;
    this.sky.u.pixelAngle.value = this.precip.u.pixel.value = 2 / (camera.projectionMatrix.elements[5] * h);
    this.precip.update(0, p.rain, p.snow, this.wind.x, this.wind.z);
    const jump = this.snap || this.snapLamps;
    if (jump && this.adapt.step(this.inside, 0, true)) this.solve();
    const haze = smooth(0.0015, 0.003, p.fog);
    this.shelter.update(p.rain > 0.01 || p.snow > 0.01 || haze > 0, camera, f.dt, jump, this.host.capture, haze);
    this.sky.u.fogStart.value = this.fogStart();
    this.lamps.update(this.frameDt, camera, clamp01(this.lampLevel), this.inside && !this.open ? ANY : null, jump);
    this.lamps.updateInner(this.frameDt, camera, this.open ? this.isIndoorLamp : null, jump);
    const aim = this.lamps.busy * clamp01(this.lampLevel);
    if (jump || this.host.capture) { if (aim !== this.glare) { this.glare = aim; this.solve(); } }
    else this.glare += (aim - this.glare) * (1 - Math.exp(-this.frameDt));
    this.frameDt = 0;
    if (this.sun.cascades && (this.snap || this.snapLamps)) this.sun.cascades.dirty = true;
    this.snapLamps = false;
    if (!renderer.frameAutoUpdate) renderer.updateFrame(Math.max(0, time - this.lastDraw));
    else if (renderer.info.frame === this.lastFrame) renderer.updateFrame(0);
    this.lastFrame = renderer.info.frame;
    this.lastDraw = time;
    this.refreshEnv();
    this.post.refl.time.value = time % 600;
    const live = !this.ctx.config.capture;
    this.sky.clouds.render(renderer, camera, this.snap || !live, !live ? 3 : this.snap ? 2 : 1, this.fast ? 0.4 : 0.12);
    this.snap = false;
    const fx = this.fx.features;
    for (const x of fx) x.preRender?.(f);
    if (fx.length) {
      if (f.snap) f.prevViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.post.reproj.value.multiplyMatrices(f.prevViewProj, camera.matrixWorld);
    }
    this.post.render();
    if (fx.length) {
      for (const x of fx) x.postRender?.(f);
      f.prevViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    }
    f.index++;
  }
}
