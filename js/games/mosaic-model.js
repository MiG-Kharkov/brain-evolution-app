// Mosaic (3.13.0): a 3 × 3 table of figures whose last cell is empty; the player finds the rules of the rows and picks
// the figure that fits. No original: designed for the training of this app (docs/games/mosaic.md), after the figure
// matrices of reasoning tests. Every puzzle is made by code: a few attributes of the figures follow a rule along the rows,
// the others stay the same everywhere.
//   one answer   a puzzle is dropped when ANY way to read the table that a person may think of (readings: along the rows,
//                down the columns, on the diagonals, also ways that are not rules of this game) gives another value of the
//                empty cell (tools/analysis/mosaic_fairness.mjs checks it by a list of its own). In 3.13.0 only the rules of the game were compared, and in 13 % of the tables a player could
//                find a fair rule of their own whose answer stood among the answers and counted as a mistake;
//   no leak      every attribute divides the answers evenly, so the right one does not stand out among them and the table
//                has to be read (the answers of older generators of such puzzles could be guessed without it).
// Attributes: shape, fill (0 empty, 1 a third, 2 two thirds, 3 full), count (0 … 3 = 1 … 4 figures), spot (the corner of
// the dot, clockwise from the upper left), size (0 small … 2 large). A figure is {shape, fill, count, spot, size}; spot −1 — no dot.
export const ATTRS = {shape: 6, fill: 4, count: 4, spot: 4, size: 3};
const CYCLIC = {spot: true};
const POINTED = [2, 3];   // a triangle or a star two thirds full looks full but for its tip: neither stands in a table of different fillings
// Rules of a row: up / down — one step more or less in every cell; three — the same three values in every row, in another
// order (not for the dot: a dot that jumps between three corners looks like a broken walk); same — one value in the whole
// row; sum — the first two cells together give the third (count only).
const KINDS = {shape: ['three', 'same'], fill: ['up', 'down', 'three', 'same'], count: ['up', 'down', 'three', 'same', 'sum'],
  spot: ['up', 'down', 'same'], size: ['up', 'down', 'three', 'same']};

const list = text => String(text ?? '').trim().split(/\s+/).filter(Boolean);

// Section mo_lev_N: one value for each puzzle (rules, options); kinds — the rules the level may use; first — the attributes
// of the first puzzle (Easy begins with the shape or the number: the plainest ones).
export function levelParams(level) {
  const at = (key, i) => { const v = list(level[key]).map(Number); return v[Math.min(i, v.length - 1)]; };
  const kinds = list(level.kinds);
  return list(level.rules).map((n, i) => ({rules: Number(n), options: at('options', i), kinds, attrs: !i && level.first ? list(level.first) : Object.keys(ATTRS)}));
}

