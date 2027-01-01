import { Hollows, depthShadeOn } from './mf-depth-shade-data.ts';
export { writeHollow } from './mf-depth-shade-data.ts';

export interface Drip {
  s0: number; s1: number;
  run: boolean;
  lip: number; over: number;
  sill: number; head: number;
  floor: number; ceil: number;
  reach: number;
}

interface Sheet { style: number; bay: number; base: number; du: number }
interface Patch { v0: number; v1: number; sheets: Sheet[]; set: Set<number>; list: Drip[]; at: Map<number, Drip[]> }

export const LONGEST = 2.8, SHORTEST = 0.15;
const COL = 4;
export const CODE = 4, TENTH = 0.1;
export const packDrip = (reach: number, over: number) => Math.round(reach / TENTH) * CODE + Math.max(-0.9, Math.min(2.9, over));
export const unpackDrip = (v: number) => { const n = Math.floor((v + 1) / CODE); return { reach: n * TENTH, over: v - n * CODE }; };

const sheetOf = (P: Patch, style: number, bay: number, base: number) =>
  P.sheets.find((S) => S.style === style && Math.abs(S.bay - bay) < 0.01 && Math.abs(S.base - base) < 0.02);
const stacked = (a: Drip, b: Drip) => a.run === b.run && (a.run ? b.s0 < a.s1 - 0.05 && b.s1 > a.s0 + 0.05 : Math.abs(a.s0 - b.s0) < 0.03 && Math.abs(a.s1 - b.s1) < 0.03);

export class Drips {
  private patches: Patch[] = [];
  private open: Patch | null = null;
  private settled = false;
  readonly hollows = depthShadeOn() ? new Hollows() : undefined;

  begin(v: number) {
    this.end(v);
    this.forget(v);
    this.open = { v0: v, v1: v, sheets: [], set: new Set(), list: [], at: new Map() };
  }
  end(v: number) { if (this.open?.list.length) { this.open.v1 = v; this.patches.push(this.open); } this.open = null; }
  private forget(v: number) {
    if (this.settled) { this.patches = []; this.settled = false; this.hollows?.forget(0); }
    while (this.patches.length && this.patches[this.patches.length - 1].v0 >= v) this.patches.pop();
  }

  alias(v: number, twin: number, style: number) {
    const P = this.open && v >= this.open.v0 ? this.open : this.find(v);
    if (P) for (const S of P.sheets) if (S.style === style && !sheetOf(P, twin, S.bay, S.base)) P.sheets.push({ ...S, style: twin });
  }

  clashes(style: number, bay: number, base: number, du: number) { const S = this.open && sheetOf(this.open, style, bay, base); return !!S && Math.abs(S.du - du) > 0.01; }

  add(style: number, bay: number, base: number, du: number, d: Drip, set: readonly number[]) {
    const P = this.open;
    if (!P) return;
    if (!sheetOf(P, style, bay, base)) { P.sheets.push({ style, bay, base, du }); for (const id of set) P.set.add(id); }
    P.list.push(d);
    for (let c = Math.floor(d.s0 / COL); c <= Math.floor(d.s1 / COL); c++) { const l = P.at.get(c); if (l) l.push(d); else P.at.set(c, [d]); }
  }

  settle() {
    this.forget(Infinity);
    this.settled = true;
    for (const P of this.patches) for (const d of P.list) {
      if (!d.reach) continue;
      let end = d.floor + 0.05;
      for (const o of P.at.get(Math.floor((d.s0 + d.s1) / 2 / COL))!) if (Math.abs(o.ceil - d.floor) < 0.03 && stacked(d, o) && o.s0 <= (d.s0 + d.s1) / 2 && o.s1 >= (d.s0 + d.s1) / 2) { end = o.head + 0.1; break; }
      d.reach = Math.min(LONGEST, d.reach, d.lip - end);
      if (d.reach < SHORTEST) d.reach = 0;
    }
  }

  holds(v: number) { return !!this.find(v); }
  behind(v: number, style: number) { return !!this.find(v)?.set.has(style); }

  private find(v: number) {
    let lo = 0, hi = this.patches.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1, P = this.patches[m];
      if (v < P.v0) hi = m - 1; else if (v >= P.v1) lo = m + 1; else return P;
    }
    return undefined;
  }

  over(v: number, style: number, bay: number, u: number, y: number, gv: number, y0: number, y1: number): Drip | null | undefined {
    const P = this.find(v), S = P && sheetOf(P, style, bay, y - gv);
    if (!P || !S) return undefined;
    const s = u - S.du, l = P.at.get(Math.floor(s / COL)), mid = (y0 + y1) / 2;
    let own: Drip | undefined, best: Drip | undefined;
    for (const d of l ?? []) {
      if (s < d.s0 || s > d.s1) continue;
      if (mid > d.floor && mid < d.ceil) own = d;
      else if (y1 <= d.sill + 0.02 && d.floor > y0 && (!best || d.sill > best.sill)) best = d;
    }
    if (!own) return null;
    const d = y1 <= own.sill + 0.02 ? own : best && stacked(own, best) ? best : undefined;
    return d && d.reach > 0 && d.lip - d.reach < y1 && d.lip > y0 ? d : null;
  }
}
