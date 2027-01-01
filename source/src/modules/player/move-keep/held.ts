import { FOOT_EYES, type Choice } from '../firstperson/choice.ts';

export function nextWhileHeld(choice: Choice, zoom: number, held: boolean) {
  return held && !choice.outdoors ? (zoom + 1) % FOOT_EYES : choice.next(zoom);
}
