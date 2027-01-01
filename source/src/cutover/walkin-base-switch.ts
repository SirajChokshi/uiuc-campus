
export const walkinOff = new URLSearchParams(globalThis.location?.search ?? '').get('walkin') === 'off';
