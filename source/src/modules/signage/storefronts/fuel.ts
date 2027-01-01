import { hex } from '../../world/fuel/brands.ts';
import { fuelOf } from '../../world/fuel/host.ts';
import { bandsOf } from '../../world/fuel/look.ts';
import { onSide, shellOf, type Side, type Store } from '../../world/storefronts/fuel-store.ts';
import type { BrandedStyle } from '../brand-logos/sign.ts';
import type { Controls } from '../controls.ts';
import type { Carrier, Extra, Frontage } from '../layout.ts';
import type { ExtraSign } from '../style.ts';
import { contrast, readableOn } from '../util.ts';
import { dropLettered } from './fuel-lettering.ts';
import { hideForLettered } from './fuel-store-lettering.ts';

function onBand(f: Frontage, st: Store, q: Side, make: (f: Frontage, x: ExtraSign) => Extra): Extra {
  const { s, w, h, y, text } = q.sign!, [x0, z0] = onSide(q, s - w / 2, q.out + 0.03), [x1, z1] = onSide(q, s + w / 2, q.out + 0.03), lo = st.base + y;
  const edge = [x0, z0, x1, z1], e = make(f, { signEdge: edge, signW: w, signH: h, signY: y, ...(text ? { text } : {}) });
  const bg = hex(st.band.color), style: BrandedStyle = { ...e.style, sign: 'channel', backing: false, bg, fg: contrast(e.style.fg, bg) > 2.5 ? e.style.fg : readableOn(bg) };
  if (style.brandLayout) style.brandLayout = { ...style.brandLayout, stripes: undefined, bars: undefined };
  const carrier: Carrier = { ox: x0, oz: z0, tx: q.tx, tz: q.tz, nx: q.nx, nz: q.nz, len: w, mid: w / 2, ground: st.base, lo, hi: lo + h, y: lo, edge: true };
  return { style, carrier, ctl: { ...e.ctl, edge, y } };
}

function storeSigns(f: Frontage, st: Store, make: (f: Frontage, x: ExtraSign) => Extra) {
  if (f.mode !== 'full' || !f.ctl) return;
  f.height = Math.max(2.5, st.base + st.band.y + 0.05 - f.y);
  f.ctl.bandless = true;
  if (f.side) return;
  const all = [st, ...(st.annexes ?? [])].flatMap((o) => o.sides.filter((q) => q.sign).sort((m, n) => +!!n.shop?.main - +!!m.shop?.main).map((q): [Store, Side] => [o, q]));
  if (hideForLettered(f, all, (o, q) => onBand(f, o, q, make))) return;
  const [first, ...rest] = all.filter(([, q]) => !q.sign!.lettered).map(([o, q]) => onBand(f, o, q, make));
  if (!first) return;
  f.style = { ...f.style, ...first.style, blade: f.style.blade };
  Object.assign(f.ctl, { mount: 'wall', edge: first.ctl.edge, w: first.ctl.w, h: first.ctl.h, y: first.ctl.y });
  f.carrier = first.carrier;
  f.extras = [...(f.extras ?? []), ...rest];
}

export function fuelSigns(fronts: Frontage[], off: Controls, make: (f: Frontage, x: ExtraSign) => Extra) {
  canopySigns(fronts, off, make);
  for (const f of fronts) {
    const s = fuelOf(f.business), shell = s && shellOf(s);
    if (shell && f.ctl !== off && !f.claimed) storeSigns(f, shell, make);
  }
}

function canopySigns(fronts: Frontage[], off: Controls, make: (f: Frontage, x: ExtraSign) => Extra) {
  for (const f of fronts) {
    const s = fuelOf(f.business);
    if (!s) continue;
    f.replacedPost = true;
    if (dropLettered(f, s)) continue;
    if (f.side || !f.ctl || f.ctl === off || !f.building || !s.canopy) continue;
    const [lo, hi] = bandsOf(s.look, s.top - s.under).field, h = Math.min(0.9, hi - lo - 0.1);
    const bg = hex(s.look.fascia), paint = contrast(f.style.bg, bg) > 2 ? { bg, fg: readableOn(bg) } : {};
    const others = (f.extras ?? []).filter((x) => x.ctl.canopy !== s.canopy), listed = (f.extras ?? []).filter((x) => x.ctl.canopy === s.canopy && x.carrier?.edge);
    const hung = listed.length ? listed : s.signs.map(({ at, w }) => make(f, { ...paint, mount: 'canopy', canopy: s.canopy, signAt: at, signH: h, ...(w < 4 ? { signW: w } : {}) }));
    f.extras = [...others, ...hung.filter((x) => x.carrier?.edge)];
    for (const x of hung) if (x.carrier?.edge) { x.carrier.lo = s.under + lo; x.carrier.hi = s.under + hi; x.ctl.h = Math.min(x.ctl.h ?? h, h); }
  }
}
