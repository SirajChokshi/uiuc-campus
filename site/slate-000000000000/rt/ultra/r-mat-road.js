// r-mat part `road`: carriageway and markings. The shading itself rides in the road plugin
// (r-mat-road-shade.js), which reads the road's own textures; this part only carries its switches.
// `wear` drops baked wear; `sheen` makes the paving evenly matte.
export const switches = ['wear', 'sheen'];

export default async (P) => {
  const R = P.shared.matRoad;
  if (!R) return null;
  const high = P.app.switch?.('c-r-mat-high') ?? { on: true }, all = P.app.switch?.('c-high') ?? { on: true };
  const sync = () => R.set(P.is('wear'), P.is('sheen'), !P.low && high.on && all.on);
  sync();
  return { begin: sync, stats: () => ({ layers: R.layers }) };
};
