import { defineModule } from '../../core/types.ts';
import { Parts } from './split.ts';
import { PropFx } from './system.ts';
import { DebrisView } from './view.ts';
import './api.ts';

let sys: PropFx, view: DebrisView, parts: Parts;

export default defineModule({
  name: 'propfx',
  order: 54,
  init(ctx) {
    sys = new PropFx(ctx);
    parts = new Parts(sys.debris, sys.tier.splits);
    parts.far = sys.tier.far;
    sys.splitter = parts;
    const show = () => { view.sync(sys.pieces, ctx.camera.position); parts.sync(ctx.camera.position); sys.drawn = view.drawn; };
    ctx.services.propfx = {
      clear: () => { sys.clear(); show(); },
      stats: () => sys.stats(parts.count, parts.calls),
    };
  },
  start(ctx) {
    view = new DebrisView(sys.pieces.cap, { far: sys.tier.far, shadows: sys.tier.shadows && ctx.renderer.shadowMap.enabled, env: ctx.services.env?.uniforms });
    ctx.scene.add(view.mesh, parts.root);
    sys.start();
  },
  lateUpdate(dt, ctx) {
    if (!sys.busy && !view.mesh.visible && !parts.count) return;
    sys.update(dt);
    parts.settle();
    view.sync(sys.pieces, ctx.camera.position);
    parts.sync(ctx.camera.position);
    sys.drawn = view.drawn;
  },
});
