const off = new Set((new URLSearchParams(globalThis.location?.search ?? '').get('inbind') ?? '').split(','));

export const doorFix = { on: !off.has('-door') && !off.has('off') };
