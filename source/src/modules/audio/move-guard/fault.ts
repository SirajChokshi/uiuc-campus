
interface Told { onFault?: (e: unknown) => void }

export function fault(m: Told, e: unknown) {
  if (m.onFault) m.onFault(e); else console.warn('[audio]', e);
}
