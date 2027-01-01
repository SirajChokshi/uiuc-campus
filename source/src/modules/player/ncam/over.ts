export function clears(room: number, pitch: number, free: number, rise: number, margin = 0.3) {
  return free * Math.cos(pitch + rise) - room * Math.cos(pitch) > margin;
}
