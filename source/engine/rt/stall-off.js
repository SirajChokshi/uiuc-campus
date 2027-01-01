



const names = (s) => String(s ?? '').split(/[+.,\s]+/).filter(Boolean);

const RESTING = {
  'gc-ishade': (Q) => Q.has('ishade') && !['', '0', 'off'].includes(Q.get('ishade')),
};

export function restSavings(Q) {
  const off = names(Q.get('off')), on = names(Q.get('on'));
  const more = Object.keys(RESTING).filter((k) => !off.includes(k) && !on.includes(k) && !RESTING[k](Q));
  if (more.length) Q.set('off', [...off, ...more].join(','));
  return Q;
}
