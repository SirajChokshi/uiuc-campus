import { tap } from '../../cutover/envlink-tap.ts';
import type { Sprite } from '../propfx/api.ts';
import { HIT, MODE, TILE } from './pool.ts';
import type { Fx } from './system.ts';

export function linkPropFx(s: Fx) {
  const fx = s.fx;
  const spawn = (o: Sprite) => {
    const p = fx.s.reset().at(o.x, o.y, o.z).vel(o.vx, o.vy, o.vz).size(o.size, o.grow).color(o.color[0], o.color[1], o.color[2], o.alpha);
    p.life = o.life; p.floor = o.floor; p.delay = o.delay ?? 0; p.rot = fx.r(0, 6.28);
    switch (o.kind) {
      case 'dust':
        p.a = Math.min(1, o.alpha * fx.boost); p.tile = TILE.puff + ((fx.rand() * 4) | 0); p.spin = fx.sym(0.6);
        p.floor = o.floor + o.grow * 0.12; p.hit = HIT.slide; p.drag = 2; p.gravity = -0.3; p.wind = 0.7; p.fadeIn = 0.12; p.fadeOut = 0.3; p.erode = 0.6; p.swirl = 0.3;
        break;
      case 'mist':
        p.a = Math.min(1, o.alpha * fx.boost); p.tile = fx.rand() < 0.5 ? TILE.wisp + ((fx.rand() * 2) | 0) : TILE.puff + ((fx.rand() * 4) | 0); p.spin = fx.sym(0.5);
        p.hit = HIT.slide; p.drag = 1.4; p.gravity = 0.5; p.wind = 0.8; p.fadeIn = 0.15; p.fadeOut = 0.3; p.erode = 0.75; p.sheen = 0.8; p.swirl = 0.4;
        break;
      case 'spray':
        p.tile = TILE.spray; p.mode = MODE.sheet; p.stretch = 2.4; p.gravity = 9.8; p.drag = 0.4; p.rot = 0;
        p.fadeIn = 0.08; p.fadeOut = 0.55; p.erode = 0.55; p.sheen = 1; p.hit = HIT.die; p.floor = o.floor - 0.05;
        break;
      case 'drop':
        p.tile = TILE.drop; p.mode = MODE.streak; p.stretch = 0.035; p.gravity = 9.8; p.drag = 0.25; p.sheen = 1;
        p.hit = HIT.die; p.fadeIn = 0.05; p.fadeOut = 0.8;
        break;
      case 'spark':
        p.tile = TILE.streak; p.mode = MODE.streak; p.stretch = 0.028; p.gravity = 9.8; p.drag = 1; p.glow = 4.5 + fx.dark * 5;
        p.to(1, 0.5, 0.35); p.hit = HIT.bounce; p.bounce = 0.4; p.floor = o.floor + 0.02; p.fadeIn = 0; p.fadeOut = 0.5;
        break;
      case 'flash':
        tap.to?.flash(o.x, o.y, o.z, o.color, o.size, o.life, 2 + fx.dark * 3);
        p.tile = TILE.glow; p.glow = 2 + fx.dark * 3; p.fadeIn = 0; p.fadeOut = 0.1; p.floor = -1e4;
        break;
      case 'ripple':
        p.tile = TILE.ring; p.mode = MODE.flat; p.fadeIn = 0.05; p.fadeOut = 0.2;
        break;
      case 'crown':
        p.tile = TILE.crown; p.mode = MODE.upright; p.stretch = 0.8; p.rot = 0; p.fadeIn = 0.1; p.fadeOut = 0.4; p.erode = 0.6; p.sheen = 1;
        break;
      default: { const never: never = o.kind; void never; return; }
    }
    if (o.gravity !== undefined) p.gravity = o.gravity;
    if (o.drag !== undefined) p.drag = o.drag;
    if (o.wind !== undefined) p.wind = o.wind;
    if (o.stretch !== undefined) p.stretch = o.stretch;
    if (o.glow !== undefined) p.glow = o.glow;
    if (o.erode !== undefined) p.erode = o.erode;
    if (o.kind === 'dust') fx.loosen(p, 0.4);
    else fx.soft.spawn(p);
  };
  s.ctx.events.on('propfx:link', (l) => {
    l.sprites = {
      spawn,
      ground: (x, z, y) => s.surface(x, z, undefined, y),
      floor: (x, y, z) => s.floor(x, y, z),
      load: () => fx.load,
      tally: (k, n) => { fx.spawned[k] += n; },
    };
  });
}
