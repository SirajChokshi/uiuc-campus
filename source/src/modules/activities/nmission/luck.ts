const lucky = new WeakSet<object>();

export function useLuck(flow: { readonly retrying: boolean }, eco: { spend(name: string): boolean }, name: string) {
  if (flow.retrying && lucky.has(flow)) return true;
  const got = eco.spend(name);
  if (got) lucky.add(flow); else lucky.delete(flow);
  return got;
}
