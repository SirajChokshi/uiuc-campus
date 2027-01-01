





export const VERSION = 2, TILE = 256, REC = 16, RING = 32, REACH = 64;
export const LOOKS = [1, 0.8, 1.1, 0.55];

export function decode(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint16(0, true), r = v.getUint16(2, true);
  const end = 4 + n * REC + r * RING;
  const keys = b.byteLength > end ? new TextDecoder().decode(b.subarray(end)).split('\n') : [];
  return { n, v, rings: b.subarray(4 + n * REC, end), keys };
}
