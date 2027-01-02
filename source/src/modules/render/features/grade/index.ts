import * as THREE from 'three/webgpu';
import { CHAMPAIGN, moonDirection, type Dir } from '../../astro.ts';
import { defineFeature, type Frame } from '../../features.ts';
import { T, Fn, float, max, vec3, uv, type N } from '../../tsl.ts';
import type { Place } from '../herolight/place.ts';
import { cineStrength } from './cine.ts';
import { ClearSky } from './toneclear.ts';
import { CineLook } from './cinelook.ts';
import { setWalls, wallsShare, wallsStrength } from './daywalls.ts';
import { DayMeter } from './daymeterpass.ts';
import { closing, DoorPace, ease, HomeDoor } from './homedoor.ts';
import { LocalGrid } from './local.ts';
import { ExposureOut, Meter } from './meter.ts';
import { solveGrade, type Conditions, type Grade } from './model.ts';
import { toneStrength } from './tone.ts';
import { Transform } from './transform.ts';
import { exposeHooks } from './expose.ts';
import { ADAPT } from './tuning.ts';
import { OvercastLook, withOvercast } from './overcast.ts';

export default defineFeature({
  name: 'grade',
  order: 100,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const rich = h.quality === 'high' || h.quality === 'ultra';
    const look = new Transform(), out = new ExposureOut();
    const cine = { strength: cineStrength(h.quality, h.ctx.config.params.get('fx')) };
    h.shared.daycine = cine;
    const walls = wallsStrength(h.ctx.config.params.get('fx'));
    const day = h.shared.daymeter = new DayMeter(h);
    let meter: Meter | undefined, now: Conditions | undefined, inside = 0, goal = 0, wasBuilt = false, wasShell = false;
    let fast = false, hurry = 0, settle = 0, hour = NaN, cover = NaN, clock = NaN, jump = true, ownGlow = false;
    const eye = new THREE.Vector3(), moon: Dir = [0, 0, 0], origin = h.ctx.data.manifest.frame?.origin ?? CHAMPAIGN;
    const biases = new Map<string, number>();
    let bias = 0, modelled = false, lent: N = null;
    let place: Place | null = null;
    const overcast = new OvercastLook(h.shared.dayovercast);

    const scale: N = T.exp2(out.ev);
    h.shared.exposure = {
      scale, ev: out.ev, previous: T.exp2(out.late),
      forGlow: () => { ownGlow = true; return scale; },
      bias: (name: string, stops: number) => {
        biases.set(name, Number.isFinite(stops) ? stops : 0);
        bias = 0;
        for (const v of biases.values()) bias += v;
        bias = THREE.MathUtils.clamp(bias, -ADAPT.bias, ADAPT.bias);
        apply();
      },
      nominal: () => 2 ** out.nominal.value,
      read: () => meter?.read(h.ctx.renderer),
      loan: () => {
        if (!meter || !now) return null;
        lent ??= { look: (inn: boolean, at: Place | null) => {
          const g = solveGrade({ ...now!, cine: cine.strength, indoors: inn ? 1 : 0, authored: at, modelled: false });
          return inn || !h.shared.dayovercast ? g : withOvercast(g, h.shared.dayovercast.cover);
        } };
        return Object.assign(lent, { u: meter.u, day, now, bias });
      },
    };
    h.ctx.events.on('player:teleport', () => { jump = true; });
    const door = (h.shared.homeDoor = new HomeDoor()), pace = new DoorPace();
    let settled: Grade | null = null;
    const indoors = () => (settled ??= solveGrade({ ...now!, cine: cine.strength, indoors: 1 }));
    door.settled = () => (now ? THREE.MathUtils.clamp(indoors().base + bias, ...ADAPT.limits) : out.nominal.value);

    const apply = () => {
      if (!now) return;
      const g = overcast.grade(solveGrade({ ...now, cine: cine.strength, indoors: inside * inside * (3 - 2 * inside) }), inside);
      look.walls = walls * wallsShare(now);
      look.set(g);
      out.nominal.value = THREE.MathUtils.clamp(g.base + bias, ...ADAPT.limits);
      if (!meter) return;
      const u = meter.u;
      u.prior.value = g.prior; u.base.value = out.nominal.value;
      u.adapt.value.set(...g.adapt); u.far.value.set(...g.far); u.range.value.set(...g.range);
    };

    const cut = (f: Frame) => {
      const moved = eye.distanceTo(h.ctx.camera.position), { indoors, shell } = h.state;
      eye.copy(h.ctx.camera.position);
      const built = indoors && !shell, walked = (wasShell || shell) && moved < ADAPT.cut;
      const c = jump || (f.snap && (built || wasBuilt || !walked));
      jump = false; wasBuilt = built; wasShell = indoors && shell;
      return c;
    };

    return {
      solve(s) {
        const w = s.weather, sky = w.cover + w.gloom + w.fog + w.rain;
        if (h.ctx.time === clock && (s.hour !== hour || sky !== cover)) jump = true;
        hour = s.hour; cover = sky; clock = h.ctx.time;
        settled = null;
        now = { weather: w, deck: s.deck, sunY: h.env.sunDirection.y, moonY: moonDirection(s.hour, origin.lat, origin.lon, undefined, moon)[1], snow: h.env.snow ?? w.snow, indoors: s.indoors };
        if (s.indoors) modelled = h.shared.interior?.active?.() === true;
        now.modelled = modelled;
        if (s.indoors) place = h.shared.herolight?.place?.() ?? null;
        else if (inside <= 0) place = null;
        now.authored = place;
        now.home = h.shared.roomshome?.evening?.() ?? 0;
        now.mood = (s.indoors && h.ctx.services.interiors?.roomGrade) || null;
        goal = s.indoors ? 1 : 0;
        fast = s.fast;
      },

      grade(color, glow, g) {
        if (cine.strength > 0) ClearSky.prepare(h, g.S, out.ev);
        const src = T.convertToTexture(color);
        meter = new Meter(src, rich, out, day.attach(g));
        const local = look.cine = cine.strength > 0 ? new CineLook(src, out.ev, toneStrength(h.ctx.config.params.get('fx'))) : undefined;
        if (local) local.local = LocalGrid.make(h, src, out.ev, g.S);
        if (local) setWalls(local.amount, walls);
        const nominal = g.u.exposure as N;
        return Fn(() => {
          const c = T.safeHalfFloat(src).rgb.toVar(), k = T.exp2(out.ev).toVar();
          const lit = c.mul(k).toVar();
          exposeHooks(lit, c, k, src, g);
          if (glow) lit.assign(max(lit.add(ownGlow ? vec3(glow) : vec3(glow).mul(k.div(max(nominal, float(1e-3))))), 0));
          lit.mulAssign(T.exp2(local ? look.falloff(uv()).add(local.shift(lit, uv())) : look.falloff(uv())));
          return look.apply(lit);
        })();
      },

      preRender(f) {
        if (!meter) return;
        const u = meter.u, dt = Math.max(0, f.dt), walk = h.shared.walkinLight, snap = (cut(f) && !walk) || h.capture;
        inside = walk ? walk.t : snap ? goal : inside + THREE.MathUtils.clamp(goal - inside, -dt / ADAPT.door, dt / ADAPT.door);
        apply();
        hurry = fast ? 1 : hurry * Math.exp(-dt * 2);
        settle = snap ? ADAPT.settle : settle - dt;
        const k = dt * (1 + (ADAPT.hurry - 1) * hurry);
        u.snap.value = snap || settle > 0 ? 1 : 0;
        u.moving.value = dt > 0 ? 1 : 0;
        u.steady.value = ADAPT.steady * (1 - hurry);
        u.rate.value.set(1 - Math.exp(-k * ADAPT.toDark), 1 - Math.exp(-k * ADAPT.toLight));
        if (now) look.cine?.local?.frame(now, h.env.sunDirection);
        if (now) day.frame(now, inside * inside * (3 - 2 * inside), k, hurry, u);
        const through = pace.next(door, h.ctx.time, goal === 1 && !snap && !!now && !h.shared.walkinLight, ease(inside));
        if (through >= 0) {
          const g = indoors();
          u.prior.value = g.prior - door.ahead;
          u.adapt.value.set(...g.adapt); u.far.value.set(...g.far); u.range.value.set(...g.range);
          u.rate.value.set(through, closing(through, dt, now!.sunY)); u.steady.value = 0;
          day.u.value.x = 0; day.most.value = 100;
        }
      },
    };
  },
});
