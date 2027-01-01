import { barred, roughName, roughText } from './rough.ts';

export const pickupBlocked = (kind: string, variant = '', text = '') => barred(kind === 'chase' ? 'theft' : roughName(kind) ?? roughName(variant) ?? roughText(text));
