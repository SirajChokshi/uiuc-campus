import { owned } from '../sites/_owned.ts';
import type { BalconySpec, Building, DormerSpec, Facade, FacadePanel, GableSpec, ParapetSpec, Roof } from '../../../core/data.ts';
import { at, pt2, type MeshBuf } from '../mesh.ts';
import type { Detail, Mass, Model } from '../model.ts';
import { BLOCK_FIXES } from './blocks-fixes.ts';

type Lists = { panels: FacadePanel[]; balconies: BalconySpec[]; parapets: ParapetSpec[]; gables: GableSpec[]; dormers: DormerSpec[] };
export type Clad = { [K in keyof Omit<Facade, 'sides'>]?: Facade[K] | null };

export interface Fix extends Partial<Lists> {
  was: Record<string, string | number | null>;
  roof?: Pick<Roof, 'height' | 'yaw' | 'parapet' | 'overhang' | 'eaves'> & { shape?: Roof['shape']; variant?: Roof['variant'] | null };
  facade?: Clad;
  sides?: Record<string, Clad>;
  slope?: [number, number];
}

function held(b: Building, path: string): string | number | null {
  let v: unknown = b;
  for (const k of path.split('.')) v = v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined;
  return Array.isArray(v) ? v.length : typeof v === 'string' || typeof v === 'number' ? v : null;
}

export const HAND = /^(parts|panels|balconies|bands|parapets|gables|bayWindows|columns|canopies|openings|facade|roof)/;

export function fixFor(b: Building): Fix | undefined {
  const f = BLOCK_FIXES[b.id];
  if (!f || owned(b.id) || !b.provenance || b.provenance.status === 'fixture' || b.provenance?.overridden?.some((k) => k.startsWith('dormers') || HAND.test(k))) return;
  for (const k in f.was) if (held(b, k) !== f.was[k]) return;
  return f;
}

function clad(f: Partial<Facade> | undefined, c: Clad): Partial<Facade> {
  const out: Record<string, unknown> = { ...f };
  for (const [k, v] of Object.entries(c)) if (v === null) delete out[k]; else out[k] = v;
  return out as Partial<Facade>;
}

const LISTS = ['panels', 'balconies', 'parapets', 'gables', 'dormers'] as const;
const FLAT_ONLY = /membrane|gravel|built_up|tar|green/;

function reroof(r: Roof, c: NonNullable<Fix['roof']>): Roof {
  const { variant, ...rest } = c, out: Roof = { ...r, ...rest };
  if (variant === null) delete out.variant; else if (variant) out.variant = variant;
  if (c.shape && c.shape !== r.shape) {
    if (!variant) delete out.variant;
    if ((c.shape === 'flat' || r.shape === 'flat') && c.parapet === undefined) delete out.parapet;
    if (c.shape !== 'flat' && FLAT_ONLY.test(out.material ?? '')) delete out.material;
    if (c.shape === 'flat') delete out.height;
  }
  if (c.eaves && c.parapet === undefined) delete out.parapet;
  return out;
}

const applied = new Map<string, Fix>();
export const appliedTo = (b: Building): Fix | undefined => applied.get(b.id);

export function correct(b: Building): Building | undefined {
  const F = fixFor(b);
  if (!F) { applied.delete(b.id); return; }
  applied.set(b.id, F);
  if (!(F.roof || F.facade || F.sides || LISTS.some((k) => F[k]))) return;
  const out: Building = { ...b };
  if (F.roof) out.roof = reroof(b.roof ?? { shape: 'flat' }, F.roof);
  if (F.facade || F.sides) {
    const f = clad(b.facade, F.facade ?? {});
    if (F.sides) { f.sides = { ...f.sides }; for (const [s, c] of Object.entries(F.sides)) f.sides[s] = clad(f.sides[s], c); }
    out.facade = f as Facade;
    if (F.facade && b.parts) out.parts = out.parts!.map((p) => (p.facade && b.parts!.includes(p) ? { ...p, facade: clad(p.facade, F.facade!) } : p));
  }
  for (const k of LISTS) if (F[k]) (out as unknown as Lists)[k] = F[k] as never;
  return out;
}

export function drawSlope(m: Model, q: Mass, d: Detail, buf: MeshBuf) {
  const fix = applied.get(m.id);
  if (!fix?.slope) return;
  buf.cuts = null;
  for (const w of d.walls) {
    const under = w.fit?.panels.find((p) => p.src === fix.panels?.[0]);
    if (!under) continue;
    const [ya, yb] = fix.slope.map((h) => Math.max(under.y1, m.base + h)), n = 8;
    const top = (i: number): [number, number] => {
      const s = under.s0 + ((under.s1 - under.s0) * i) / n, [x, z] = pt2(w.e, s, -0.05);
      return [s, Math.max(under.y1, Math.min(ya + ((yb - ya) * i) / n, Math.max(q.y1, d.roof.heightAt(x, z)) - 0.05))];
    };
    buf.paint(under.wall);
    for (let i = 0; i < n; i++) {
      const [a, ha] = top(i), [b, hb] = top(i + 1), lo = under.y1 - 0.02;
      buf.faceTo([at(w.e, a, lo, 0.015), at(w.e, b, lo, 0.015), at(w.e, b, hb, 0.015), at(w.e, a, ha, 0.015)], w.e.nx, 0, w.e.nz);
    }
  }
}
