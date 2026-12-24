// The drawing of a Mosaic figure as inline SVG (markup), used by the game and by the example in its rules.
// The filling is a level, like water in a glass: empty, a third, two thirds, full. Shades of one ink (up to 3.13.0) had to be
// compared by eye, and two of them looked alike in small figures.
const up = -Math.PI / 2;
const polar = list => list.map(([r, a]) => [r * Math.cos(a), r * Math.sin(a)]);
// Six shapes of about the same area, inside a circle of radius 1: the corners and the shift down that centres them.
const cross = (a, b) => [[-a, -b], [a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]];
const SHAPES = [
  polar(Array.from({length: 48}, (_, i) => [.92, i * Math.PI / 24])),
  [[-.82, -.82], [.82, -.82], [.82, .82], [-.82, .82]],
  polar([0, 1, 2].map(i => [1.12, up + i * 2 * Math.PI / 3])).map(([x, y]) => [x, y + .14]),
  polar(Array.from({length: 10}, (_, i) => [i % 2 ? .5 : 1.14, up + i * Math.PI / 5])).map(([x, y]) => [x, y + .04]),
  cross(.34, .98),
  polar([[1.12, up], [.74, 0], [1.12, -up], [.74, Math.PI]]),
];
const PLACES = [[[50, 50]], [[29, 50], [71, 50]], [[50, 29], [28, 68], [72, 68]], [[30, 30], [70, 30], [30, 70], [70, 70]]];
const SPOTS = [[12, 12], [88, 12], [88, 88], [12, 88]];
const RADIUS = [14, 23, 33], SMALL = 17;

// The part of a polygon below the line y.
function below(points, y) {
  const out = [];
  points.forEach(([bx, by], i) => {
    const [ax, ay] = points[(i + points.length - 1) % points.length];
    if ((ay >= y) !== (by >= y)) out.push([ax + (bx - ax) * (y - ay) / (by - ay), y]);
    if (by >= y) out.push([bx, by]);
  });
  return out;
}
const path = (points, cls) => `<path class="${cls}" d="M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z"/>`;

function shapeSVG(shape, fill, x, y, r) {
  const points = SHAPES[shape].map(([dx, dy]) => [x + dx * r, y + dy * r]), ys = points.map(p => p[1]), top = Math.min(...ys), bottom = Math.max(...ys);
  return `${fill ? path(fill === 3 ? points : below(points, bottom - (bottom - top) * fill / 3), 'mo-ink') : ''}${path(points, 'mo-line')}`;
}

// small — the table counts figures, so one figure is drawn as small as four of them are.
export function figureSVG(f, small = false) {
  return `<svg class="mo-fig" viewBox="0 0 100 100" aria-hidden="true">${PLACES[f.count].map(([x, y]) => shapeSVG(f.shape, f.fill, x, y, small ? SMALL : RADIUS[f.size])).join('')}`
    + `${f.spot >= 0 ? `<circle class="mo-spot" cx="${SPOTS[f.spot][0]}" cy="${SPOTS[f.spot][1]}" r="8.5"/>` : ''}</svg>`;
}

// One attribute of a figure alone, for the explanation of a rule: a number, a corner of a card, a shape, a size, a filling.
export function traitSVG(attr, f, shape) {
  if (attr === 'count') return `<b>${f.count + 1}</b>`;
  const at = (s, fill, r) => `<svg class="mo-fig" viewBox="0 0 100 100" aria-hidden="true">${shapeSVG(s, fill, 50, 50, r)}</svg>`;
  if (attr === 'shape') return at(f.shape, 0, 40);
  if (attr === 'fill') return at(shape, f.fill, 42);
  if (attr === 'size') return at(shape, 0, [15, 28, 42][f.size]);
  const [x, y] = [[27, 27], [73, 27], [73, 73], [27, 73]][f.spot];
  return `<svg class="mo-fig" viewBox="0 0 100 100" aria-hidden="true"><rect class="mo-line is-card" x="6" y="6" width="88" height="88" rx="14"/><circle class="mo-spot" cx="${x}" cy="${y}" r="15"/></svg>`;
}
