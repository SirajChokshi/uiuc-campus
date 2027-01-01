import { defineModule } from '../../core/types.ts';
import { accent } from './accents.ts';
import { Ambient } from './ambient.ts';
import { DECAL } from './decals.ts';
import { Gameplay } from './gameplay.ts';
import { PlumeFade } from './popin/plume.ts';
import { linkPropFx } from './propfx-link.ts';
import { FxRender } from './render.ts';
import { Fx } from './system.ts';
import { VehicleFx } from './vehicles.ts';
import { PlumeLight } from './rendering/lightpop/plume-light.ts';
import { WallMarkView } from './nbridge1/view.ts';
import { SharedFire } from './fire/index.ts';

let s: Fx, view: FxRender, cars: VehicleFx, ambient: Ambient, plumes: PlumeLight | null, walls: WallMarkView, fire: SharedFire;

export default defineModule({
  name: 'fx',
  order: 55,
  init(ctx) {
    s = new Fx(ctx, false);
    const { soft, chips, decals } = s.fx;
    soft.plumes = new PlumeFade(ctx);
    view = new FxRender(soft, chips, decals, { cell: s.q.cell, softDepth: ctx.config.quality !== 'low' });
    ctx.scene.add(view.group);
    linkPropFx(s);
    plumes = PlumeLight.of(ctx);
    view.lightPlumes(plumes);
    fire = new SharedFire(s, view.group, view.lamp, plumes);
    walls = new WallMarkView(s, view.group);
    ctx.services.fx = {
      burst: (kind, at, o) => s.burst(kind, at, o),
      emit: (kind, at, o) => s.emitter(kind, at, o),
      decal: (kind, at, o) => { if (Object.hasOwn(DECAL, kind) && at) s.decal(kind, at, o); },
      accent: (kind, at, o) => accent(s, kind, at, o),
      fire: fire.service,
      clear: () => { soft.clear(); chips.clear(); decals.clear(); walls.clear(); fire.clear(); },
      stats: () => { const f = fire.core.world.stats; return { particles: soft.count + f.flames + f.smoke + f.embers, chips: chips.count, decals: decals.live(s.fx.now), emitters: s.emitters.length, drawCalls: view.drawCalls + f.drawCalls, spawned: { ...s.fx.spawned }, counts: { ...s.counts } }; },
    };
  },
  start(ctx) {
    cars = new VehicleFx(s);
    ambient = new Ambient(s);
    new Gameplay(s, cars, ambient);
    s.cam.copy(ctx.services.player?.position ?? ctx.camera.position);
    return Promise.all([view.atlas.settled(), fire.core.prepare()]).then(() => {});
  },
  update(dt) {
    s.update(dt);
    cars.update(dt);
    ambient.update(dt);
    plumes?.update(dt, s.cam, ambient.steaming, s.wind, s.indoors);
    s.simulate(dt);
    fire.step(dt);
    view.shine(s.lamps);
    view.fill.value = 1 - s.dark * 0.35;
    view.glow.value = s.indoors ? 0.8 : 1 - (s.ctx.services.env?.night ?? 0) * 0.4;
  },
  lateUpdate(_dt, ctx) {
    view.sync(s.fx.soft, s.fx.chips, s.fx.decals, ctx.camera.position, ctx.time);
    walls.sync(ctx.time);
    fire.sync();
  },
});
