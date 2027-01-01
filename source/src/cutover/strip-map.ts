
import type { WorldData, XZ } from '../core/data.ts';
import { assetUrl, loadWorld } from '../core/load.ts';
import { patientFetch } from '../core/net.ts';
import { rebuild, type MapDelta } from './ground-delta.ts';
import { unzip } from './ground-zip.ts';

const FILE = 'cutover/ground/map.bin';

export class ResolvedGrounds {
  aprons: { id: string; from: XZ; to: XZ; half: number }[];
  gaps: XZ[];
  constructor(g: { aprons: ResolvedGrounds['aprons']; gaps: XZ[] }) { this.aprons = g.aprons; this.gaps = g.gaps; }
  bridges(ax: number, az: number, bx: number, bz: number) { return this.gaps.some(([x, z]) => Math.hypot(x - ax, z - az) < 1.5 || Math.hypot(x - bx, z - bz) < 1.5); }
}
let grounds: ResolvedGrounds | undefined;
export const groundsOf = (_data: WorldData) => grounds;

export async function loadPrepared(): Promise<WorldData> {
  const read = async () => {
    const r = await patientFetch(assetUrl(FILE));
    if (!r.ok) throw new Error(`${FILE}: ${r.status}`);
    return JSON.parse(new TextDecoder().decode(await unzip(await r.arrayBuffer()))) as MapDelta;
  };
  const [base, d] = await Promise.all([loadWorld('data'), read()]), data = rebuild(base, d), g = d.grounds;
  grounds = g ? new ResolvedGrounds(g) : undefined;
  return data;
}
