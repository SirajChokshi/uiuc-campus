// Sun and moon shadows for a moving light. At 15:45 clear the engine's own cascade code runs untouched.
// Away from it, each cascade follows rEnv.keyDir on its own staggered turn and keeps the matrix its depth was
// drawn with. Fewer cascades serve moonlight, and none while the key light is out or under heavy overcast.
// ctx.shared.rTod.shadow = { dir, cascades, strength, contact, on, set({ soft, strength }) }.
import { NC } from '../shade-csm.js';
import { Mover, shadowLength } from './r-tod-shadow-csm.js';
import { shadeWGSL, patchShade, patchDapple, patchContact } from './r-tod-shadow-wgsl.js';

export const TUNE = {
  /** Cascades kept under moonlight, and how much longer their refresh intervals are (env.ts uses 2). */
  night: 3, nightLazy: 2, dimLazy: 3,
  /** Share of direct light let through by weather below which shadows are gone, and above which they are whole. */
  cover: [0.12, 0.3],
  /** Key light over sky light between which shadows come in. */
  faint: [0.05, 0.4],
  /** Degrees of sun elevation between which screen-space contact shadows come in. Moonlight has none. */
  contact: [0.5, 5],
  /** Seconds a full fade takes. */
  fade: 1.5,
  /** Height of the tallest casters, for reach under a low sun. world.district.tallest overrides it. */
  tallest: 90,
  /** Widening of penumbrae under cloud and at a low sun, after features/shadows/index.ts. */
  veil: 6, low: 0.25,
};

const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** What the shadows should be for state E. */
export function target(E, over, out = {}) {
  const direct = E.direct ?? 1, ratio = lum(E.keyColor) / Math.max(lum(E.skyColor), 1e-3);
  const open = Math.min(smooth(TUNE.cover[0], TUNE.cover[1], direct), 1 - smooth(0.85, 0.97, over ?? 0));
  out.strength = (E.shadow ?? 1) * open * smooth(TUNE.faint[0], TUNE.faint[1], ratio);
  const veil = Math.max(smooth(1, 0.1, direct), (E.deck ?? 0) * 0.8, smooth(0.002, 0.02, E.fogDensity ?? 0) * 0.8);
  out.soft = (1 + TUNE.low * smooth(0.3, 0.12, E.keyDir[1])) * (1 + TUNE.veil * veil);
  out.contact = E.moon ? 0 : smooth(TUNE.contact[0], TUNE.contact[1], (Math.asin(Math.max(-1, Math.min(1, (E.sunDir ?? E.keyDir)[1]))) * 180) / Math.PI);
  out.count = E.moon ? TUNE.night : NC;
  out.lazy = direct < 0.25 ? TUNE.dimLazy : E.moon || E.night > 0.9 ? TUNE.nightLazy : 1;
  return out;
}

