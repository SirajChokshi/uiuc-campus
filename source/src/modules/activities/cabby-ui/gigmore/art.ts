import { svg } from '../kit/index.ts';

const HEART = 'M12 21s-9-5.6-9-12a5 5 0 019-3 5 5 0 019 3c0 6.4-9 12-9 12z';

function slip(x: number, y: number, turn: number, cls: string, tone: string) {
  return `<g transform="translate(${x} ${y}) rotate(${turn})" class="${cls}">
    <rect x="-70" y="-30" width="140" height="60" rx="14" class="gm-ui-a-card"/>
    <rect x="-58" y="-16" width="32" height="32" rx="9" class="${tone}"/>
    <rect x="-16" y="-11" width="52" height="8" rx="4" class="gm-ui-a-line"/>
    <rect x="-16" y="4" width="34" height="7" rx="3.5" class="gm-ui-a-line2"/>
  </g>`;
}

export function savedArt(): SVGSVGElement {
  return svg('0 0 240 170', `
    <circle cx="120" cy="86" r="74" class="gm-ui-a-halo"/>
    <circle cx="120" cy="86" r="52" class="gm-ui-a-halo"/>
    ${slip(112, 62, -9, 'gm-ui-a-back', 'gm-ui-a-blue')}
    ${slip(126, 112, 6, 'gm-ui-a-back', 'gm-ui-a-teal')}
    <g transform="translate(120 88) rotate(-2)">
      <rect x="-76" y="-33" width="152" height="66" rx="16" class="gm-ui-a-card gm-ui-a-front"/>
      <rect x="-63" y="-18" width="36" height="36" rx="10" class="gm-ui-a-brand"/>
      <path d="M-54 -4h18v13h-18zM-49 -4v-4h8v4M-54 2h18" class="gm-ui-a-stroke"/>
      <rect x="-17" y="-12" width="50" height="9" rx="4.5" class="gm-ui-a-line"/>
      <rect x="-17" y="5" width="32" height="8" rx="4" class="gm-ui-a-green"/>
    </g>
    <g transform="translate(186 58)">
      <circle r="21" class="gm-ui-a-badge"/>
      <path d="${HEART}" transform="translate(-12 -12.5)" class="gm-ui-a-heart"/>
    </g>
    <path d="M38 118l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" class="gm-ui-a-gold"/>
    <path d="M52 34l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" class="gm-ui-a-brand"/>
    <circle cx="204" cy="128" r="4" class="gm-ui-a-blue"/>
  `, 'gm-ui-art');
}

export function earnedArt(): SVGSVGElement {
  const coin = (x: number, y: number) => `<g transform="translate(${x} ${y})"><path d="M-22 0v8c0 5 10 9 22 9s22-4 22-9V0z" class="gm-ui-a-coin2"/><ellipse rx="22" ry="9" class="gm-ui-a-gold"/><ellipse rx="13" ry="4.5" class="gm-ui-a-coin3"/></g>`;
  return svg('0 0 240 170', `
    <circle cx="120" cy="86" r="74" class="gm-ui-a-halo"/>
    <circle cx="120" cy="86" r="52" class="gm-ui-a-halo"/>
    <g transform="translate(112 88) rotate(-4)">
      <rect x="-62" y="-44" width="124" height="88" rx="18" class="gm-ui-a-card gm-ui-a-front"/>
      <rect x="-46" y="-30" width="40" height="8" rx="4" class="gm-ui-a-line2"/>
      <rect x="-46" y="12" width="16" height="18" rx="5" class="gm-ui-a-soft"/>
      <rect x="-24" y="2" width="16" height="28" rx="5" class="gm-ui-a-soft"/>
      <rect x="-2" y="-8" width="16" height="38" rx="5" class="gm-ui-a-mid"/>
      <rect x="20" y="-22" width="16" height="52" rx="5" class="gm-ui-a-brand"/>
    </g>
    ${coin(178, 126)}${coin(178, 114)}${coin(178, 102)}
    <g transform="translate(62 48)"><circle r="18" class="gm-ui-a-badge"/><circle r="14" class="gm-ui-a-green"/>
      <path d="M4.5 -5.5c-1-1.6-2.6-2.2-4.5-2.2-2.8 0-4.6 1.5-4.6 3.6 0 5 9.4 2.8 9.4 8 0 2.3-2 3.8-4.8 3.8-2.2 0-4-.9-5-2.6M0 -10.5v21" class="gm-ui-a-stroke"/></g>
    <path d="M190 36l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" class="gm-ui-a-gold"/>
    <circle cx="44" cy="122" r="4" class="gm-ui-a-blue"/>
  `, 'gm-ui-art');
}
