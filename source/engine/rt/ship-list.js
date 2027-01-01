
import { WORKERS } from './ship-read.js';
const LIST = '__ship_workers__';
const names = new Set((Array.isArray(LIST) ? LIST : WORKERS).map((f) => new URL(f, import.meta.url).href));
export const takes = (href) => names.has(href);
