// r-shadow: sun cascades and a contact-hardening filter. r-ao traces the contact shadows; without r-ao loaded
// they are drawn here.
// Cost switches (r-cost.js): c-r-shadow-filter drops the filter, c-r-shadow-soft and the low tier use a fixed
// kernel, c-r-shadow-maps stops redrawing cascades. ?rshdebug=1 shows the standalone contact shadows alone and
// ?rshdebug=2 leaves them out.
import * as LIST from './list.js';
import { cost } from './r-cost.js';
import { configure, install } from './r-shadow-csm.js';
import { filterWGSL, VIS_WGSL } from './r-shadow-filter.js';
import { buildContact } from './r-shadow-contact.js';

/** Turns off the contact shadows inside the baseline's occlusion pass. */
function dropBaseline(code) {
  const re = /if \(shU\.light\.w > 0\.5 && d < [\d.]+ && ndl > [\d.]+ && tag\.sun > [\d.]+ && !leaf\)/;
  if (re.test(code)) return code.replace(re, 'if (false)');
  return code.replace(/out\.y = h\.x[^;]*;/, 'out.y = 0.0;');
}

const SIG = 'pos: vec3f, nrm: vec3f, depth: f32, px: vec2f, leaf: bool';
const CALL = 'rshShadow(pos, nrm, depth, px, leaf)';
const forward = (name) => `\nfn ${name}(${SIG}) -> f32 { return ${CALL}; }\n`;

/**
 * `replace` reroutes only the baseline's own calls. Other plugins' lighting (cars, trees) calls `shShadow` by
 * name, so the name must stay defined. Where another plugin hooks `shadow`, its chain is put back over this filter.
 */
function keepName(code) {
  code = code.replace('fn shVis(', 'fn shVisWas(') + '\nfn shVis(p: vec3f, depth: f32) -> f32 { return rshVis(p, depth); }\n';
  if (!code.includes('fn shShadowBase(')) return code + forward('shShadow');
  return code.replace('fn shShadowBase(', 'fn rshUnused(').replace('fn shShadowWas(', 'fn shShadow(').replace(/\brshShadow\(/g, 'shShadow(') + forward('shShadowBase');
}

const names = (s) => String(s ?? '').split(/[+.,\s]/).filter(Boolean);
function loads(Q, name) {
  const list = Q.has('plugins') ? names(Q.get('plugins')) : LIST.PLUGINS;
  const off = [...names(Q.get('off')), ...names(Q.get('without')).flatMap((n) => LIST.LANES?.[n]?.plugins ?? [n])];
  return list.includes(name) && !off.includes(name) && !off.includes('u-' + name);
}

export default async (ctx) => {
  const { G, device, Q, shared } = ctx;
  const debug = +(Q.get('rshdebug') ?? 0);
  const C = cost(ctx, ['filter', 'soft', 'maps']);
  const own = !shared.rAo?.contact && !loads(Q, 'r-ao');
  const state = (shared.rShadow = { contact: own, version: 2 });
  const redraws = () => C.is('maps') || !C.is('all');
  const plugin = {
    replace: { shShadow: 'rshShadow' },
    patch: keepName,
    wgsl: (shared.rTod?.shadow?.shade ?? String)(filterWGSL({ on: C.on, low: C.low }) + VIS_WGSL),
    setup() { configure(); },
    resize() { install(ctx.csm, redraws); },
    stats: () => ({ texel: ctx.csm.slots.map((s) => +s.out.texel.toFixed(4)), contact: state.contact, tier: C.is('high') ? 'high' : 'low' }),
  };
  if (own) {
    ctx.app.switch?.('u-r-shadow', (on) => { state.contact = on && !shared.rAo?.contact; });
    const contact = buildContact(G, device, debug === 1, shared.rTod?.shadow?.trace);
    await G.ready();
    Object.assign(plugin, {
      // Draws in place into whichever view holds the lit image.
      chain: true,
      passes: { 'ao-near': dropBaseline },
      resize(w, h, T) { install(ctx.csm, redraws); if (shared.rAo?.contact) state.contact = false; contact.resize(w, h, T, ctx.ubuf); },
      mid(enc, f, T) {
        if (debug === 2 || shared.rAo?.contact || !C.is('all') || ctx.U[ctx.AT.light + 3] < 0.5 || ctx.U[ctx.AT.post + 3] > 0 || shared.rTod?.shadow?.contact === 0) return;
        contact.run(enc, shared.rTemporal, T.out);
      },
    });
  }
  return C.wrap(plugin);
};
