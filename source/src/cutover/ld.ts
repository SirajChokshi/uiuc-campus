
const asked = (typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('ld')) ?? '';
const off = new Set(asked.split(/[,+\s]+/).filter((k) => k.startsWith('-')).map((k) => k.slice(1)));

export const ldOn = (lane: string): boolean => asked !== '0' && !off.has(lane);

export function ldNote(lane: string): Record<string, any> {
  const all = ((globalThis as any).__ld ??= {});
  return (all[lane] ??= {});
}
