import type { HeroFix } from './fix.ts';

const found = import.meta.glob<HeroFix | undefined>(['./fixes/*.ts', '!./fixes/_*.ts'], { eager: true, import: 'default' });

export const FIXES = new Map<string, HeroFix>();
for (const [file, f] of Object.entries(found)) if (f) FIXES.set(file.slice(file.lastIndexOf('/') + 1, -3), f);
