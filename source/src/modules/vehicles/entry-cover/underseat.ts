

interface Over { readonly phase: string }
let over: { body: object; climb: Over } | null = null;

export const seatUnder = (body: object | null, climb: Over | null = null) => { over = body && climb ? { body, climb } : null; };

export const seatShare = (body: object, w: number) => (over?.body === body && over.climb.phase === 'clip' ? 1 : w);
