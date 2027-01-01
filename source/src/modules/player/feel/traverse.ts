const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function vaultTime(length: number, height: number, run: number) {
  return clamp(0.16 + (length / (5 + run)) * 0.8 + height * 0.1, 0.32, 0.56);
}

export const vaultExit = (run: number) => clamp(run, 2.4, 7.5);

export function mantleTime(near: number, height: number, run: number) {
  return clamp(0.2 + height * 0.2 + near * 0.05 - run * 0.01, 0.28, 0.75);
}

export const mantleExit = (height: number, run: number) => (height < 1.1 ? clamp(run * 0.9, 0, 6) : clamp(run * 0.65, 0, 4.3));

export const vaultCarry = (run: number) => clamp((run - 4.5) * 0.15, 0, 0.45);

export const carryTime = (extra: number) => extra * 0.06;

export function mantleCarry(height: number, run: number) {
  const tall = clamp((height - 0.8) / 1.2, 0, 1);
  return Math.min(run, run * (1 - 0.3 * tall), 6.5 - 2.5 * tall);
}
