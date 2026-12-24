// One-time repairs of a profile: what an older version kept in another way is put right once, when the profile is read
// or imported (js/storage.js migrateProfile). A new repair is one function and one line of REPAIRS; a new profile is
// marked as having them all. Split from storage.js in 3.12.23.

// Before 3.7 the games of a test were written into the records of the training levels, although a test task has its
// own length and prices (a Numbers task of the test can score more than the maximum of training Medium). One-time
// repair, also for imported files: the games of the kept tests are marked in the log (same game and score, finished
// within the test), and a record that equals a test result is taken again from the other games of the log. A record
// that did not come from a test is not touched.
function testRecords(p) {
  const raws = {};
  for (const test of p.tests) {
    for (const item of test.items || []) {
      if (!Number.isFinite(item?.raw)) continue;
      (raws[item.game] ||= new Set()).add(item.raw);
      const entry = p.scoreHistory.find(s => s && !s.mode && s.gameId === item.game && s.score === item.raw
        && Date.parse(s.date) <= (test.at || 0) + 60000 && Date.parse(s.date) >= (test.at || 0) - 3600000);
      if (entry) entry.mode = 'test';
    }
  }
  for (const [gameId, set] of Object.entries(raws)) {
    const by = p.bestByDiff[gameId];
    if (!by || typeof by !== 'object') continue;
    let touched = false;
    for (const diff of Object.keys(by)) {
      if (!set.has(by[diff])) continue;
      const best = Math.max(0, ...p.scoreHistory.filter(s => s && s.gameId === gameId && s.diff === diff && s.mode !== 'test').map(s => Number(s.score) || 0));
      if (best > 0) by[diff] = best; else delete by[diff];
      touched = true;
    }
    if (touched || set.has(p.highScores[gameId])) delete p.highScores[gameId];   // the best of the levels counts (storage.js bestOf)
  }
}

// 3.12.3: the accuracy of Geometry is on one scale for every level (games/geometry-model.js figureMatch). The values
// kept before were the share of the tolerance of the level that was left (60 / 30 / 20 % of the angle sum on Easy /
// Medium / Hard), so the same drawing on the new scale is 100 − (100 − a) · tolerance / 100. One-time repair, also
// for imported files: the records of the record book (the level is in the key), the games of the log (play.
// minAccuracy) and the best weakest figure of the achievement — from the games of the log, or as an Easy value when
// the log has none. A file exported by 3.12.3 or later is in the new scale throughout.
const OLD_GEO_TOLERANCE = {easy: 60, medium: 30, hard: 20};
const geoScale = (a, level) => Math.max(0, Math.min(100, Math.floor(100 - (100 - a) * (OLD_GEO_TOLERANCE[level] ?? 60) / 100 + 1e-9)));
function geometryScale(p) {
  const s = p.stats;
  for (const [key, rec] of Object.entries(s.rec && typeof s.rec === 'object' ? s.rec : {})) {
    const m = /^geometry_accuracy:(\w+)$/.exec(key);
    if (!m || !rec || typeof rec !== 'object') continue;
    if (Number.isFinite(rec.v)) rec.v = geoScale(rec.v, m[1]);
    if (Number.isFinite(rec.p)) rec.p = geoScale(rec.p, m[1]);
  }
  const games = [];
  for (const e of p.scoreHistory) {
    if (!e || e.gameId !== 'geometry' || !Number.isFinite(e.play?.minAccuracy)) continue;
    e.play.minAccuracy = geoScale(e.play.minAccuracy, e.diff);
    if (e.mode !== 'test') games.push(e.play.minAccuracy);
  }
  if (s.best && typeof s.best === 'object' && Number.isFinite(s.best.geoMin)) s.best.geoMin = games.length ? Math.max(...games) : geoScale(s.best.geoMin, 'easy');
}

// 3.12.5: the accuracy of Geometry is how close the vertices of the copy are to their places (games/geometry-model.js
// figureMatch); until then it was how alike the angles were, and a copy with wrong proportions kept 90 % and more. The
// two measures cannot be converted into each other, so the accuracy kept before starts over: the records of the record
// book (geometry_accuracy:<level>) and the best weakest figure of the Draughtsman achievement are removed, and the
// games of the log keep their angle value as play.minAngle. Earned achievement steps and the points of the games stay.
// One-time repair, also for imported files.
function geometryPlaces(p) {
  const s = p.stats;
  if (s.rec && typeof s.rec === 'object') for (const key of Object.keys(s.rec)) if (key.startsWith('geometry_accuracy:')) delete s.rec[key];
  if (s.best && typeof s.best === 'object') delete s.best.geoMin;
  for (const e of p.scoreHistory) {
    if (!e || e.gameId !== 'geometry' || !e.play || typeof e.play !== 'object' || !Number.isFinite(e.play.minAccuracy)) continue;
    e.play.minAngle = e.play.minAccuracy;
    delete e.play.minAccuracy;
  }
}

