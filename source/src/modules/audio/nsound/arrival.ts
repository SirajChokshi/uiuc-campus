export function routeCue(e: { at?: unknown; arrived?: boolean }) {
  return e.at ? 'waypoint' : e.arrived ? 'notify' : 'back';
}
