

export const grained = (rough: number, metal: number, glow: number) => rough >= 0.68 && metal <= 0.05 && glow === 0;

export const SMOOTH = 4096;

export function soften(b: Uint8Array, relief: number, shade: number) {
  for (let i = 0; i < b.length; i += 4) {
    b[i] = Math.round(128 + (b[i] - 128) * relief); b[i + 1] = Math.round(128 + (b[i + 1] - 128) * relief);
    b[i + 2] = Math.round(255 - (255 - b[i + 2]) * shade);
  }
}
