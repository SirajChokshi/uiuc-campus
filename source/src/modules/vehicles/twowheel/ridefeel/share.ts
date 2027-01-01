export function isShare<V extends { model: { key: string; shared?: boolean } }>(v: V, fleet?: { is(v: V): boolean }) {
  const m = v.model;
  return !!m.shared || /(^|_)veo(_|$)/i.test(m.key) || m.key === 'bike' || m.key === 'scooter' || !!fleet?.is(v);
}

export function restTurn(fit?: { crank?: readonly number[]; foot?: readonly number[] }) {
  const c = fit?.crank, f = fit?.foot;
  if (!c || !f || Math.hypot(f[1] - c[1], f[2] - c[2]) < 0.03) return 0.25;
  return (1.5 + Math.atan2(c[2] - f[2], f[1] - c[1]) / (Math.PI * 2)) % 1;
}
