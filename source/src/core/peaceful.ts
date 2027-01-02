import { openChoice } from './peaceful-address/choice.ts';
import { keepAddress, type AddressHost } from './peaceful-address/keep.ts';

export type Rough = 'fight' | 'theft' | 'police' | 'harm' | 'mission';

export function peacefulIn(search: string): boolean {
  const asked = valuesIn(search);
  return !asked.length || asked.some((v) => v !== 'false');
}
function valuesIn(search: string) { return new URLSearchParams(search).getAll('peaceful'); }

const node = (globalThis as { process?: { versions?: { node?: string } } }).process?.versions?.node;
const choice = !node && globalThis.history && globalThis.document ? openChoice(globalThis as unknown as Parameters<typeof openChoice>[0], valuesIn) : null;
let on = node ? false : choice ? choice.on : peacefulIn(globalThis.location?.search ?? '');

export const peaceful = (): boolean => on;

export const allows = (_what: Rough): boolean => !on;

export function setPeaceful(value: boolean): void {
  if (node) on = value;
}

export const keepPeaceful: (href: string) => string =
  choice ? (choice.open.keep ??= keepAddress(globalThis as unknown as AddressHost, on, peacefulIn, choice)) : (href) => href;

export function withoutPeaceful(params: URLSearchParams) {
  params.delete('peaceful');
  return params;
}
