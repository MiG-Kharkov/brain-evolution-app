// Tracking (3.13.0): a few of the identical balls light up, then all of them move; the player points at the ones that
// lit up. No original: designed for the training of this app (docs/games/tracking.md). The rules of the motion:
// every ball keeps the speed of the round and turns a little by itself; balls push each other off before they touch, so
// a marked ball is never hidden by another and can always be followed. The motion runs in fixed steps, so the model
// can play a round to its end before it is shown: a round whose balls would stop side by side is dealt again.
export const FIELD = {w: 300, h: 320};   // units of the field; the screen scales them
export const STEP = 1 / 120;             // seconds of one step of the motion
const GAP = 4;                           // free space kept between two balls while they move
const START_GAP = 12, END_GAP = 9;       // … when a round is dealt, and when it stops (a tap must not hit two balls)
const TURN_EVERY = 72, TURN_MAX = 1.5;   // every 0.6 s a ball takes a new turn, up to 1.5 radians a second
const EXTRA = 240;                       // up to 2 s more until the balls stand apart

const list = text => String(text ?? '').trim().split(/\s+/).filter(Boolean).map(Number);

// Section tr_lev_N: one value for each round.
export function levelParams(level) {
  const targets = list(level.targets), at = (key, i) => { const v = list(level[key]); return v[Math.min(i, v.length - 1)]; };
  return targets.map((n, i) => ({targets: n, balls: at('balls', i), speed: at('speed', i), seconds: at('seconds', i), radius: at('radius', i)}));
}

// `rand` returns integers 0 … 2^31 − 1 (original.js createRandom).
export function createRound(spec, rand) {
  const real = () => rand() / 0x7fffffff;
  let best = null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const round = deal(spec, real);
    if (!round) continue;
    const end = {balls: round.balls.map(b => ({...b})), step: 0}, min = Math.round(spec.seconds / STEP);
    let gap = 0;
    while (end.step < min + EXTRA) {
      advance(round, end);
      if (end.step >= min && (gap = smallestGap(end.balls, spec.radius)) >= END_GAP) break;
    }
    round.steps = end.step;
    if (gap >= END_GAP) return round;
    if (!best || gap > best.gap) best = {gap, round};
  }
  return best.round;
}

function deal(spec, real) {
  const r = spec.radius, balls = [];
  for (let guard = 0; balls.length < spec.balls && guard < 4000; guard++) {
    const x = r + real() * (FIELD.w - 2 * r), y = r + real() * (FIELD.h - 2 * r);
    if (balls.every(b => Math.hypot(b.x - x, b.y - y) >= 2 * r + START_GAP)) balls.push({x, y, a: real() * 2 * Math.PI});
  }
  if (balls.length < spec.balls) return null;
  const turns = Math.ceil((spec.seconds / STEP + EXTRA) / TURN_EVERY) + 1;
  // The places are random, so the marked balls are simply the first ones.
  return {spec, balls, targets: new Set(Array.from({length: spec.targets}, (_, i) => i)),
    turns: balls.map(() => Array.from({length: turns}, () => (real() * 2 - 1) * TURN_MAX)), steps: 0};
}

// The motion of a round from its start: {balls, step}.
export const startMotion = round => ({balls: round.balls.map(b => ({...b})), step: 0});

// One step of the motion. `state.balls` — {x, y, a}: the place and the direction.
export function advance(round, state) {
  const {speed, radius: r} = round.spec, balls = state.balls, d = speed * STEP, near = 2 * r + GAP;
  const turn = Math.floor(state.step / TURN_EVERY);
  balls.forEach((b, i) => {
    b.a += round.turns[i][turn] * STEP;
    b.x += Math.cos(b.a) * d; b.y += Math.sin(b.a) * d;
    if (b.x < r) { b.x = r; if (Math.cos(b.a) < 0) b.a = Math.PI - b.a; }
    if (b.x > FIELD.w - r) { b.x = FIELD.w - r; if (Math.cos(b.a) > 0) b.a = Math.PI - b.a; }
    if (b.y < r) { b.y = r; if (Math.sin(b.a) < 0) b.a = -b.a; }
    if (b.y > FIELD.h - r) { b.y = FIELD.h - r; if (Math.sin(b.a) > 0) b.a = -b.a; }
  });
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const p = balls[i], q = balls[j], dx = q.x - p.x, dy = q.y - p.y, dist = Math.hypot(dx, dy);
    if (dist >= near || dist === 0) continue;
    const nx = dx / dist, ny = dy / dist, push = (near - dist) / 2;
    p.x -= nx * push; p.y -= ny * push; q.x += nx * push; q.y += ny * push;
    // equal balls: the parts of the speed along the line between them change places
    let pvx = Math.cos(p.a), pvy = Math.sin(p.a), qvx = Math.cos(q.a), qvy = Math.sin(q.a);
    const k = (pvx - qvx) * nx + (pvy - qvy) * ny;
    if (k > 0) {
      pvx -= k * nx; pvy -= k * ny; qvx += k * nx; qvy += k * ny;
      if (Math.hypot(pvx, pvy) > 1e-6) p.a = Math.atan2(pvy, pvx);
      if (Math.hypot(qvx, qvy) > 1e-6) q.a = Math.atan2(qvy, qvx);
    }
  }
  // the push may have moved a ball over the edge
  for (const b of balls) { b.x = Math.min(FIELD.w - r, Math.max(r, b.x)); b.y = Math.min(FIELD.h - r, Math.max(r, b.y)); }
  state.step++;
}

export function smallestGap(balls, r) {
  let min = Infinity;
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) min = Math.min(min, Math.hypot(balls[i].x - balls[j].x, balls[i].y - balls[j].y) - 2 * r);
  return min;
}

// The ball a tap at (x, y) means: the nearest one, no farther from its centre than 1.7 radii.
export function ballAt(balls, r, x, y) {
  let best = -1, dist = r * 1.7;
  balls.forEach((b, i) => { const d = Math.hypot(b.x - x, b.y - y); if (d <= dist) { dist = d; best = i; } });
  return best;
}

// Prices (section tr_results, one value for each level).
export function prices(section, diff) {
  const at = key => list(section[key])[Math.min(diff, 2)];
  return {right: at('right'), wrong: at('wrong')};
}
export const totalScore = (right, wrong, p) => Math.max(0, right * p.right + wrong * p.wrong);
