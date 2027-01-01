import type { Incident, Kind, Snapshot } from './record.ts';

export const TITLES: Record<Kind, string> = { hang: 'Game froze', died: 'Session ended unexpectedly', stall: 'Long stall', 'gpu-lost': 'Graphics device lost' };

export const span = (s: number) => (s < 60 ? `${Math.round(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, '0')}s` : `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`);
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const join = (...a: (string | number | false | null | undefined)[]) => a.filter((x) => x !== '' && x !== false && x != null).join(' · ');

export function headline(i: Incident) {
  return join(TITLES[i.kind] ?? i.kind, i.stalledMs !== null && `${i.kind === 'hang' ? 'over ' : ''}${secs(i.stalledMs)}`, `after ${span(i.sessionS)}`);
}

export function describe(s: Snapshot): [string, string][] {
  const e = s.env, a = s.activity.at(-1), m = s.mem, out: [string, string][] = [];
  out.push(['Build', join(e.build || 'unstamped', e.quality, e.backend, [e.gpuVendor, e.gpuArch].filter(Boolean).join(' '))]);
  out.push(['Device', join(e.browser, e.os, e.canvas[0] > 0 && `${e.canvas[0]}×${e.canvas[1]} @${e.dpr}x`, e.cores && `${e.cores} cores`)]);
  if (a) {
    out.push(['Activity', join(a.phase !== 'play' && a.phase, a.vehicle ? `${a.mode} ${a.vehicle}` : a.mode, a.phase !== 'boot' && `${a.speed} m/s`, a.pos && `at ${a.pos[0]}, ${a.pos[1]}`, a.indoors && 'indoors')]);
    if (a.phase !== 'boot') out.push(['World', join(a.hour !== null && `${String(Math.floor(a.hour)).padStart(2, '0')}:${String(Math.round((a.hour % 1) * 60) % 60).padStart(2, '0')}`, a.weather, a.wanted > 0 && `wanted ${a.wanted}`, a.mission && `mission ${a.mission}`, a.fps !== null && `${a.fps} fps`)]);
  }
  out.push(['Memory', join(m.heapMB !== null && `heap ${m.heapMB} MB`, m.heapPeakMB !== null && m.heapPeakMB !== m.heapMB && `peak ${m.heapPeakMB} MB`, m.gpuMB !== null && `GPU ${m.gpuMB} MB`, m.pipelines !== null && `${m.pipelines} pipelines`)]);
  if (s.audio) out.push(['Audio', join(s.audio.state || 'not started', s.audio.voices !== null && `${s.audio.voices} voices`, !!s.audio.errors && `${s.audio.errors} errors`)]);
  if (s.gpu.lost || s.gpu.errors) out.push(['GPU', join(s.gpu.lost && `${s.gpu.lost.reason}: ${s.gpu.lost.msg}`, s.gpu.errors > 0 && `${s.gpu.errors} errors`)]);
  if (s.events.length) out.push(['Events', s.events.slice(-8).map((v) => [`${span(v.t)} ${v.e}`, v.k, v.n, v.c && `×${v.c}`].filter((x) => x !== undefined).join(' ')).join('\n')]);
  if (s.frames.length) out.push(['Slow frames', s.frames.slice(-4).map((f) => {
    const w = f.scripts[0];
    return join(`${span(f.t)} ${secs(f.ms)}`, f.module && (f.moduleMs ? `${f.module} ${secs(f.moduleMs)}` : f.module), !f.drawn && 'not drawn', w && `${w.fn || w.invoker || 'script'}${w.file ? ` in ${w.file}${w.pos !== null ? `:${w.pos}` : ''}` : ''}`);
  }).join('\n')]);
  if (s.errors.length) out.push(['Errors', [...s.errors].sort((x, y) => y.last - x.last).slice(0, 5).map((x) => `${x.count > 1 ? `×${x.count} ` : ''}${x.msg}${x.stack[0] ? `\n   ${x.stack[0]}` : ''}`).join('\n') + (s.errors.length + s.errorsDropped > 5 ? `\n+${s.errors.length + s.errorsDropped - 5} more` : '')]);
  return out.filter(([, v]) => v);
}
