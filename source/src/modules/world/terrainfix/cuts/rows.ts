 
export const FRAME = { bike: { hw: 0.3, hl: 0.9 }, moped: { hw: 0.38, hl: 0.92 } };

export interface Rect { u0: number; u1: number; v0: number; v1: number }
export interface Place { u: number; v: number; turn: number }

const GAP = 0.1;

export const boxOf = ({ u, v, turn }: Place, hw: number, hl: number): Rect => {
  const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn)), a = c * hw + s * hl, b = c * hl + s * hw;
  return { u0: u - a, u1: u + a, v0: v - b, v1: v + b };
};
export const meet = (a: Rect, b: Rect, g = 0) => a.u0 < b.u1 + g && b.u0 < a.u1 + g && a.v0 < b.v1 + g && b.v0 < a.v1 + g;

export function joinRows(pieces: readonly { core: Rect }[]): Rect[] {
  const rows: Rect[] = [];
  for (const { core } of pieces) {
    let r = core;
    for (let i = 0; i < rows.length; i++) {
      const q = rows[i];
      if (!meet(q, r, 0.6)) continue;
      r = { u0: Math.min(r.u0, q.u0), u1: Math.max(r.u1, q.u1), v0: Math.min(r.v0, q.v0), v1: Math.max(r.v1, q.v1) };
      rows.splice(i, 1); i = -1;
    }
    rows.push(r);
  }
  return rows;
}

export const shapeOf = (yaw: number, rows: readonly Rect[]) => Math.round((Math.sin(yaw) * 3 + Math.cos(yaw) * 7 + rows.reduce((t, r) => t + r.u0 + r.u1 * 2 + r.v0 * 3 + r.v1 * 5, rows.length)) * 10);

const outward = (cols: number, gap: number) => Array.from({ length: cols }, (_, k) => (Math.floor(cols / 2) + (k % 2 ? (k + 1) / 2 : -k / 2) - (cols - 1) / 2) * gap);

export function rowsBeside(own: readonly Rect[], moped: boolean, most: number, cost: (p: Place) => number): Place[] {
  const { hw, hl } = moped ? FRAME.moped : FRAME.bike, pitch = moped ? 1.15 : 0.85;
  const rows: { list: Place[]; bias: number; chain?: boolean }[] = [];
  for (const r of own) {
    const W = r.u1 - r.u0, D = r.v1 - r.v0, cu = (r.u0 + r.u1) / 2, cv = (r.v0 + r.v1) / 2;
    for (const [du, dv] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const len = dv ? W : D, face = dv ? W >= D : D > W;
      const at = (t: number, d: number, tt: number, td: number): Place => (dv
        ? { u: cu + t, v: cv + dv * (D / 2 + d), turn: Math.atan2(-tt, -dv * td) }
        : { u: cu + du * (W / 2 + d), v: cv + t, turn: Math.atan2(-du * td, -tt) });
      const back = dv > 0 ? 0.2 : 0;
      if (face && len >= 1.2) rows.push({ list: outward(Math.min(24, Math.max(1, Math.floor((len + 0.2) / pitch))), pitch).map((t) => at(t, GAP + hl, 0, 1)), bias: back + (moped ? 1.5 : 0) });
      if (len < 3) for (const dir of [1, -1]) rows.push({ list: [at(0, GAP + hw, dir, 0)], bias: (len < 1.2 && face ? 0 : 2) + back });
      if (!face) for (const shift of [0, 0.5, -0.5]) for (const dir of [1, -1])
        rows.push({ list: Array.from({ length: Math.min(most, 2) }, (_, i) => at(shift, GAP + hw + i * pitch, dir, 0)), bias: (moped ? 0 : 3) + Math.abs(shift), chain: true });
    }
  }
  const scored: { got: Place[]; score: number }[] = [];
  for (const { list, bias, chain } of rows) {
    const got: Place[] = [];
    let sum = 0;
    for (const p of list) {
      if (got.length >= most) break;
      const box = boxOf(p, hw, hl);
      const c = own.some((r) => meet(r, box, GAP / 2)) ? -1 : cost(p);
      if (c < 0) { if (chain) break; continue; }
      got.push(p); sum += c;
    }
    if (got.length) scored.push({ got, score: Math.min(got.length, 3) * 3 + got.length * 0.5 - sum / got.length - bias });
  }
  scored.sort((a, b) => b.score - a.score);
  const out = [...(scored[0]?.got ?? [])];
  if (out.length === 1) for (const { got } of scored.slice(1)) {
    const more = got.filter((p) => !meet(boxOf(out[0], hw, hl), boxOf(p, hw, hl), 0.15)).slice(0, Math.min(2, most - 1));
    if (more.length === Math.min(2, most - 1, got.length) && more[0] === got[0]) { out.push(...more); break; }
  }
  return out;
}
