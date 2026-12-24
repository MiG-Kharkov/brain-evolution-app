// Shared view pieces: progress ring, steps, bar, game icon, rank track, history chart.
import { h, svg, fmt } from '../core/dom.js';
import { gameGlyph, GAME_COLOR } from '../core/icons.js';

export function ring(done, total, label = '', sub = '') {
  const r = 32, c = 2 * Math.PI * r, share = total ? Math.min(1, done / total) : 0;
  return h('div', {class: 'ring', role: 'img', 'aria-label': `${done} / ${total}`},
    svg('svg', {viewBox: '0 0 76 76'},
      svg('circle', {class: 'ring-track', cx: 38, cy: 38, r, fill: 'none', 'stroke-width': 7}),
      svg('circle', {class: 'ring-fill', cx: 38, cy: 38, r, fill: 'none', 'stroke-width': 7, 'stroke-dasharray': c, 'stroke-dashoffset': c * (1 - share)})),
    h('div', {class: 'ring-label'}, label || `${done}/${total}`, sub ? h('small', null, sub) : null));
}

export const steps = (on, total, cls = '') => h('div', {class: `steps ${cls}`.trim(), role: 'img', 'aria-label': `${on} / ${total}`},
  Array.from({length: Math.max(1, total)}, (_, i) => h('i', {class: i < on ? 'on' : ''})));

export const bar = (share, cls = '') => h('div', {class: `bar ${cls}`}, h('i', {style: {width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`}}));

export const gameIcon = (id, size = '') => h('span', {class: `game-icon ${size}`, style: {'--c': GAME_COLOR[id] || 'var(--accent)'}}, gameGlyph(id));

export function evoTrack(rank) {
  const parts = [];
  for (let r = 1; r <= 7; r++) {
    if (r > 1) parts.push(h('i', {class: r <= rank ? 'on' : ''}));
    parts.push(h('b', {class: r < rank ? 'on' : r === rank ? 'cur' : ''}));
  }
  return h('div', {class: 'evo', role: 'img', 'aria-label': `${rank} / 7`}, parts);
}

// History line chart on a fixed scale. points: [{label, value}]; bands: [{from, to}] shaded alternately.
// range: optional [{value, low, high}] per point — the rolling index with its ± band, drawn under the points;
// dotsOnly: the points are not joined (the index line carries the trend); area: false — no fill under the line
// (a scale that does not start at zero). The left margin follows the widest label of the scale («1 150»).
// By time (3.12.19): a point with `at` (0…1) stands at that share of the width, not at its number, and a point
// with `gap` starts a new piece of the line (no training for days); xTicks [{at, label}] are the date labels, in
// place of the first and the last label; dots: 'last' draws only the last point (a long series of dots on a line
// reads as a dotted line). target — a dashed line at that value (the threshold of a level).
// A tap or a drag shows the date and the value of the nearest point (3.12.23): a value lived only in the title of its
// dot, which a phone never shows, and a long series has no dots. `tip` of a point replaces its «value».
export function lineChart(points, {min = 0, max = null, bands = [], height = 150, ticks = null, format = v => fmt(v), range = null, dotsOnly = false, area = true, xTicks = null, dots = 'all', target = null} = {}) {
  const values = points.map(p => p.value);
  const hi = max ?? Math.max(10, ...values) * 1.1;
  const marks = ticks || [min, (min + hi) / 2, hi];
  // One unit of the drawing is about one pixel on a phone, so the labels keep their size on a narrow one (3.12.23: 8.5 px
  // at 320, when the drawing was always 340 wide).
  const W = Math.max(240, Math.min(340, (globalThis.innerWidth || 390) - 64)), H = height, m = {l: Math.max(34, 10 + Math.ceil(6.3 * Math.max(...marks.map(v => format(v).length)))), r: 10, t: 10, b: 22};
  const at = share => m.l + share * (W - m.l - m.r);
  const x = i => (Number.isFinite(points[i]?.at) ? at(points[i].at) : m.l + (points.length < 2 ? (W - m.l - m.r) / 2 : i * (W - m.l - m.r) / (points.length - 1)));
  const y = v => H - m.b - (v - min) / (hi - min) * (H - m.t - m.b);
  const el = svg('svg', {viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': points.map(p => `${p.label}: ${format(p.value)}`).join(', ')});
  bands.forEach((b, i) => { if (i % 2 && b.to > min && b.from < hi) el.append(svg('rect', {class: 'band', x: m.l, width: W - m.l - m.r, y: y(Math.min(hi, b.to)), height: Math.max(0, y(Math.max(min, b.from)) - y(Math.min(hi, b.to)))})); });
  for (const v of marks) {
    el.append(svg('line', {class: 'grid-line', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v)}));
    el.append(svg('text', {x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end'}, format(v)));
  }
  if (target !== null && target > min && target < hi) el.append(svg('line', {class: 'target-line', x1: m.l, x2: W - m.r, y1: y(target), y2: y(target)}));
  if (range && range.length === points.length && points.length > 1) {
    const up = range.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(Math.min(hi, r.high)).toFixed(1)}`).join(' ');
    const down = range.map((r, i) => `L${x(i).toFixed(1)},${y(Math.max(min, r.low)).toFixed(1)}`).reverse().join(' ');
    el.append(svg('path', {class: 'range', d: `${up} ${down} Z`}));
    el.append(svg('path', {class: 'index-line', d: range.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(r.value).toFixed(1)}`).join(' ')}));
  }
  if (points.length) {
    const d = points.map((p, i) => `${i && !p.gap ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
    if (!dotsOnly) {
      if (area) {   // the fill under each piece of the line, none under a break
        const pieces = [];
        points.forEach((p, i) => { if (!i || p.gap) pieces.push([]); pieces.at(-1).push(i); });
        for (const piece of pieces) {
          const top = piece.map((i, k) => `${k ? 'L' : 'M'}${x(i).toFixed(1)},${y(points[i].value).toFixed(1)}`).join(' ');
          el.append(svg('path', {class: 'area', d: `${top} L${x(piece.at(-1)).toFixed(1)},${y(min)} L${x(piece[0]).toFixed(1)},${y(min)} Z`}));
        }
      }
      el.append(svg('path', {class: 'line', d}));
    }
    // A point alone between two breaks has no line: it keeps its dot.
    const alone = i => (i === 0 || points[i].gap) && (i === points.length - 1 || points[i + 1].gap);
    points.forEach((p, i) => { if (dots === 'all' || i === points.length - 1 || (!dotsOnly && alone(i))) el.append(svg('circle', {class: 'dot', cx: x(i), cy: y(p.value), r: i === points.length - 1 ? 5 : 3.5}, svg('title', null, `${p.label}: ${format(p.value)}`))); });
    if (xTicks) {
      xTicks.forEach(tick => el.append(svg('text', {x: at(tick.at), y: H - 4, 'text-anchor': tick.at <= 0 ? 'start' : tick.at >= 1 ? 'end' : 'middle'}, tick.label)));
    } else {
      const first = points[0], last = points[points.length - 1];
      el.append(svg('text', {x: x(0), y: H - 4, 'text-anchor': points.length < 2 ? 'middle' : 'start'}, first.label));
      if (points.length > 1) el.append(svg('text', {x: x(points.length - 1), y: H - 4, 'text-anchor': 'end'}, last.label));
    }
    if (points.length > 1) pickPoint(el, points, {x, y, W, top: m.t, bottom: H - m.b, format});
  }
  return h('div', {class: 'chart'}, el);
}

// The nearest point to the finger or the mouse: a thin line, its dot, and «date · value» above it. A finger leaves it on
// the chart, the mouse takes it away. The page still scrolls up and down over a chart (touch-action: pan-y in app.css).
function pickPoint(el, points, {x, y, W, top, bottom, format}) {
  const line = svg('line', {class: 'pick-line', y1: top, y2: bottom}), dot = svg('circle', {class: 'dot', r: 5});
  const box = svg('rect', {class: 'pick-box', y: top - 9, height: 18, rx: 6}), text = svg('text', {class: 'pick-text', y: top + 4, 'text-anchor': 'middle'});
  const group = svg('g', {class: 'pick', 'aria-hidden': 'true'}, line, dot, box, text);
  const show = event => {
    const box0 = el.getBoundingClientRect(), px = (event.clientX - box0.left) * W / (box0.width || 1);
    let near = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(near) - px)) near = i; });
    const p = points[near], cx = x(near);
    if (!group.parentNode) el.append(group);
    text.textContent = `${p.label} · ${p.tip ?? format(p.value)}`;
    const half = text.getComputedTextLength() / 2 + 7, mid = Math.max(half, Math.min(W - half, cx));
    for (const [node, attrs] of [[line, {x1: cx, x2: cx}], [dot, {cx, cy: y(p.value)}], [text, {x: mid}], [box, {x: mid - half, width: half * 2}]])
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  };
  el.addEventListener('pointerdown', show);
  el.addEventListener('pointermove', event => { if (event.pointerType === 'mouse' || event.buttons) show(event); });
  el.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') group.remove(); });
}

