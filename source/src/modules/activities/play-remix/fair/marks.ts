import { CROWDS, type CrowdId } from './kinds.ts';

export type Look = CrowdId | 'nope' | 'star' | 'deaf';
const S = 'stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"';
export const MARKS: Record<Look, { col: string; svg: string }> = {
  fresh: { col: CROWDS.fresh.color, svg: '<path d="M12 4L2 9l10 5 10-5z" fill="#fff"/><path d="M6 12v4c3 3 9 3 12 0v-4l-6 3z" fill="#fff"/>' },
  sport: { col: CROWDS.sport.color, svg: '<path d="M13.5 2L5 13.5h6L10 22l9-12h-6z" fill="#fff"/>' },
  study: { col: CROWDS.study.color, svg: '<path d="M3 5c3-1 6-.5 8 1.5v13c-2-1.8-5-2.2-8-1.5zM21 5c-3-1-6-.5-8 1.5v13c2-1.8 5-2.2 8-1.5z" fill="#fff"/>' },
  deaf: { col: CROWDS.study.color, svg: `<path d="M5 14v-2a7 7 0 0114 0v2" ${S}/><rect x="3.5" y="12.5" width="4.5" height="7" rx="2" fill="#fff"/><rect x="16" y="12.5" width="4.5" height="7" rx="2" fill="#fff"/>` },
  nope: { col: '#d23a43', svg: '<path d="M7.5 7.5l9 9M16.5 7.5l-9 9" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/>' },
  star: { col: '#d99a14', svg: '<path d="M4 17l-1-9 5 4 4-7 4 7 5-4-1 9z" fill="#fff"/>' },
};
export const icon = (k: Look, em = 2.3, edge = '#f4f6f9') => `<div style="width:${em}em;height:${em}em;margin:0 auto;box-sizing:border-box;border-radius:${k === 'nope' ? '20%' : '50%'};background:${MARKS[k].col};border:.15em solid ${edge};display:grid;place-items:center;box-shadow:0 .2em .6em #0008;flex:none"><svg viewBox="0 0 24 24" width="68%" height="68%">${MARKS[k].svg}</svg></div>`;
