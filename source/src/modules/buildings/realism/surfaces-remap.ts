type Remap = (id: string, s: number, c: number) => number;
let remap: Remap | undefined;
const done = new WeakSet<Uint8Array>();

export const setRemap = (f: Remap | undefined) => { remap = f; };

type Walls = { c: Uint8Array; idx: Uint32Array; spans: readonly (readonly [string, number, number])[] };
export function varyWalls(p: Walls) { const g = varySteps(p, Infinity); while (!g.next().done); }

export function* varySteps({ c, idx, spans }: Walls, every: number): Generator<void> {
  if (!remap || done.has(c)) return;
  done.add(c);
  const moved = new Uint8Array(c.length / 4);
  let since = 0;
  for (const [id, a, b] of spans) {
    if (since >= every) { since = 0; yield; if (!remap) return; }
    since += b - a;
    let last = -1, to = 0;
    for (let i = a; i + 2 < b; i += 3) {
      const v = idx[i], o = v * 4;
      if (!moved[v]) {
        const hex = (c[o] << 16) | (c[o + 1] << 8) | c[o + 2], k = c[o + 3] * 16777216 + hex;
        if (k !== last) { last = k; to = remap(id, c[o + 3], hex); }
        c[o + 3] = to; moved[v] = 1;
      }
      const now = c[o + 3];
      for (let j = 1; j < 3; j++) { const w = idx[i + j]; c[w * 4 + 3] = now; moved[w] = 1; }
    }
  }
}
