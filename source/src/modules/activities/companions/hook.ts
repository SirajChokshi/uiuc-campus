import { over } from '../peaceful-missions/over.ts';

type Any = (...a: any[]) => any;

export function after(proto: object, k: string, then: (self: any, out: any, args: any[]) => void) {
  if (typeof (proto as Record<string, unknown>)[k] !== 'function') return;
  over<Any>(proto, k, (f) => function (this: unknown, ...a: any[]) {
    const out = f()!.apply(this, a);
    try { then(this, out, a); } catch (e) { console.warn('[companions]', e); }
    return out;
  });
}

export function before(proto: object, k: string, then: (self: any, args: any[]) => void) {
  if (typeof (proto as Record<string, unknown>)[k] !== 'function') return;
  over<Any>(proto, k, (f) => function (this: unknown, ...a: any[]) {
    try { then(this, a); } catch (e) { console.warn('[companions]', e); }
    return f()!.apply(this, a);
  });
}
