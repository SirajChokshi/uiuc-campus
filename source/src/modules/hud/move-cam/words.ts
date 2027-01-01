
export function plainWords(s: string): string[] | null {
  const out: string[] = [], n = s.length;
  let from = -1, held = '';
  for (let i = 0; i <= n; i++) {
    const c = i < n ? s.charCodeAt(i) : 32;
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) { if (from < 0) from = i; continue; }
    if (c === 39 || c === 46 || c === 96 || c === 0x2018 || c === 0x2019) {
      if (from >= 0) { held += s.slice(from, i); from = -1; }
      continue;
    }
    if (c > 127 && c !== 0xb7 && c !== 0x2013 && c !== 0x2014) return null;
    if (from >= 0) { out.push(held ? held + s.slice(from, i) : s.slice(from, i)); from = -1; held = ''; }
    else if (held) { out.push(held); held = ''; }
  }
  return out;
}

const DIRS: Record<string, string> = { North: 'N', South: 'S', East: 'E', West: 'W', Northeast: 'Ne', Northwest: 'Nw', Southeast: 'Se', Southwest: 'Sw' };

export function plainStreet(s: string, long: Record<string, string>): string | null {
  const n = s.length;
  if (!n) return s;
  let first = -1, last = -1, digits = 0, lead = true, inner = false;
  for (let i = 0; i < n; i++) {
    const c = s.charCodeAt(i);
    if (c === 32) {
      if (i === 0 || i === n - 1 || s.charCodeAt(i - 1) === 32) return null;
      if (first < 0) first = i;
      last = i; lead = false;
    } else if (c >= 48 && c <= 57) { if (lead) digits++; else inner = true; }
    else if (!((c >= 97 && c <= 122) || (c >= 65 && c <= 90))) return null;
  }
  if (first < 0) return s;
  let head = '', body = s;
  const at = digits ? first + 1 : 0;
  const end = s.indexOf(' ', at);
  if (end > 0) {
    const d = s.slice(at, end);
    if (Object.hasOwn(DIRS, d) && s.indexOf(' ', end + 1) > 0) { head = s.slice(0, at) + DIRS[d]; body = s.slice(end); }
  }
  if (inner && !head) return null;
  const tail = s.slice(last + 1);
  if (Object.hasOwn(long, tail)) body = body.slice(0, body.length - tail.length) + long[tail];
  return head + body;
}
