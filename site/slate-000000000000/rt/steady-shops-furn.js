// Wall-mounted pieces of u-furn: meters, power boxes, split air conditioners, murals, reliefs and letters.

import { FURN_TIES } from './steady-shops-furn-ties.js';

const HANG = /^(contact:)?(prop_sl_(electric_meter\w*|gas_meter\w*|gas_bank|meter_bank|power_box\w*|split_ac|fdc)|prop_\w*(mural|relief)\w*|prop_ctown_cohen_hillel_letters|prop_town_cohen_eagle|prop_quad_cosmic_vision|prop_art_computing_a_future|prop_statue_sae_lion|prop_ctown_joes_deck)(\.\d+)?$/;
const spot = (x, z) => (x + 40000) * 100000 + z + 40000;

/** Whether a u-furn model hangs on a wall. */
export const hangs = (name) => HANG.test(name ?? '');

/** Position -> building. */
export function readFurn(text = FURN_TIES) {
  const out = new Map();
  let x = 0, z = 0, k = 0;
  for (const e of text.split(';')) {
    const at = e.indexOf(' ');
    let key = e.slice(0, at);
    if (!key.includes(':')) { k += parseInt(key, 36); key = `b:osm:way/${k}`; }
    const p = e.slice(at + 1).split(',');
    for (let i = 0; i < p.length; i += 2) { x += parseInt(p[i], 36); z += parseInt(p[i + 1], 36); out.set(spot(x, z), key); }
  }
  return out;
}

/** Ties of u-furn pieces, found by model name and position. */
export function furnTies(layers, text) {
  const L = (layers ?? []).find((l) => l.name === 'u-furn');
  if (!L) return null;
  const mine = Uint8Array.from(L.models ?? [], (m) => (hangs(m.name) ? 1 : 0));
  const spots = readFurn(text);
  const find = (x, z) => {
    const a = Math.round(x * 10), b = Math.round(z * 10), k = spots.get(spot(a, b));
    if (k) return k;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = spots.get(spot(a + i, b + j)); if (q) return q; }
    return undefined;
  };
  return {
    layer: layers.indexOf(L),
    /** inst: 16 words per instance. `ghost` is an opening stand-in, whose model is a copy. */
    of(inst, base, ghost) {
      const f = new Float32Array(inst.buffer, inst.byteOffset, inst.length), out = [];
      for (let i = 0; i < inst.length >> 4; i++) {
        if (!ghost && !mine[inst[i * 16 + 12] - base]) continue;
        const k = find(f[i * 16 + 3], f[i * 16 + 11]);
        if (!k) continue;
        const l = out.at(-1);
        if (l && l[0] === k && l[1] + l[2] === i) l[2]++; else out.push([k, i, 1]);
      }
      return out;
    },
  };
}
