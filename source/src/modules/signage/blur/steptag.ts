import type { Tag } from '../../../core/physics.ts';

export interface FrontTag extends Tag { step?: true }

export const frontTag = (k: { id: string; step?: true }): FrontTag => (k.step ? { kind: 'storefront', id: k.id, step: true } : { kind: 'storefront', id: k.id });

export const isFrontStep = (t: Tag | undefined) => !!(t as FrontTag | undefined)?.step;
