import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { configure, doorexpo, doorView, occupied } from './doorexpo.ts';
import { Crossing } from './doorexpo-door.ts';
import { Aside } from './doorexpo-keep.ts';
import { Match } from './doorexpo-match.ts';
import { Mixer } from './doorexpo-mix.ts';
import { SkyHold } from './doorexpo-sky.ts';
import { upscaledIndoors } from './upindoor.ts';


let env: Any = null, E: Any = null, ctx: Ctx, joined = false;
const SETTLE = 3;

function join() {
  const I: Any = (globalThis as Any).__inlight;
  if (joined || !I) return;
  joined = true;
  const app = E.app, dev: GPUDevice = I.dev ?? app.device;
  const sky = SkyHold.of(E), door = new Crossing(ctx, env);
  const mixer = ctx.config.capture || !E.format ? null : new Mixer(dev, E.format);
  const aside = mixer ? new Aside(dev, app.shade?.slots?.[0] ? app.shade.targets?.g?.[0]?.t?.format ?? 'rgba8unorm' : null) : null;
  const match = mixer ? new Match(dev, ctx.renderer) : null;
  if (match) {
    doorexpo.found = () => match.read();
    door.follow = (base, depth) => { if (depth < 0) match.stop(); else match.frame(base, depth); };
  }
  const C = () => (globalThis as Any).__compose;
  door.mixes = () => !!mixer?.ready && !!aside?.ready && !!C()?.on && !!I.sight && !upscaledIndoors(app);
  const draw = E.draw;
  let owed = false;
  const rest = () => { mixer?.free(); aside?.free(); match?.free(); };
  E.draw = function (target: GPUTextureView) {
    const solo = app.solo;
    if (!solo?.late || !env.within) { if (sky) { sky.release(owed); sky.renew = 0; } owed = false; rest(); return draw.call(E, target); }
    const over = door.over, mixing = over > 0 && solo === I.mine && door.mixes();
    owed = door.stale && door.phase !== 'idle';
    let k = 0;
    if (sky && doorexpo.on.sky) k = doorView() ? (occupied() || env.inside ? 1 : 0) : door.phase !== 'idle' ? door.depth : env.inside ? 1 : 0;
    if (k > 0) sky!.begin(env.sunDirection.y, k); else sky?.release();
    if (!mixing) {
      if (door.phase === 'in' || door.phase === 'idle') rest();
      try { return draw.call(E, target); } finally { sky?.end(); }
    }
    if (owed && sky) { sky.renew = SETTLE; owed = door.stale = false; }
    const c = ctx.canvas, onto = mixer!.target(c.width, c.height);
    let done = false, kept = false;
    const whole = (h: Any) => {
      if (!(kept = aside!.take(h))) { solo.hdr?.(h); return; }
      const K = C(), S = I.sight, L = app.envlink, apart = S.apart;
      K.ground = I.ground; S.apart = false; S.street = true;
      try { env.asOutdoors(() => K.hdr(h), L?.active && L.apply ? () => L.apply(L) : undefined); } finally { S.street = false; S.apart = apart; }
    };
    const late = (h: Any) => {
      const post = I.post;
      if (kept) I.post = () => { aside!.give(I.hook); post(); };
      try { solo.late(h); } finally { I.post = post; }
      app.solo = null; done = true;
    };
    app.solo = { ...solo, hdr: whole, late };
    try { draw.call(E, onto); } finally { app.solo = null; sky?.end(); }
    if (done && door.fresh && doorexpo.tune.open > 0) {
      const base = door.base;
      if (base !== null && match!.apply(I.screen, mixer!.texture, env.host.shared.exposure, base, env.sunDirection.y)) doorexpo.stats.matched++;
    }
    if (done) { mixer!.mix(target, over); doorexpo.stats.mixed++; }
  };
}

export const lane: Lane = {
  open(c) { configure(c.config.params.get('doorexpo')); },
  start(c) {
    ctx = c; env = c.services.env; E = cut.engine;
    if (!env?.movers || !E?.app?.hooks || typeof env.cross !== 'function') { env = null; return; }
    cut.notes.doorexpo = doorexpo.stats;
    join();
  },
  lateUpdate() { if (env && !joined) join(); },
};