export default async (ctx, tod, io) => {
  const E = tod.env, { device, app, Q } = ctx;
  if (!E?.onAim) return null;
  const row = io.rows.at(0), R = io.rows.data;
  const fitMod = await import('./r-shadow-csm.js').catch(() => null);
  const tallest = +(Q.get('todtall') ?? app.world?.district?.tallest ?? TUNE.tallest);
  const user = { soft: 1, strength: 1 }, want = {};
  let csm = null, host = null, M = null, active = false, home = null, jump = true, off = false, level = 1, dapple = 0;

  // r-env would turn every cascade at once; this part turns them itself.
  E.onAim(() => {});

  const api = tod.shadow = {
    dir: [...tod.home.dir], cascades: NC, strength: 1, contact: 1, soft: 1, on: true,
    set(o = {}) {
      if (Number.isFinite(o.soft)) user.soft = Math.min(8, Math.max(0.25, o.soft));
      if (Number.isFinite(o.strength)) user.strength = clamp01(o.strength);
      return api;
    },
    /** Hooks for the code that draws shadows. */
    shade: (code) => patchShade(code, row),
    dapple: (code) => patchDapple(code, row, tod.leaf?.layout),
    trace: (code) => patchContact(code, row),
  };

  const at = +/\[(\d+)\]/.exec(row)[1] * 4;
  // Written ahead of the upload of this frame's uniforms.
  const put = (k, v) => { v = Math.fround(v); if (R[k] !== v) { R[k] = v; ctx.U[ctx.AT.env + at + k] = v; io.rows.flush(); } };
  const light = (d) => {
    // csm.Z is the array shade.js writes to shU.sun.
    for (let a = 0; a < 3; a++) { csm.Z[a] = d[a]; if (app.frame?.sun) app.frame.sun[a] = d[a]; }
  };
  const clearDesc = { label: 'r-tod-clear', colorAttachments: [], depthStencilAttachment: { view: null, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } };

  function leave() {
    active = false; off = false; level = 1;
    for (let a = 0; a < 3; a++) { csm.X[a] = home.X[a]; csm.Y[a] = home.Y[a]; api.dir[a] = home.Z[a]; }
    light(home.Z);
    for (const s of csm.slots) s.valid = false;
    if (csm.rsh) for (const q of csm.rsh) q.rx = q.ry = 0;
    csm.dirty = true;
    api.cascades = NC; api.strength = 1; api.contact = 1; api.soft = 1; api.on = true;
    put(0, 0); put(1, 0); put(2, 0); put(3, 0);
  }

  function update(f) {
    const on = live(), neutral = user.soft === 1 && user.strength === 1;
    if (!on || (!E.live && neutral)) {
      if (active) leave();
      // With this part off the light still turns, the plain way.
      if (!on && E.live) return plain(f);
      return host.call(csm, f);
    }
    if (!active) { active = true; M.reset(); jump = true; }
    const dt = Math.max(0, f.dt || 0), d = E.keyDir;
    target(E, tod.hooks.overcast?.amount, want);
    if (!E.live) { want.strength = 1; want.soft = 1; }
    const goal = want.strength * user.strength;
    const cut = jump || E.snap;
    jump = false;
    if (cut || E.fast) level = goal;
    else if (dt > 0) { const s = dt / TUNE.fade; level += Math.min(s, Math.max(-s, goal - level)); }
    // Light that is out needs no fade.
    if (lum(E.keyColor) <= 1e-4) level = 0;
    light(d);

    const away = E.live ? Math.max(clamp01((1 - (d[0] * home.Z[0] + d[1] * home.Z[1] + d[2] * home.Z[2])) / 0.002), clamp01(tod.state.away)) : 0;
    dapple = cut ? away : dapple + Math.min(dt * 2, Math.max(-dt * 2, away - dapple));
    put(2, dapple);

    api.contact = E.live ? want.contact : 1;
    put(3, 1 - api.contact);

    const soft = want.soft * user.soft;
    api.strength = level; api.soft = soft;
    if (level <= 0.002) {
      if (!off) { off = true; M.reset(); }
      api.on = false; api.cascades = 0; api.strength = 0;
      for (let a = 0; a < 3; a++) api.dir[a] = d[a];
      csm.list.length = 0;
      return csm.list;
    }
    if (off) { off = false; M.reset(); }
    api.on = true;
    M.count = want.count;
    M.lazy = want.lazy * (io.low ? 1.5 : 1);
    M.reach = shadowLength(tallest, d[1]);
    if (cut) M.all = true;
    M.aim(d);
    const list = M.update(f);
    api.cascades = M.count;
    for (let a = 0; a < 3; a++) api.dir[a] = M.q[0].Z[a];
    put(0, 1 - level); put(1, soft - 1);
    return list;
  }

  function plain(f) {
    const d = E.keyDir, Z = csm.Z;
    if (d[0] * Z[0] + d[1] * Z[1] + d[2] * Z[2] < 0.99999) {
      M.aim(d);
      for (let a = 0; a < 3; a++) { csm.X[a] = M.X[a]; csm.Y[a] = M.Y[a]; }
      light(d); csm.dirty = true; strayed = true;
    }
    return host.call(csm, f);
  }
  let strayed = false, take = null;
  const plug = app.switch?.('u-r-tod') ?? { on: true }, live = () => plug.on && io.is();

  return {
    wgsl: shadeWGSL(row),
    patch: (code) => patchShade(code, row),
    passes: { 'ao-near': api.trace },
    resize() {
      if (csm) return;
      csm = ctx.csm;
      home = { X: [...csm.X], Y: [...csm.Y], Z: [...csm.Z] };
      api.dir = [...csm.Z];
      // r-shadow installs its placement in a later resize; take over once it has.
      const mine = (f) => {
        if (strayed && (live() || !E.live)) { strayed = false; leave(); }
        return update(f);
      };
      take = () => {
        if (csm.update === mine || (host && !csm.rsh)) return;
        host = csm.update;
        M = new Mover(csm, csm.rsh && fitMod ? fitMod.LAYOUT : null);
        csm.update = mine; active = false; off = false;
      };
      take();
      const begin = ctx.shade.begin;
      ctx.shade.begin = (enc, f) => { if (take) { take(); take = null; } return begin(enc, f); };
    },
    begin(enc) {
      while (M.clear.length) {
        clearDesc.depthStencilAttachment.view = csm.slots[M.clear.pop()].out.view;
        enc.beginRenderPass(clearDesc).end();
      }
      if (off && active && ctx.U[ctx.AT.light + 3] !== 0) {
        const { U, AT } = ctx;
        U[AT.light + 3] = 0;
        device.queue.writeBuffer(ctx.ubuf, (AT.light + 3) * 4, U, AT.light + 3, 1);
      }
    },
    stats: () => ({ cascades: api.cascades, strength: +api.strength.toFixed(2), contact: +api.contact.toFixed(2), soft: +api.soft.toFixed(2), reach: active && M ? M.reach : 0 }),
  };
};
