import type { V3 } from '../../core/physics.ts';
import type { Vehicle } from '../vehicles/api.ts';

export interface Anchors {
  wheels: [number, number][];
  exhaust: V3 | null;
}

export function readAnchors({ object, kind, size }: Pick<Vehicle, 'object' | 'kind' | 'size'>): Anchors {
  const two = kind === 'bike' || kind === 'scooter', { x: w, z: l } = size;
  const found: [number, number][] = [];
  let exhaust: V3 | null = null;
  for (const { name, position: p } of object.children) {
    if (/^wheel_[fmr][lr]?$/.test(name)) found.push([p.x, p.z]);
    else if (!exhaust && name.startsWith('anchor_exhaust')) exhaust = { x: p.x, y: p.y, z: p.z };
  }
  const wb = l * (kind === 'bus' ? 0.27 : 0.31), tr = w * 0.41, k = two ? 1 : 2;
  let wheels: [number, number][] = two ? [[0, l * 0.33], [0, -l * 0.33]] : [[-tr, wb], [tr, wb], [-tr, -wb], [tr, -wb]];
  if (found.length >= k * 2) {
    found.sort((a, b) => b[1] - a[1]);
    wheels = [...found.slice(0, k), ...found.slice(-k)];
  }
  if (two || object.userData.electric) exhaust = null;
  else exhaust ??= kind === 'bus' ? { x: -w * 0.3, y: 0.45, z: l / 2 + 0.05 } : { x: w * 0.28, y: 0.3, z: l / 2 + 0.05 };
  return { wheels, exhaust };
}
