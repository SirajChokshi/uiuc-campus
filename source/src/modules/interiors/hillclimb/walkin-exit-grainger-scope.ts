export const HELD = new Set(['int_grainger']);
export const holds = (id: string | undefined) => !!id && HELD.has(id);
