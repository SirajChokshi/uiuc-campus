
const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);

export const FROM = 3.2, SPAN = 9;
export const DENT_LEAST = 0.24, DENT_MOST = 0.4, DENT_CAP = 0.46;
export const SPOTS = 4;
export const LAMPS = 2, PANES = 2;
export const LAMP_GIVES = 0.5, PANE_GIVES = 0.75;
export const SAME = 0.8;

export function knock(force: number, share = 1) {
  const f = force * share;
  return f > FROM ? Math.max(0.05, clamp01((f - FROM) / SPAN)) : 0;
}

export function shareOf(tough = 1, mass = 1500, other = 1500, rules?: { scale?: number; floor?: number } | null) {
  if (rules && ((rules.floor ?? 0) >= 99.5 || (rules.scale ?? 1) <= 0)) return 0;
  const ratio = Math.min(1.5, Math.max(0.6, Math.sqrt(other / (mass || 1500))));
  return Math.sqrt(tough) * Math.sqrt(ratio) * Math.min(1, rules?.scale ?? 1);
}

export const dentOf = (k: number) => (k > 0 ? DENT_LEAST + (DENT_MOST - DENT_LEAST) * clamp01(k) : 0);

export const deepen = (was: number, add: number) => Math.min(DENT_CAP, Math.max(was, add) + Math.min(was, add) * 0.25);

export const strainOf = (k: number, reach: number) => (reach < 0.25 ? 0 : (0.2 + 0.8 * clamp01(k)) * reach);

export const crackOf = (s: number) => 0.5 + 0.25 * clamp01((s - PANE_GIVES) / 0.6);
