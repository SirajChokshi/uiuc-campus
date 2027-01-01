import type { V3 } from '../../../core/physics.ts';
import type { Step } from '../plan.ts';

export const FILL = '#fff0e0';
interface Lamps { addLamp(at: V3, color?: string, intensity?: number, range?: number): () => void }

const people = new WeakSet<Step>();
export function amongPeople(step: Step, who: object) {
  const c = who as { who?: unknown; to?: unknown; with?: unknown };
  if (c.who || c.to || (Array.isArray(c.with) && c.with.length)) people.add(step);
}

let lit: { env: Lamps; on: () => () => void; off: () => void } | null = null;

function hidden(step: Step) { try { return !!step.script?.hide?.(); } catch { return false; } }

export function objectiveLamp(env: Lamps | undefined, at: V3, color: string, step: Step | undefined) {
  if (!env) return undefined;
  const soft = !!step && (!!step.npc || !!step.quiet || people.has(step) || hidden(step));
  const on = soft ? () => env.addLamp(at, FILL, 2.5, 14) : () => env.addLamp(at, color, 4, 16);
  const me = (lit = { env, on, off: on() });
  return () => { me.off(); me.off = () => {}; if (lit === me) lit = null; };
}

export function fillFrom(at: V3): () => void {
  const me = lit;
  if (!me) return () => {};
  me.off();
  me.off = me.env.addLamp(at, FILL, 3, 12);
  return () => { if (lit === me) { me.off(); me.off = me.on(); } };
}
