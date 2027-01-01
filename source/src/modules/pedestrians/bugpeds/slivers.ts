const SLIVER = 0.8;

export function closeSlivers(spans: { s0: number; s1: number }[], len: number) {
  for (let i = 0; i < spans.length; i++) {
    const sp = spans[i], prev = spans[i - 1];
    if (!prev) { if (sp.s0 < SLIVER) sp.s0 = 0; }
    else if (sp.s0 - prev.s1 < SLIVER) sp.s0 = prev.s1;
    if (i === spans.length - 1 && len - sp.s1 < SLIVER) sp.s1 = len;
  }
}
