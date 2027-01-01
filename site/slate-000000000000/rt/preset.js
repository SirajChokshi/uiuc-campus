// Cheaper presets for the embedded engine: ?preset=high|medium|low. Without it, or with ?preset=ultra, nothing
// here runs. The game offers its graphics tier as `globalThis.__slatePreset()` (src/cutover/preset-lane.ts).
//
// A preset fills in the engine's own options (e.lod, roamgeo, shadowsize, tier.<plugin>, off, ...). Whatever the
// query gives wins over it, and ?preset.keep=a,b keeps switches on that the preset turns off.
// app.preset describes what was chosen.
import { classOf } from './format.js';
import { NEVER_LOW, PRESETS } from './preset-table.js';
import { fewerCascades } from './preset-shadow.js';
import { leanRoam } from './preset-mem.js';

const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);

/** The engine options a preset stands for. */
export function optionsOf(P) {
  const o = {
    'e.lod': P.lod, 'e.minPx': P.minPx, 'e.shadowMin': P.shadow.min, aniso: P.aniso,
    roamgeo: P.geoMB, roamtex: P.texMB, roamgain: P.gain, shadowsize: P.shadow.size,
  };
  const all = P.low.includes('*');
  if (all) o.tier = 'low';
  for (const k of all ? P.full : P.low) o[`tier.${k}`] = all ? 'high' : 'low';
  // Named only where something would lower it: any tier option keeps boot from skipping unused passes (first3.js).
  if (P.low.length) for (const k of NEVER_LOW) o[`tier.${k}`] = 'high';
  return o;
}

/** Fills Q in from the preset it names or the host offers. Call before anything reads Q. Null for Ultra. */
export function choosePreset(Q, offered = globalThis.__slatePreset) {
  const name = Q.get('preset') ?? offered?.();
  if (!name || name === 'ultra') return null;
  const P = Object.hasOwn(PRESETS, name) ? PRESETS[name] : null;
  if (!P) { console.warn(`preset: no preset ${name}; known: ultra ${Object.keys(PRESETS).join(' ')}`); return null; }
  const asked = (k) => Q.has(k) || (k.startsWith('tier') && Q.has('q' + k.slice(4)));
  // A tier given for every plugin replaces the preset's choice per plugin.
  const whole = asked('tier');
  for (const [k, v] of Object.entries(optionsOf(P))) {
    if (asked(k) || (whole && k.startsWith('tier.') && !NEVER_LOW.includes(k.slice(5)))) continue;
    Q.set(k, String(v));
  }
  if (Q.get('tier') === 'low' || Q.get('q') === 'low') for (const k of NEVER_LOW) if (!asked(`tier.${k}`)) Q.set(`tier.${k}`, 'high');
  const keep = new Set(names(Q.get('preset.keep'))), off = [...new Set([...names(Q.get('off')), ...P.off.filter((k) => !keep.has(k))])];
  if (off.length) Q.set('off', off.join(','));
  return { name, ...P, off, lod: +Q.get('e.lod') || P.lod };
}

/** Once the renderer exists and before the loader starts. */
export function applyPreset(app, P) {
  if (!P) return;
  const S = app.renderer.shade, T = S?.engine?.tune;
  const cascades = fewerCascades(S ?? {}, P.shadow);
  if (T?.wind && P.wind !== 1) { T.wind.reach *= P.wind; T.wind.shadowReach *= P.wind; }
  const lod = T?.lod ?? 1, L = app.roam ? P.lean : null, x = L?.halve ? 2 : 1, tex = classOf(P.tex * x);
  // The planner counts level distances from this scale (rt/roam.js).
  if (app.roam && lod !== 1) app.roam.base = lod;
  leanRoam(app);
  app.preset = {
    name: P.name, lod, cascades, shadowSize: S?.ultra?.csm?.size ?? 0, tex: P.tex, atlas: P.atlas,
    load: { tex, atlas: Math.max(tex, classOf(P.atlas * x)), ...(L?.pack && { pack: true }), ...(L?.halve && { halve: true }) },
  };
}

/** Most indices to reserve up front for draw lists. */
export const listRoom = (app) => (app.presetList ?? Infinity) * 1e6;
