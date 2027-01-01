import type { WorldManifest } from '../../core/data.ts';
import type { Survey } from './layout.ts';
import { MIX, speciesIndex, type Mix, type SpeciesId } from './species.ts';

interface Head { origin: { lat: number; lon: number }; minX: number; minZ: number; count: number; cell: number; cols: number; rows: number; classes: SpeciesId[] }

const ZONES: [number, number, number, number, Mix][] = [
  [-75, -170, 75, 170, MIX.quad],
  [540, 570, 670, 760, [['maple', 50], ['oak', 35], ['elm', 15]]],
  [720, 1540, 920, 1700, [['redbud', 50], ['pine', 30], ['maple', 20]]],
  [-600, 1000, 900, 1050, [['oak', 50], ['maple', 35], ['locust', 15]]],
  [700, 1040, 1260, 2650, [['oak', 22], ['maple', 22], ['pine', 14], ['spruce', 10], ['redbud', 14], ['cypress', 6], ['ginkgo', 4], ['locust', 4], ['elm', 4]]],
];
const onCampus = (x: number, z: number) => (z < 2600 && z > -1000 && x > (z > 300 ? -900 : -450) && x < (z > 1000 ? 1300 : 750));

export function parseSurvey(buf: ArrayBuffer): { head: Head; survey: Survey } {
  const dv = new DataView(buf), n = dv.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Head;
  const o = 4 + n, cover = new Uint8Array(buf, o + head.count * 8, head.cols * head.rows);
  const cls = head.classes.map((c) => speciesIndex(c) + 1);
  const trees = new Float32Array(head.count * 5);
  for (let i = 0; i < head.count; i++) {
    const p = o + i * 8, k = i * 5;
    trees[k] = head.minX + dv.getUint16(p, true) / 10;
    trees[k + 1] = head.minZ + dv.getUint16(p + 2, true) / 10;
    trees[k + 2] = dv.getUint8(p + 4) / 4;
    trees[k + 3] = dv.getUint8(p + 5) / 4;
    const c = dv.getUint8(p + 6);
    trees[k + 4] = c ? cls[c - 1] ?? 0 : 0;
  }
  const survey: Survey = {
    trees,
    cover(x, z) {
      const c = Math.floor((x - head.minX) / head.cell), r = Math.floor((z - head.minZ) / head.cell);
      return c < 0 || r < 0 || c >= head.cols || r >= head.rows ? 0 : cover[r * head.cols + c];
    },
    mixAt: (x, z) => ZONES.find((b) => x > b[0] && z > b[1] && x < b[2] && z < b[3])?.[4] ?? (onCampus(x, z) ? MIX.lawn : MIX.yard),
    treeless: (x, z) => x > 60 && x < 122 && z > 280 && z < 363,
  };
  return { head, survey };
}

export async function loadSurvey(url: string, m: WorldManifest): Promise<Survey | undefined> {
  if (m.fixture) return undefined;
  try {
    const r = await fetch(url);
    if (!r.ok) return undefined;
    let buf = await r.arrayBuffer();
    const b = new Uint8Array(buf, 0, 2);
    if (b[0] === 0x1f && b[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const { head, survey } = parseSurvey(buf);
    const o = m.frame?.origin;
    return o && Math.abs(o.lat - head.origin.lat) < 1e-6 && Math.abs(o.lon - head.origin.lon) < 1e-6 ? survey : undefined;
  } catch (e) {
    console.warn('nature: survey unavailable', e);
    return undefined;
  }
}
