import { drawingDone, planningDone } from '../hillclimb/mem-wsub.ts';
import type { Out } from '../build-roads.ts';
import type { MeshData } from '../mesh.ts';
import { addParts } from './entries/_found.ts';
import type { Model } from '../model.ts';
import { cellKey } from '../util.ts';
import { fitYards } from '../nport1/yards.ts';
import { withoutDoubles } from './fuel/index.ts';
import { Kit } from './kit.ts';
import { PARTS } from './parts.ts';
import { SHARED } from './layers.ts';
import { InfraPlan, register } from './plan.ts';
import type { Batch, InfraData, Part, Sink } from './types.ts';

const plans = new WeakMap<Model, InfraPlan>();
register(addParts(PARTS));
export const LAYERS = [...SHARED, ...new Map(PARTS.flatMap((p) => p.layers ?? []).filter((l) => !SHARED.some((s) => s.id === l.id)).map((l) => [l.id, l])).values()];

export function planOf(M: Model, parts: Part[] = PARTS): InfraPlan | null {
  if (!M.input.infra) return null;
  let p = plans.get(M);
  if (!p) {
    plans.set(M, (p = new InfraPlan(M, M.input.infra, M.input.infra.only ? parts : withoutDoubles(parts, M.input.fuel))));
    fitYards(p);
    planningDone(p);
    if (M.input.kerbs) M.planKerbs();
  }
  return p;
}

function join(a: MeshData | null, b: MeshData | null, c: MeshData | null): Batch | null {
  const list = [a, b, c].filter((d): d is MeshData => !!d);
  if (!list.length) return null;
  const cast: [number, number] = [a?.idx.length ?? 0, (a?.idx.length ?? 0) + (b?.idx.length ?? 0)];
  if (list.length === 1) return { data: list[0], cast };
  const nv = list.reduce((s, d) => s + d.pos.length / 3, 0), ni = list.reduce((s, d) => s + d.idx.length, 0);
  const o: MeshData = { pos: new Float32Array(nv * 3), nor: new Int8Array(nv * 3), uv: new Float32Array(nv * 2), col: new Uint8Array(nv * 4), idx: new Uint32Array(ni) };
  let v = 0, i = 0;
  for (const d of list) {
    o.pos.set(d.pos, v * 3); o.nor.set(d.nor, v * 3); o.uv.set(d.uv, v * 2); o.col.set(d.col, v * 4);
    for (let k = 0; k < d.idx.length; k++) o.idx[i + k] = d.idx[k] + v;
    v += d.pos.length / 3; i += d.idx.length;
  }
  return { data: o, cast };
}

export class InfraBuilder {
  plan: InfraPlan;
  private sent = new Set<string>();
  constructor(plan: InfraPlan) { this.plan = plan; }

  *build(key: number, world: Out): Generator<void, InfraData | undefined> {
    const p = this.plan, jobs = p.jobs.get(key);
    if (!jobs || world.lod > 1) return undefined;
    const t = p.M.t, kit = () => new Kit(t).paint('concrete');
    const cells = new Map<number, Kit>(), own = new Map<string, Kit>(), copies = new Map<string, number[]>(); let spare = kit();
    const near = world.lod === 0 && p.quality !== 'low';
    const o: Sink = {
      lod: world.lod, quality: p.quality, big: kit(), mid: kit(), flat: kit(), world, near,
      fine(x, z) {
        if (!near) { if (spare.n > 40000) spare = kit(); return spare; }
        const k = cellKey(Math.floor(x / 32), Math.floor(z / 32));
        let c = cells.get(k); if (!c) cells.set(k, (c = kit()));
        return c;
      },
      own(name) { let c = own.get(name); if (!c) own.set(name, (c = kit())); return c; },
      put(name, x, y, z, yaw, s = 1, k = 1) {
        if (world.lod) return;
        let c = copies.get(name); if (!c) copies.set(name, (c = []));
        c.push(x, y, z, yaw, s, k);
      },
    };
    const apart = new Map<string, Sink>();
    const sinkOf = (site?: string) => {
      if (!site) return o;
      let s = apart.get(site); if (!s) apart.set(site, (s = { ...o, big: kit(), mid: kit(), flat: kit() }));
      return s;
    };
    for (const j of jobs) { try { j.draw(sinkOf(j.apart)); } catch (e) { console.error(`[infra] ${j.part} at ${Math.round(j.x)},${Math.round(j.z)}`, e); } yield; }
    drawingDone(p);
    const d: InfraData = { solid: join(o.big.data(), o.mid.data(), o.flat.data()), fine: [...cells.values()].map((c) => c.data()).filter((c): c is MeshData => !!c), own: {}, copies: {}, protos: {}, protosInfo: {} };
    const sites = [...apart.values()].map((s) => join(s.big.data(), s.mid.data(), s.flat.data())).filter((s): s is Batch => !!s);
    if (sites.length) d.apart = sites;
    for (const [n, c] of own) { const m = c.data(); if (m) d.own[n] = m; }
    for (const [n, c] of copies) {
      const pr = p.protos.get(n);
      if (!pr) continue;
      d.copies[n] = new Float32Array(c);
      if (this.sent.has(n)) continue;
      this.sent.add(n);
      const k = kit(); pr.build(k);
      const m = k.data();
      if (m) { d.protos[n] = m; d.protosInfo[n] = { reach: pr.reach * p.scale, shadow: !!pr.shadow }; }
    }
    return d;
  }
}

export function buffersOf(d: InfraData | undefined): ArrayBuffer[] {
  if (!d) return [];
  const out: ArrayBuffer[] = Object.values(d.copies).map((c) => c.buffer as ArrayBuffer);
  for (const g of [d.solid?.data, ...(d.apart ?? []).map((s) => s.data), ...d.fine, ...Object.values(d.own), ...Object.values(d.protos)]) if (g) for (const a of Object.values(g)) out.push(a.buffer as ArrayBuffer);
  return out;
}
