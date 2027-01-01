type Paved = (x: number, y: number, z: number) => boolean;
const floors = new WeakMap<object, Paved>();
const SOFT = new Set(['grass', 'dirt', 'ground', 'earth', 'soil', 'mud', 'gravel', 'unpaved', 'sand', 'mulch', 'field', 'lawn']);

export function usePavedFloors(owner: object, paved: Paved) { floors.set(owner, paved); }

export function underfoot<K extends string | undefined>(owner: object, key: K, x: number, y: number | undefined, z: number): K | 'concrete' {
  if (y === undefined || !key || !SOFT.has(key)) return key;
  return floors.get(owner)?.(x, y, z) ? 'concrete' : key;
}
