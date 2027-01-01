export const COMPANY = 'gc-company';

const WHOLE = 'white-space:normal;overflow:visible;text-overflow:clip;-webkit-line-clamp:unset;line-clamp:unset;max-height:none;height:auto;min-width:0;overflow-wrap:anywhere';
const BLOCK = `display:block;${WHOLE}`;

export const CSS = `
.${COMPANY}{display:flex;align-items:flex-start;gap:0.45em;margin-top:0.4em;font-weight:600;line-height:1.3;${WHOLE}}
.${COMPANY}[hidden]{display:none!important}
.${COMPANY} > svg{flex:none;width:1.05em;height:1.05em;margin-top:0.12em;fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
.${COMPANY} > span{${BLOCK};white-space:pre-line;flex:1 1 auto;text-wrap:pretty}
.gc-tl > .gc-obj{flex:none;max-width:100%;${WHOLE}}
.gc-tl > .gc-obj[hidden]{display:none!important}
.gc-obj > .gc-eyebrow{${WHOLE};display:flex;align-items:flex-start}
.gc-obj > .gc-eyebrow:not(:empty)::before{margin-top:0.36em}
.gc-obj > .gc-obj-text{${BLOCK}}
.gc-obj > .gc-obj-meta{${WHOLE};flex-wrap:wrap;row-gap:0.25em}
.gc-obj > .gc-obj-meta > span{${WHOLE};max-width:100%}
.gc-obj > .gc-obj-meta > .gc-obj-dist,.gc-obj > .gc-obj-meta > .gc-obj-time{white-space:nowrap;flex:none}
.gc-obj > .gc-obj-meta > .gc-obj-time{overflow:visible}
.gc-obj > .${COMPANY}{font-size:1.05em;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,0.6)}
.gc-obj > .${COMPANY} > svg{color:color-mix(in srgb,var(--c,var(--gold)) 80%,#fff)}
.gc-obj > .${COMPANY} > span{color:color-mix(in srgb,var(--c,var(--gold)) 25%,#fff)}
.gc-current > *,.gc-run > *,.activities-run > *,.activities-readout > *,.activities-run .activities-main > *{${WHOLE}}
.gc-run > .gc-eyebrow,.gc-run > .gc-run-title,.gc .gc-run > p,.gc-run > .gc-run-facts,.gc-current > p{${BLOCK}}
.gc-current > .${COMPANY},.gc-run > .${COMPANY}{margin-top:4px;font-size:14px;color:#fff}
.gc-current > .${COMPANY}{margin-top:0}
.gc-current > .${COMPANY} > svg,.gc-run > .${COMPANY} > svg{color:var(--c,var(--gold))}
.gc-map-company{flex:none;margin:0 10px 8px}
.gc-bigmap:is(.searching,.typing) > .gc-maplayout .gc-map-company{display:none}
.gc-map-company > .gc-eyebrow{${BLOCK}}
.gc-map-company > p{${BLOCK}}
.gc .gc-plan-goal{flex:none;${WHOLE}}
.gc .gc-plan-goal .gc-row-label,.gc .gc-plan-goal .gc-row-detail{${BLOCK}}
.gc-plan-goal .${COMPANY}{margin-top:2px;font-size:13px;color:#fff}
.gc-plan-goal .${COMPANY} > svg{color:var(--c,var(--gold))}
.activities-goal,.activities-runtitle,.activities-prog,.activities-readout .activities-fig{${BLOCK}}
.activities-readout > .${COMPANY}{margin-top:8px;font-size:15px;color:var(--ph-label,inherit)}
.activities-readout > .${COMPANY} > svg{color:var(--a,currentColor)}
.activities-widget.gc-whole > .activities-wbody{height:auto;min-height:100%;padding:10px 14px}
.activities-widget.gc-whole .activities-wbody > *{flex:none}
.activities-widget.gc-whole :is(.activities-wtop,.activities-wtitle,.activities-wmeta){${BLOCK};max-width:100%}
.activities-widget.gc-whole .${COMPANY}{margin-top:0;font-size:13.5px;color:#fff}
.maps-active.gc-whole :is(.maps-row-title,.maps-row-sub){${BLOCK}}
.maps-active.gc-whole .${COMPANY}{margin-top:3px;font-size:13.5px;color:var(--ph-label,inherit)}
.ph-sb-card.gc-whole :is(.ph-sb-title,.ph-sb-detail),.ph-livecard[data-key="l:settings.objective"] :is(.nt-live-title,.nt-live-detail){${BLOCK};white-space:pre-line}
`;

export function installStyle() {
  if (typeof document === 'undefined' || document.getElementById('casey-objective')) return;
  const st = document.createElement('style');
  st.id = 'casey-objective';
  st.textContent = CSS;
  document.head.append(st);
}
