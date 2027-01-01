
export function fileOf(url: unknown): string {
  if (typeof url !== 'string' || !url || url.startsWith('data:')) return '';
  if (url.startsWith('blob:')) return 'blob';
  const path = url.replace(/^[a-z][\w+.-]*:\/\/[^/?#]*/i, '').split(/[?#]/)[0];
  const last = path.slice(path.lastIndexOf('/') + 1);
  return /^[\w.-]+\.[a-z0-9]{1,8}$/i.test(last) ? last.slice(0, 80) : '';
}

export function ident(v: unknown, most = 80): string {
  if (typeof v !== 'string') return '';
  return v.slice(0, most * 2).replace(/[^\w .:>+$@,=-]+/g, '_').slice(0, most);
}

export function clean(v: unknown, most = 200): string {
  let s = String(v ?? '').slice(0, 2000);
  s = s.replace(/\b(?:data|blob):[^\s"'<>)]+/gi, (u) => (u[0].toLowerCase() === 'b' ? 'blob' : 'data'));
  s = s.replace(/\b[a-z][\w+.-]*:\/\/[^\s"'<>)\]]+/gi, (u) => {
    const at = /(:\d+){1,2}$/.exec(u)?.[0] ?? '';
    return (fileOf(at ? u.slice(0, -at.length) : u) || '[url]') + at;
  });
  s = s.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]');
  s = s.replace(/(^|[\s"'(=])(?:[a-z]:\\|~?\/)(?:[^\s"'()<>/\\]+[/\\])+[^\s"'()<>]*/gi, (m, lead: string) => lead + (fileOf(m.slice(lead.length).replace(/\\/g, '/')) || '[path]'));
  s = s.replace(/\?[^\s"'<>]*=[^\s"'<>]*/g, '');
  s = s.replace(/"[^"]*"(?:\.\.\.)? is not valid JSON/, '… is not valid JSON').replace(/Unexpected token .{1,3}, .*is not valid JSON/, 'Unexpected token, … is not valid JSON');
  s = s.replace(/\b(?:bearer|token|key|secret|password|auth)\s*[=:]\s*\S+/gi, '[secret]');
  s = s.replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[token]');
  return s.replace(/\s+/g, ' ').trim().slice(0, most);
}

export function frames(stack: unknown, most = 6): string[] {
  if (typeof stack !== 'string') return [];
  const out: string[] = [];
  for (const line of stack.slice(0, 6000).split('\n')) {
    if (out.length >= most) break;
    const l = line.trim();
    let fn = '', where = '';
    let m = /^at (?:(.*?) \()?(.+?:\d+:\d+)\)?$/.exec(l);
    if (m) { fn = m[1] ?? ''; where = m[2]; }
    else if ((m = /^([^@\s]*)@(.+?:\d+:\d+)$/.exec(l))) { fn = m[1]; where = m[2]; }
    else continue;
    const at = /:(\d+):(\d+)$/.exec(where)!;
    const file = fileOf(where.slice(0, at.index)) || '?';
    const tail = `@${file.slice(0, 40)}:${at[1]}:${at[2]}`;
    out.push(ident(fn.replace(/^async /, ''), Math.max(0, 80 - tail.length)) + tail);
  }
  return out;
}

export function agent(ua: string): { browser: string; os: string } {
  const pick = (re: RegExp, name: string) => { const m = re.exec(ua); return m ? `${name} ${m[1]}` : ''; };
  const browser = pick(/Edg(?:e|A|iOS)?\/(\d+)/, 'edge') || pick(/OPR\/(\d+)/, 'opera') || pick(/(?:Firefox|FxiOS)\/(\d+)/, 'firefox')
    || pick(/(?:HeadlessChrome|Chrome|CriOS)\/(\d+)/, 'chrome') || pick(/Version\/(\d+).*Safari/, 'safari');
  const os = /Android/.test(ua) ? 'android' : /iPhone|iPad|iPod/.test(ua) ? 'ios' : /CrOS/.test(ua) ? 'chromeos'
    : /Mac OS X|Macintosh/.test(ua) ? 'mac' : /Windows/.test(ua) ? 'windows' : /Linux|X11/.test(ua) ? 'linux' : '';
  return { browser, os };
}

export function gpuFamily(s: string): { vendor: string; arch: string } {
  const t = s.toLowerCase();
  const vendor = /swiftshader/.test(t) ? 'google' : /apple/.test(t) ? 'apple' : /nvidia|geforce|quadro/.test(t) ? 'nvidia' : /amd|radeon/.test(t) ? 'amd'
    : /intel/.test(t) ? 'intel' : /adreno|qualcomm/.test(t) ? 'qualcomm' : /mali/.test(t) ? 'arm' : '';
  const arch = /swiftshader/.test(t) ? 'swiftshader' : /llvmpipe/.test(t) ? 'llvmpipe' : (/apple m\d|rtx \d0|gtx \d|rx \d|iris xe|uhd|arc|adreno|mali/.exec(t)?.[0] ?? '').replace(/ /g, '-');
  return { vendor, arch };
}