const pick = (rand, n) => rand() % n;
function shuffled(rand, values) {
  const a = [...values];
  for (let i = a.length - 1; i > 0; i--) { const j = pick(rand, i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const range = n => Array.from({length: n}, (_, i) => i);
const wrap = (attr, v) => (CYCLIC[attr] ? (v + ATTRS[attr]) % ATTRS[attr] : v);
const fits = (attr, v) => v >= 0 && v < ATTRS[attr];

// The 3 × 3 values of one attribute under a rule; values — those it may take; shift — how a row of `three` is turned against the row above (1 or 2).
function grid(attr, kind, shift, rand, values) {
  const n = ATTRS[attr];
  if (kind === 'same') return shuffled(rand, values).slice(0, 3).map(v => [v, v, v]);
  if (kind === 'three') {
    const v = shuffled(rand, values).slice(0, 3);
    return range(3).map(r => range(3).map(c => v[(c + r * shift) % 3]));
  }
  if (kind === 'sum') {   // 1 + 1 = 2, 1 + 2 = 3, 2 + 1 = 3, 1 + 3, 2 + 2, 3 + 1 = 4; the rows differ
    const rows = [];
    for (let a = 0; a < n; a++) for (let b = 0; a + b + 1 < n; b++) rows.push([a, b, a + b + 1]);
    return shuffled(rand, rows).slice(0, 3);
  }
  const d = kind === 'up' ? 1 : -1;
  return range(3).map(() => {
    for (;;) { const a = pick(rand, n), row = [a, wrap(attr, a + d), wrap(attr, a + 2 * d)]; if (row.every(v => fits(attr, v))) return row; }
  });
}

// Every value of the empty cell that some reading of the table gives. m — the table by rows, then by columns: a reading
// has to hold in its first two lines and says what stands at the end of the third.
export function readings(attr, g, kind) {
  const n = ATTRS[attr], out = new Set(), count = attr === 'count', turn = CYCLIC[attr], down = range(3).map(r => range(3).map(c => g[c][r]));
  const add = v => { if (Number.isInteger(v) && fits(attr, wrap(attr, v))) out.add(wrap(attr, v)); };
  const ways = [(a, b) => b, a => a];
  if (attr !== 'shape') for (const d of [1, -1, 2, -2]) ways.push((a, b) => b + d, a => a + d);   // one or two more than the second, than the first
  if (attr !== 'shape' && !turn) ways.push(Math.max, Math.min);
  if (count) for (const f of [(a, b) => a + b, (a, b) => Math.abs(a - b), (a, b) => a * b, (a, b) => 2 * b, a => 2 * a, (a, b) => Math.max(a, b) + 1]) ways.push((a, b) => f(a + 1, b + 1) - 1);
  for (const m of [g, down]) {
    const [one, two, last] = m;
    if (one[2] === two[2]) add(one[2]);   // the third is always the same
    for (const f of ways) if ([one, two].every(row => wrap(attr, f(row[0], row[1])) === row[2])) add(f(last[0], last[1]));
    const left = [...one];   // the same values in another order
    if ([...one].sort().join() === [...two].sort().join() && [last[0], last[1]].every(v => { const i = left.indexOf(v); if (i >= 0) left.splice(i, 1); return i >= 0; })) add(left[0]);
    const total = row => row[0] + row[1] + row[2];
    if (count && total(one) === total(two)) add(total(one) - last[0] - last[1]);   // as many figures in every line
  }
  // Weaker hints, each of them only two cells that seem to go on: the diagonal to the empty cell (not for a sum: a third of its
  // few tables would be lost, and its rows leave no doubt), and the third column as steps.
  if (kind !== 'sum' && g[0][0] === g[1][1]) add(g[0][0]);
  if (attr !== 'shape' && !turn && Math.abs(g[1][2] - g[0][2]) === 1) add(2 * g[1][2] - g[0][2]);
  const seen = range(n).map(v => g.flat().slice(0, 8).filter(x => x === v).length).filter(Boolean);
  if (seen.length === 3 && Math.max(...seen) === 3 && Math.min(...seen) === 2) add(range(n).find(v => g.flat().slice(0, 8).filter(x => x === v).length === 2));   // every value three times
  return out;
}
// «Every star is full»: one attribute that follows another one in all the cells but not in the answer.
function misleading(a, b) {
  const x = a.flat(), y = b.flat(), pairs = new Map();
  for (let i = 0; i < 8; i++) { if (pairs.has(x[i]) && pairs.get(x[i]) !== y[i]) return false; pairs.set(x[i], y[i]); }
  return pairs.has(x[8]) && pairs.get(x[8]) !== y[8];
}

// A table of the rule that can be read in one way only. Drawn again for the same rule, so that the rules whose tables are
// often ambiguous (sum: 106 of 120) are met as often as the others.
function plain(attr, kind, shift, rand, able) {
  const end = 2 + pick(rand, 2);   // sum: three or four figures at the end, equally often (four of five tables end with four)
  for (let i = 0; i < 60; i++) {
    const g = grid(attr, kind, shift, rand, able), values = readings(attr, g, kind);
    if (values.size === 1 && values.has(g[2][2]) && (kind !== 'sum' || g[2][2] === end)) return g;
  }
  return null;
}

const byColumn = g => [0, 1, 2].every(c => g[0][c] === g[1][c] && g[1][c] === g[2][c]);
// Two attributes that change together in all nine cells are one rule for the eye, and the number above the table says two.
function together(a, b) {
  const x = a.flat(), y = b.flat();
  return x.every((v, i) => x.every((w, j) => (v === w) === (y[i] === y[j])));
}

function draw(spec, rand) {
  // count and size are not used together: four figures of three sizes do not fit a cell of a phone
  const other = {count: 'size', size: 'count'}, pool = shuffled(rand, spec.attrs).filter((a, i, all) => !all.slice(0, i).includes(other[a]));
  const attrs = pool.slice(0, spec.rules), rules = [], grids = {};
  const able = attr => range(ATTRS[attr]).filter(v => attr !== 'shape' || !POINTED.includes(v) || !attrs.includes('fill'));
  const shifts = shuffled(rand, [1, 2]);
  for (const attr of attrs) {
    const kinds = KINDS[attr].filter(kind => spec.kinds.includes({up: 'step', down: 'step'}[kind] || kind)
      && !(kind === 'three' && !shifts.length));   // a third set of three would repeat the order of another one
    if (!kinds.length) return null;
    const kind = kinds[pick(rand, kinds.length)], g = plain(attr, kind, kind === 'three' ? shifts.shift() : 0, rand, able(attr));
    if (!g) return null;
    grids[attr] = g; rules.push({attr, kind});
  }
  const all = Object.values(grids);
  if (all.some(a => all.some(b => a !== b && (together(a, b) || misleading(a, b))))) return null;
  if (spec.rules === 1 && byColumn(all[0])) return null;   // three equal rows: nothing to find, the answer is the cell above
  if (spec.rules === 1 && spec.options > ATTRS[attrs[0]]) return null;   // one rule: the answers are values of its attribute
  const shapes = able('shape'), base = {shape: shapes[pick(rand, shapes.length)], fill: [0, 1, 3][pick(rand, 3)], count: 0, spot: -1, size: grids.count ? 1 : 2};
  const cells = range(9).map(i => Object.fromEntries(Object.keys(ATTRS).map(a => [a, grids[a] ? grids[a][Math.floor(i / 3)][i % 3] : base[a]])));
  const choice = answers(cells[8], rules, grids, spec, rand, able);
  return choice && {cells, rules, ...choice};
}

// The answers: every rule's attribute takes two values, or four when there are fewer rules than halvings, each value in
// the same number of answers. The wrong values come first from the table, then from the rest.
// A filling that is «more every time» but skips a step is not offered: who read the rule loosely would find two answers.
function answers(right, rules, grids, spec, rand, able) {
  const loose = ({attr, kind}, v) => attr === 'fill' && ((kind === 'up' && v > right.fill) || (kind === 'down' && v < right.fill));
  const parts = rules.map(() => 1), order = [...rules.keys()].sort((a, b) => ATTRS[rules[b].attr] - ATTRS[rules[a].attr]);
  for (let i = 0; i < Math.log2(spec.options); i++) parts[order[i % order.length]] *= 2;
  let options = [right];
  for (const [i, rule] of rules.entries()) {
    const {attr} = rule, seen = shuffled(rand, new Set(grids[attr].flat())), rest = shuffled(rand, able(attr).filter(v => !seen.includes(v)));
    const wrong = [...seen, ...rest].filter(v => v !== right[attr] && !loose(rule, v)).slice(0, parts[i] - 1);
    if (wrong.length < parts[i] - 1) return null;
    options = [right[attr], ...wrong].flatMap(v => options.map(o => ({...o, [attr]: v})));
  }
  options = shuffled(rand, options);
  return {options, answer: options.findIndex(o => same(o, right))};
}
export const same = (a, b) => Object.keys(ATTRS).every(k => a[k] === b[k]);

// One puzzle: {cells: 9 figures (the last one is the answer), rules: [{attr, kind}], options, answer}.
export function createPuzzle(spec, rand) {
  for (;;) { const puzzle = draw(spec, rand); if (puzzle) return puzzle; }
}

// Prices (section mo_results, one value for each level): right, wrong, a second of thinking.
export function prices(section, diff) {
  const at = key => Number(list(section[key])[Math.min(diff, 2)]);
  return {right: at('right'), wrong: at('wrong'), second: at('second')};
}
export const totalScore = (right, wrong, seconds, p) => Math.max(0, right * p.right + wrong * p.wrong + seconds * p.second);
