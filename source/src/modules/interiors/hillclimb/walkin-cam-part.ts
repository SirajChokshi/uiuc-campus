import { walkInCam } from '../../player/hillclimb/walkin-cam.ts';
import type { Leaves } from '../../player/hillclimb/walkin-cam-shell.ts';
import type { PartMaker } from './walkin-api.ts';

const leaves = ((): Leaves | undefined => {
  try { return Object.values(import.meta.glob<Leaves>('./walkin-leaf.ts', { eager: true }))[0]; } catch { return undefined; }
})();

const make: PartMaker = (w) => walkInCam(w, leaves);
export default make;
