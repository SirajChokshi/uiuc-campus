
export interface Loose { car: object; shed: { batches: unknown[] } }
interface Live { pieces: Loose[]; threw?(car: object): boolean }

let live: Live | null = null;
export const linkDebris = (d: Live | null) => { live = d; };
export const debris = () => live;
