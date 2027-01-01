import { Gather, type Colours, type Heights, type Leaves } from '../../features/daybounce/gather.ts';

interface Inputs { city: Heights; surf: Colours; canopy: Leaves }
type Maps = [Float32Array, Float32Array, Float32Array];
export interface Parcel extends Inputs { L: number[]; maps: Maps | null }

export const arrays = (p: Parcel): (Float32Array | Uint8Array | Uint16Array)[] =>
  [p.city.top, p.city.floor, p.city.solid, p.city.owner, p.surf.floor, p.surf.wall, p.canopy.dense, ...(p.maps ?? [])];
export const buffersOf = (p: Parcel) => arrays(p).map((a) => a.buffer as ArrayBuffer);

export function answerer() {
  let G: Gather | null = null;
  return (p: Parcel): Parcel => {
    if (G) G.read(p.city, p.surf, p.canopy); else G = new Gather(p.city, p.surf, p.canopy);
    const job = G.gather(p.L);
    while (!job.next().done) {   }
    const n = G.low.length, maps: Maps = p.maps ?? [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    maps[0].set(G.low); maps[1].set(G.high); maps[2].set(G.up);
    return { ...p, maps };
  };
}
