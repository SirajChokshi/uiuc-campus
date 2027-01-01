// wland: shading for open land outside the reviewed district. host.js adds it to the composed plugins.
// Switches: ?wland=0 leaves it out; c-wland-all, c-wland-high, c-wland-water, c-wland-lane, c-wland-tracks, c-wland-flow. ?wland2=0 leaves out the wheel tracks.
import { cost, tierOf } from './cost.js';
import { KINDS, kindOf, waterWGSL, waterPatch, WATER_OFF } from './wland-water.js';
import { LANES, laneOf, laneWGSL } from './wland-lane.js';
import { tracksWGSL } from './wland2-tracks.js';
import { installFlow, flows } from './wflow.js';
import { pondWGSL, pondPatch, POND_OFF, KINDS as LOOKS } from './wpond.js';
import { mirror } from './wpond2-ssr.js';
import { install as gwMirror } from './gwmirror.js';
import { useBody, bodyLight, bodyPatch } from './gwbody.js';
import { GROUNDS, groundOf, groundWGSL, paveOn } from './wpave.js';

export function install(app, ctx, plugs, off, eng) {
  if (!app.world?.district || ctx.Q.get('wland') === '0' || off.has('u-wland') || off.has('wland')) return;
  const kinds = new Set(), lanes = new Set(), scales = new Map(), paved = new Set(), pave = paveOn(ctx.Q);
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) {
    if (!m) continue;
    const k = kindOf(m), l = laneOf(m);
    if (KINDS[k]) kinds.add(k);
    if (pave && groundOf(m)) paved.add(groundOf(m));
    if (l) { lanes.add(l); if (!scales.has(m.param >>> 0)) scales.set(m.param >>> 0, m.uv ?? [1, 1]); }
  }
  if (!kinds.size && !lanes.size && !paved.size && !flows(app)) return;
  const C = cost(Object.assign(Object.create(ctx), { name: 'wland' }), ['water', 'lane', 'tracks', 'flow', 'mirror', 'pave', 'lake']);
  const low = tierOf(ctx.Q, 'wland') === 'low', list = [...kinds].sort((a, b) => a - b), water = list.length > 0;
  const state = { water: list.map((k) => KINDS[k].name), lane: [...lanes].map((l) => LANES[l].name), on: false, pond: false, ...(paved.size && { pave: [...paved].map((l) => GROUNDS[l].name) }) };
  const refl = plugs.find((q) => q.name === 'r-refl'), grid = refl?.wgsl ?? '';
  const pond = (state.pond = water && ctx.Q.get('wpond') !== '0');
  const mean = (i) => list.reduce((s, k) => s + LOOKS[k].sky[i], 0) / list.length;
  useBody(app, ctx, pond ? C.on('lake') : null);
  const M = pond && !low ? mirror(app, ctx, plugs, { isWater: (m) => !!KINDS[kindOf(m)], on: () => C.is('water') && C.is('mirror'), look: { rich: 1.25, skyRich: mean(0), skyGain: mean(1) } }) : null;
  const p = C.wrap({
    ...(M && { bindings: M.bindings, setup: M.setup, resize: M.resize, begin: M.begin, mid: M.mid }),
    scenery: true,
    wgsl: (pond ? bodyLight(pondWGSL(list, { low, flow: ctx.Q.get('wflow') !== '0', screen: !!M })) : water ? waterWGSL(list) : '') + (lanes.size ? laneWGSL(C.on, undefined, low, ctx.Q.get('wland2') === '0' ? '' : tracksWGSL(scales)) : '') + (paved.size ? groundWGSL([...paved].sort((a, b) => a - b), C.on, low) : ''),
    hooks: {
      surface: (water ? `if (wlandIsWater(s) && ${C.on('water')}) { return wlandWater(s); }\n` : '')
        + (lanes.size ? `if (wlandIsLane(s) && ${C.on('lane')}) { return wlandLane(s); }\n` : '')
        + (paved.size ? `if (wpaveIs(s) && ${C.on('pave')}) { return wpaveGround(s); }\n` : '') + 'return s;',
    },
    patch(code) {
      if (!water) return code;
      const r = pond ? bodyPatch(pondPatch(code, grid, C.on, list, undefined, !!M)) : waterPatch(code, grid, C.on);
      state.on = !!r; state.traced = !!r && r.grid !== grid;
      if (!r) { console.warn('wland: unfamiliar lighting code; stock water kept'); return `${code}\n${WATER_OFF}${pond ? POND_OFF : ''}`; }
      // The host reads each plugin's WGSL once every patch has run.
      if (refl) refl.wgsl = r.grid;
      return r.code;
    },
    stats: () => (M ? { ...state, mirror: M.stats() } : state),
  });
  plugs.push({ ...p, name: 'wland', sw: app.switch?.('u-wland') ?? { on: true } });
  if (installFlow(app, ctx, plugs, C, { own: water, low, pond }) && eng) eng.material = true;
  gwMirror(app, ctx, plugs, M, C);
}
