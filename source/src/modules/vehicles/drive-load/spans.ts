

type Index = Uint16Array | Uint32Array;
export interface Spans { ends: number[]; off: boolean[] }
export interface Measured { boxes: Float64Array; hidden: (Index | null)[] }

export function measure(buf: Float32Array, idx: Index, { ends, off }: Spans, boxes: Float64Array, at: number): { idx: Index; hidden: Index | null } {
  let start = 0, any = false;
  for (let r = 0; r < ends.length; r++, at += 6) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = start * 19, e = ends[r] * 19; i < e; i += 19) {
      const x = buf[i], y = buf[i + 1], z = buf[i + 2];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    }
    boxes[at] = x0; boxes[at + 1] = y0; boxes[at + 2] = z0; boxes[at + 3] = x1; boxes[at + 4] = y1; boxes[at + 5] = z1;
    start = ends[r];
    any ||= off[r];
  }
  if (!any) return { idx, hidden: null };
  const gone = new Uint8Array(start), Make = idx.constructor as Uint32ArrayConstructor;
  for (let r = 0; r < ends.length; r++) if (off[r]) gone.fill(1, r ? ends[r - 1] : 0, ends[r]);
  const shown = new Make(idx.length), kept = new Make(idx.length);
  let s = 0, h = 0;
  for (let t = 0; t + 2 < idx.length; t += 3) {
    if (gone[idx[t]]) { kept[h++] = idx[t]; kept[h++] = idx[t + 1]; kept[h++] = idx[t + 2]; }
    else { shown[s++] = idx[t]; shown[s++] = idx[t + 1]; shown[s++] = idx[t + 2]; }
  }
  return { idx: shown.slice(0, s), hidden: kept.slice(0, h) };
}

export function measureAll(groups: { buf: Float32Array; idx: Index }[], spans: Spans[]): Measured {
  const boxes = new Float64Array(spans.reduce((n, s) => n + s.ends.length * 6, 0));
  let at = 0;
  const hidden = groups.map((g, k) => {
    const m = measure(g.buf, g.idx, spans[k], boxes, at);
    at += spans[k].ends.length * 6;
    g.idx = m.idx;
    return m.hidden;
  });
  return { boxes, hidden };
}
