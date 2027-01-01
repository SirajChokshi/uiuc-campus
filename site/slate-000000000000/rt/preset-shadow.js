// Fewer sun cascades for a preset. The shaders keep all five; those past the last in use read as open sky, the
// way r-tod drops cascades under moonlight, so the last one in use fades out.

/** Lays the cascades out anew and keeps only the first `splits.length` of them in use. */
export function fewerCascades(S, { splits, tail }) {
  const X = S.ultra, csm = X?.csm;
  if (!csm || !splits?.length) return csm?.slots.length ?? 0;
  const { slots, rows, at } = csm, n = Math.min(splits.length, slots.length);
  let near = 0.1;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i], seam = (s.far - s.fade) / (s.far - s.near);
    // Those left out only need to lie beyond.
    const far = i < n ? splits[i] : Math.max(s.far, splits[n - 1] * 2 * (i - n + 1));
    s.near = near; s.far = far; s.fade = far - (far - near) * (i === n - 1 ? tail : seam);
    s.out.near = near; s.out.far = far; s.valid = false;
    near = s.fade;
  }
  csm.dirty = true;
  if (n === slots.length) return n;

  const open = slots[n], tod = X.shared?.rTod?.shadow;
  const clear = { label: 'preset-clear', colorAttachments: [], depthStencilAttachment: { view: open.out.view, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } };
  let cleared = false;
  const begin = S.begin;
  S.begin = (enc, f) => {
    const list = begin(enc, f);
    if (!list) return list;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].index >= n && list[i] === slots[list[i].index]?.out) list.splice(i, 1);
    // r-tod may already keep fewer.
    if (tod && tod.cascades < n) return list;
    if (tod && tod.cascades > n) tod.cascades = n;
    const k = at + n * 16, texel = Math.max(slots[n - 1].out.texel, 0.01);
    // Every point lands mid-map, in front of the cleared depth.
    rows.set([1e-7, 0, 0, 0.5, 0, 0, 1e-7, 0.5, 0, -1e-6, 0, 10, open.far, open.fade, texel, 1000], k);
    for (let i = n + 1; i < slots.length; i++) rows.set([0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 0, -1e9, -2e9, texel, 1], at + i * 16);
    X.device.queue.writeBuffer(X.ubuf, k * 4, rows, k, (slots.length - n) * 16);
    if (!cleared) { cleared = true; enc.beginRenderPass(clear).end(); }
    return list;
  };
  return n;
}
