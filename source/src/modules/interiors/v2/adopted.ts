



export const ADOPTED: Record<string, string[]> = {
  'tpl-civic': ['*'],
  'tpl-academic': ['group:library', 'group:study', 'group:computers', 'group:lab'],
  'tpl-e': ['group:break_room', 'group:trade_kitchen'],
  'tpl-shops': ['shop', 'salon'],
  'tpl-f': ['group:worship'],
  'tpl-shared': ['group:corridor', 'group:lounge'],
  'tpl-b': ['lobby'],
  'tpl-c': [],
  'tpl-leisure': ['group:ballroom', 'group:halls'],
  'tpl-fixtures': ['*'],
  'tpl-home': ['group:bedroom', 'group:kitchen', 'group:bathroom'],
  'tpl-d': ['dorm', 'open_office'],
};

export const SHARED: Record<string, boolean> = {
  'cut4-light': false,
  'cut4-windows': false,
  'cut4-surfaces': true,
  surfaces: true,
  finishfix: true,
  swap: true,
  stock: true,
  glow: false,
  ruleliving: true,
  ruleoffice: true,
  rulescale: true,
  rulehalls: true,
  ruleworkshop: true,
  diningscale: true,
  rulesparse: false,
  'rule-openings': false,
};
