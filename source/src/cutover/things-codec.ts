

type Any = any;

const MAGIC = 0x31474854;
const T = { nul: 0, no: 1, yes: 2, num: 3, str: 4, arr: 5, obj: 6, rows: 7 } as const;

export function unpack(b: Uint8Array): Any {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length < 8 || dv.getUint32(0, true) !== MAGIC) throw new Error('not packed things');
  const n = dv.getUint32(4, true), text = new TextDecoder();
  const head = JSON.parse(text.decode(b.subarray(8, 8 + n))) as { shapes: string[][]; sizes: number[]; scales: number[]; words: number; count: number };
  let at = 8 + n;
  const starts = new Int32Array(head.sizes.length);
  for (let i = 0; i < starts.length; i++) { starts[i] = at; at += head.sizes[i]; }
  const words = head.count ? text.decode(b.subarray(at, at + head.words)).split('\n') : [];
  const last = new Float64Array(starts.length), scale = head.scales;
  const get = (s: number) => {
    let p = starts[s], u = 0, m = 1, c: number;
    do { c = b[p++]; u += (c & 127) * m; m *= 128; } while (c > 127);
    starts[s] = p;
    return u;
  };
  const num = (s: number) => {
    const u = get(s), v = (last[s] += u % 2 ? -(u + 1) / 2 : u / 2);
    return scale[s] === 1 ? v : v / scale[s];
  };
  const val = (): Any => {
    const t = get(0);
    switch (t) {
      case T.nul: return null;
      case T.no: return false;
      case T.yes: return true;
      case T.num: return num(get(0));
      case T.str: return words[get(get(0))];
      case T.arr: { const k = get(0), a = new Array(k); for (let i = 0; i < k; i++) a[i] = val(); return a; }
      case T.obj: { const sh = head.shapes[get(0)], o: Any = {}; for (let i = 0; i < sh.length; i++) o[sh[i]] = val(); return o; }
      case T.rows: {
        const k = get(0), w = get(0), s0 = get(0), a = new Array(k);
        for (let i = 0; i < k; i++) { const r = new Array(w); for (let j = 0; j < w; j++) r[j] = num(s0 + j); a[i] = r; }
        return a;
      }
      default: throw new Error('bad tag ' + t);
    }
  };
  return val();
}
