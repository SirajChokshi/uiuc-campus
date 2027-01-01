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

let s: Fx, view: FxRender, cars: VehicleFx, ambient: Ambient, plumes: PlumeLight | null, walls: WallMarkView;

export default defineModule({
  name: 'fx',
  order: 55,
  init(ctx) {
    s = new Fx(ctx);
    const { soft, chips, decals } = s.fx;
    soft.plumes = new PlumeFade(ctx);
    view = new FxRender(soft, chips, decals, { cell: s.q.cell, softDepth: ctx.config.quality !== 'low' });
    ctx.scene.add(view.group);
    linkPropFx(s);
    plumes = PlumeLight.of(ctx);
    view.lightPlumes(plumes);
    walls = new WallMarkView(s, view.group);
    ctx.services.fx = {
      burst: (kind, at, o) => s.burst(kind, at, o),
      emit: (kind, at, o) => s.emitter(kind, at, o),
      decal: (kind, at, o) => { if (Object.hasOwn(DECAL, kind) && at) s.decal(kind, at, o); },
      accent: (kind, at, o) => accent(s, kind, at, o),
      clear: () => { soft.clear(); chips.clear(); decals.clear(); walls.clear(); },
      stats: () => ({ particles: soft.count, chips: chips.count, decals: decals.live(s.fx.now), emitters: s.emitters.length, drawCalls: view.drawCalls, spawned: { ...s.fx.spawned }, counts: { ...s.counts } }),
    };
  },
  start(ctx) {
    cars = new VehicleFx(s);
    ambient = new Ambient(s);
    new Gameplay(s, cars, ambient);
    s.cam.copy(ctx.services.player?.position ?? ctx.camera.position);
    return view.atlas.settled();
  },
  update(dt) {
    s.update(dt);
    cars.update(dt);
    ambient.update(dt);
    plumes?.update(dt, s.cam, ambient.steaming, s.wind, s.indoors);
    s.simulate(dt);
    view.shine(s.lamps);
    view.fill.value = 1 - s.dark * 0.35;
    view.light(s.fire, s.indoors ? 0.6 : 0.1 + (s.ctx.services.env?.night ?? 0) * 0.9, s.ctx.time, dt);
    view.glow.value = s.indoors ? 0.8 : 1 - (s.ctx.services.env?.night ?? 0) * 0.4;
  },
  lateUpdate(_dt, ctx) {
    view.sync(s.fx.soft, s.fx.chips, s.fx.decals, ctx.camera.position, ctx.time);
    walls.sync(ctx.time);
  },
});