// 3.12.7: Sudoku Maximum is a free-play puzzle without time (−5000 a mistake, no time cost); until then it was the last
// training level with −5 a second and −2000 a mistake. Its points and its time from then are not comparable with the
// new ones, so its records start over once: the record of the points and of the time of the level (stats.rec
// sudoku_score:ultra, sudoku_time:ultra) and the best points of the level (bestByDiff.sudoku.ultra). Also for imports.
function sudokuMax(p) {
  const rec = p.stats?.rec;
  if (rec && typeof rec === 'object') { delete rec['sudoku_score:ultra']; delete rec['sudoku_time:ultra']; }
  if (p.bestByDiff?.sudoku && typeof p.bestByDiff.sudoku === 'object') { delete p.bestByDiff.sudoku.ultra; delete p.highScores.sudoku; }
}

// 3.12.11: the goals of Guess Who Maximum count its games (stats.guessWhoMax); the level came in 3.12.10, so the games
// played before are all in the log of games and are counted from it once. Also for imports.
function guessWhoMax(p) {
  const games = p.scoreHistory.filter(e => e && e.gameId === 'guess_who' && e.diff === 'ultra' && e.mode !== 'test');
  if (!games.length || p.stats.guessWhoMax) return;
  p.stats.guessWhoMax = {games: games.length, clean: games.filter(e => e.play?.mistakes === 0).length};
}

// 3.12.18: the record book began in 3.11 with its «best of a game» records empty (points for one rectangle and
// rectangles in a game of Quadronica, digits cleared by one move in Numbers), while the log of games has kept these
// numbers since 3.8 and the achievements have counted them from the start — so the achievement «Big catch» and the
// book could show different bests of the same player. Once: a value of the log that is better than the book's goes
// into the book with the date of its game. A test task sets no record; the times and the accuracy of Geometry are left as they are (the log
// has no game clock, and the accuracy changed its scale twice — geometryScale, geometryPlaces).
const LOG_RECORDS = {quadronica: [['quadronica_move', 'bestMove'], ['quadronica_count', 'found']], numbers: [['numbers_combo', 'combo']]};
function recordBook(p) {
  if (!p.stats.rec || typeof p.stats.rec !== 'object' || Array.isArray(p.stats.rec)) p.stats.rec = {};
  const rec = p.stats.rec;
  for (const e of p.scoreHistory) {
    if (!e || e.mode === 'test' || !e.play || typeof e.diff !== 'string') continue;
    for (const [id, field] of LOG_RECORDS[e.gameId] || []) {
      const value = Math.floor(Number(e.play[field])), key = `${id}:${e.diff}`, old = rec[key];
      if (!(value > 0) || (old && Number.isFinite(old.v) && old.v >= value)) continue;
      rec[key] = {...(old || {n: 1}), v: value, at: Date.parse(e.date) || null};
    }
  }
}

// 3.12.19 (review of 20 Dec): before 3.12.18 the counters of a game were saved only with a later save, so an app
// closed right after a game lost them while the log kept the game, so «Player» and «Point collector» could count
// fewer games and points than the log holds. Once: the count of games and the points become at least what the log
// holds (every game of every mode is in both). A log shortened for room never lowers a counter.
function gameCounters(p) {
  const s = p.stats;
  if (!s || typeof s !== 'object' || !s.v) return;   // counters not started yet: ensureStats starts them from the log
  const games = p.scoreHistory.filter(e => e && typeof e.gameId === 'string');
  s.games = Math.max(Number(s.games) || 0, games.length);
  s.points = Math.max(Number(s.points) || 0, games.reduce((n, e) => n + Math.max(0, Math.round(Number(e.score) || 0)), 0));
}

const REPAIRS = [
  ['testRecords', testRecords],
  ['geoScale', geometryScale],
  ['geoPlaces', geometryPlaces],
  ['sudokuMax', sudokuMax],
  ['guessWhoMax', guessWhoMax],
  ['recSeed', recordBook],
  ['statsLog', gameCounters],
];

// The marks of a profile that needs no repair (createProfile).
export const allRepaired = () => Object.fromEntries(REPAIRS.map(([id]) => [id, 1]));

// Runs the repairs this profile has not had, in the order they came. A repair is marked before it runs, so it is never
// made twice; one that throws on the data of a player is left out (until 3.12.23 it took all the profiles with it).
export function repairProfile(p) {
  for (const [id, repair] of REPAIRS) {
    if (p.fixes[id]) continue;
    p.fixes[id] = 1;
    try { repair(p); } catch (error) { console.error(`Storage: the repair ${id} failed`, error); }
  }
}
