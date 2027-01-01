

declare const __STALL_ENG__: string | undefined;

export const OFF_BY_DEFAULT = ['gc-up2'];

const names = (s: string | null) => (s ?? '').split(/[+.,\s]+/).filter(Boolean);

export function normalQuery(q: string | null | undefined): string {
  const p = new URLSearchParams(q ?? ''), off = [...new Set(names(p.get('off')))].sort();
  p.delete('off');
  if (off.length) p.set('off', off.join(','));
  p.sort();
  return p.toString().replace(/%2C/g, ',');
}

export function engineQuery(asked: string | null | undefined, defaults: string[] = OFF_BY_DEFAULT): string {
  const q = new URLSearchParams(asked ?? ''), on = names(q.get('on'));
  const off = [...defaults.filter((k) => !on.includes(k)), ...names(q.get('off'))];
  q.delete('on'); q.set('off', off.join(','));
  return normalQuery(q.toString());
}

export const BUILT = typeof __STALL_ENG__ === 'undefined' ? '' : __STALL_ENG__;
export const builtQuery = BUILT.slice(BUILT.indexOf(':') + 1);
