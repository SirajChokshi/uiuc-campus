 
export const seedable = (names: string[], known: string[]) => names[0] === 'output' && names.every((n) => known.includes(n));

export const plainAlpha = (code: string, names: string[]) => (names.length === 1 ? code.replace('vec4f(c, 1.0 - sun)', 'vec4f(c, 1.0)') : code);
