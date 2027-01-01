let from = '';

export function made<T>(source: string, make: () => T): T {
  const was = from;
  from = source;
  try { return make(); } finally { from = was; }
}

export function madeBy<T extends object, K extends keyof T>(source: string, on: T, key: K, ...args: unknown[]): unknown {
  return made(source, () => (on[key] as (...a: unknown[]) => unknown).apply(on, args));
}

export function claim(): string { const f = from; from = ''; return f; }
