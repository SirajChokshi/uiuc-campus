

export const EVERY = 500;
export const MOST = 15000;

let holds = 0, since = 0, drawn = -Infinity, opacity = 0;

export const curtainAt = (v: number) => { opacity = v; };

export function resting(now = performance.now()): boolean {
  if (!holds || opacity < 0.999 || now - since > MOST) return false;
  if (now - drawn >= EVERY) { drawn = now; return false; }
  return true;
}

export async function restHidden<T>(work: () => Promise<T>): Promise<T> {
  if (!holds++) { since = performance.now(); drawn = since; }
  try { return await work(); } finally { holds--; }
}

export const opaque = () => opacity >= 0.999;
