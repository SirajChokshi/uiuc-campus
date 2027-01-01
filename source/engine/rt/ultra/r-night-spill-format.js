







export const VERSION = 1, TILE = 128, REC = 40, UNIT = 0.05, PAD = 64;
export const SHAPE = { ground: 0, deck: 1, sconce: 2, porch: 3 };
export const LIGHT = { room: 0, shop: 1, hero: 2, steady: 3 };
export const BIT = { fixed: 1, always: 2, tint: 4, shop: 8 };
export const CURVES = [[0.15, 0.6], [0.15, 0.8], [0.05, 0.6], [0.15, 0.75], [0, 1], [0.15, 0.8], [0.2, 0.75], [0.1, 0.6]];
export const CURVE = { facade: 0, hero: 1, shop: 2, dress: 3, linear: 4, always: 5, shell: 6, inside: 7 };

export const SPREAD = { side: 0.4, fan: 0.3 };
export const spread = (hw, reach) => Math.max(hw, 0.8) + SPREAD.side + SPREAD.fan * reach;

export const BEAM = { out: 0.25, up: 2.6, range: 9, reach: 5, dip: Math.PI / 12, cone: 0.15, soft: 0.5, ease: 12 };

export function served(w, y, l) {
  const dx = l.x - w.x, dz = l.z - w.z, ahead = dx * w.nx + dz * w.nz;
  return ahead > -0.5 && ahead < 4 && Math.abs(dx * w.nz - dz * w.nx) < Math.max(w.hw, 1.5) && l.y - y < 4;
}

const q8 = (v, s) => Math.max(0, Math.min(255, Math.round(v / s)));
export const tintOf = (c) => {
  const l = Math.max(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], 1e-3);
  return (q8(c[0] / l / 2, 1 / 255) | (q8(c[1] / l / 2, 1 / 255) << 8) | (q8(c[2] / l / 2, 1 / 255) << 16)) >>> 0;
};

export function encode(list, x0, z0, text) {
  const n = list.length, out = new Uint8Array(8 + n * REC + text.length), head = new DataView(out.buffer), r = new DataView(new ArrayBuffer(REC));
  head.setUint32(0, n, true); head.setUint32(4, text.length, true);
  const bytes = new Uint8Array(r.buffer), pos = (v) => Math.max(0, Math.min(65535, Math.round((v + PAD) * 256)));
  list.forEach((s, i) => {
    bytes.fill(0);
    r.setUint16(0, pos(s.x - x0), true); r.setUint16(2, pos(s.z - z0), true);
    r.setInt16(4, Math.max(-32768, Math.min(32767, Math.round(s.y * 100))), true);
    r.setUint16(6, Math.round(((Math.atan2(s.nz, s.nx) / (2 * Math.PI) + 1) % 1) * 65536) & 0xffff, true);
    [s.hw, s.sill, s.head, s.reach, s.left, s.right, s.top].forEach((v, k) => r.setUint8(8 + k, q8(v, UNIT)));
    r.setUint8(15, q8(s.gain, 1 / 128));
    r.setUint8(16, s.shape | (s.light << 2) | ((s.bits ?? 0) << 4)); r.setUint8(17, s.aux ?? 0);
    r.setUint16(18, s.hours ?? 0, true); r.setUint16(20, s.owner ?? 0, true); r.setUint8(22, q8(s.drop ?? 0, UNIT));
    r.setFloat32(24, s.a ?? 0, true); r.setFloat32(28, s.b ?? 0, true); r.setFloat32(32, s.c ?? 0, true); r.setUint32(36, s.d ?? 0, true);
    for (let k = 0; k < REC; k++) out[8 + k * n + i] = bytes[k];
  });
  out.set(text, 8 + n * REC);
  return out;
}

export const ROWS = 5;
export function decode(b, x0, z0) {
  const head = new DataView(b.buffer, b.byteOffset, b.byteLength), n = head.getUint32(0, true), tl = head.getUint32(4, true);
  const raw = new Uint8Array(n * REC);
  for (let k = 0; k < REC; k++) for (let i = 0; i < n; i++) raw[i * REC + k] = b[8 + k * n + i];
  const r = new DataView(raw.buffer), buf = new ArrayBuffer(n * ROWS * 16), f = new Float32Array(buf), u = new Uint32Array(buf);
  const hours = new Uint16Array(n), owner = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * REC, w = i * ROWS * 4, a = (r.getUint16(o + 6, true) / 65536) * 2 * Math.PI, L = (k) => raw[o + 8 + k] * UNIT;
    f[w] = x0 + r.getUint16(o, true) / 256 - PAD; f[w + 1] = r.getInt16(o + 4, true) / 100; f[w + 2] = z0 + r.getUint16(o + 2, true) / 256 - PAD; f[w + 3] = L(0);
    f[w + 4] = Math.cos(a); f[w + 5] = Math.sin(a); f[w + 6] = L(1); f[w + 7] = L(2);
    f[w + 8] = L(3); f[w + 9] = L(4); f[w + 10] = L(5); f[w + 11] = L(6);
    u[w + 12] = r.getUint32(o + 24, true); u[w + 13] = r.getUint32(o + 28, true); u[w + 14] = r.getUint32(o + 32, true); u[w + 15] = r.getUint32(o + 36, true);
    f[w + 16] = raw[o + 16] + raw[o + 22] * 256; f[w + 17] = raw[o + 17]; f[w + 18] = raw[o + 15] / 128; f[w + 19] = 1;
    hours[i] = r.getUint16(o + 18, true); owner[i] = r.getUint16(o + 20, true);
  }
  const text = tl ? JSON.parse(new TextDecoder().decode(b.subarray(8 + n * REC, 8 + n * REC + tl))) : {};
  return { n, f, u, hours, owner, spans: text.hours ?? [], keys: text.keys ?? [] };
}