// Three or four ticks in a round step that hold the values with some room: the smallest such step. `span` — the least
// distance between the ends of the scale.
export function roundScale(low, high, span = 0) {
  const pad = Math.max(5, (high - low) * 0.1);
  for (const step of [5, 10, 20, 25, 50, 100, 200, 250, 300, 400, 500, 1000, 2000, 2500, 5000, 10000, 20000]) {
    const min = Math.max(0, Math.floor((low - pad) / step) * step);
    for (const parts of [2, 3]) if (parts * step >= span && min + parts * step >= high + pad) return {min, max: min + parts * step, ticks: Array.from({length: parts + 1}, (_, i) => min + i * step)};
  }
  return {min: 0, max: high, ticks: [0, high / 2, high]};
}

// A small trend line without axes (values on a fixed scale), the last point marked.
export function sparkline(values, {min = 0, max = 100, width = 96, height = 28} = {}) {
  const el = svg('svg', {class: 'spark', viewBox: `0 0 ${width} ${height}`, width, height, 'aria-hidden': 'true'});
  if (!values.length) return el;
  const x = i => (values.length < 2 ? width / 2 : 3 + i * (width - 6) / (values.length - 1));
  const y = v => height - 3 - (Math.max(min, Math.min(max, v)) - min) / (max - min || 1) * (height - 6);
  if (values.length > 1) el.append(svg('path', {d: values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}));
  el.append(svg('circle', {cx: x(values.length - 1), cy: y(values.at(-1)), r: 3}));
  return el;
}

// Where the Brain Mark lies on 0–100: the ± band and the value.
export function rangeBar(value, low, high) {
  const pct = v => `${Math.max(0, Math.min(100, v))}%`;
  return h('div', {class: 'bm-range', role: 'img', 'aria-label': `${Math.round(low)}–${Math.round(high)}`},
    h('span', {class: 'bm-band', style: {left: pct(low), width: pct(high - low)}}),
    h('span', {class: 'bm-dot', style: {left: pct(value)}}));
}
