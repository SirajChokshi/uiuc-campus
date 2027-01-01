
const NUM = /(?<![\w.])\d+(?:\.\d+)?(?:e-?\d+)?/g;
const bare = (t) => t.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(NUM, (n) => `\u0001${n}\u0002`).replace(/[\s()]/g, '');
const made = new Map();

export function numbers(text, like) {
  if (!text) return null;
  let re = made.get(like);
  if (!re) {
    const parts = bare(like).split(/\u0001[^\u0002]*\u0002/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    made.set(like, (re = new RegExp(`^${parts.join('\u0001([^\u0002]*)\u0002')}$`)));
  }
  const m = re.exec(bare(text));
  return m && m.slice(1);
}

export const same = (text, like) => !!text && bare(text) === bare(like);

export function unwrap(e) {
  e = e.trim();
  while (e.startsWith('(') && e.endsWith(')')) {
    let d = 0, i = 0;
    for (; i < e.length; i++) { if (e[i] === '(') d++; else if (e[i] === ')' && !--d) break; }
    if (i < e.length - 1) break;
    e = e.slice(1, -1).trim();
  }
  return e;
}

export const names = (e) => [...new Set(e.replace(/(?<![\w.])\d[\w.]*/g, ' ').replace(/\.\s*\w+/g, '').match(/[A-Za-z_]\w*/g) ?? [])];

export function pick(text, like) {
  if (!text) return null;
  const keys = [];
  const plain = like.replace(/\{(\w+)\}/g, (_, k) => { keys.push(k); return '\u0003'; });
  const got = numbers(text, plain.replaceAll('\u0003', '7.77'));
  if (!got) return null;
  const want = bare(plain.replaceAll('\u0003', '7.77')).match(/\u0001([^\u0002]*)\u0002/g).map((x) => x.slice(1, -1));
  const out = {}; let k = 0;
  for (let i = 0; i < got.length; i++) {
    if (want[i] === '7.77') { const n = keys[k++]; if (n in out && out[n] !== got[i]) return null; out[n] = got[i]; } else if (want[i] !== got[i]) return null;
  }
  return out;
}
