import { keepAddress, type AddressHost } from './peaceful-address/keep.ts';

export type Rough = 'fight' | 'theft' | 'police' | 'harm' | 'mission';

export function peacefulIn(search: string): boolean {
  const asked = new URLSearchParams(search).getAll('peaceful');
  return !asked.length || asked.some((v) => v !== 'false');
}

const node = (globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node;
let on = node ? false : peacefulIn(globalThis.location?.search ?? '');

export const peaceful = (): boolean => on;

export const allows = (_what: Rough): boolean => !on;

export function setPeaceful(value: boolean): void {
  if (node) on = value;
}

export const keepPeaceful: (href: string) => string =
  !node && globalThis.history && globalThis.document ? keepAddress(globalThis as unknown as AddressHost, on, peacefulIn) : (href) => href;

export function withoutPeaceful(params: URLSearchParams) {
  params.delete('peaceful');
  return params;
}
