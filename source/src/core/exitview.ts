

export interface Way { x: number; y: number; z: number }

export const exitview = {
  near: false,
  far: Infinity,
  way: null as Way | null,
  due: Infinity,
  whole: false,
  held: false,
  again: null as (() => void) | null,
  around: null as ((f: () => void) => void) | null,
};
