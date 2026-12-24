import { h, fmt } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { gameIcon, lineChart, sparkline, roundScale } from '../ui/components.js';
import { sheet } from '../ui/overlay.js';
import { storage } from '../storage.js';
import { TRAINING_ORDER, localDate, openedFacts, openedJokes, factsLeftToday, brainPowerParts, trainingInfo, gamesOfDays, todaysTraining } from '../progression.js';
import { DIFFICULTIES } from '../original.js';
import { i18n } from '../i18n.js';
import { renderAchievements } from '../ui/achievements-ui.js';
import { recordBook, recordSheet, recordTitle, recordValue } from '../ui/records-ui.js';
import { headline } from '../records.js';
import { indexCard, brainMarkChart, skillName, BM_TESTS } from './test.js';
import { testGames, miniGameRoute } from '../progression.js';

const TABS = [['trends', 'Trends', 'Динамика'], ['records', 'Records', 'Рекорды'], ['awards', 'Achievements', 'Достижения'], ['facts', 'Facts', 'Факты'], ['humor', 'Humor', 'Юмор'], ['calendar', 'Calendar', 'Календарь']];
let recordsWindow = 'all';
let powerPeriod = 90;   // the Brain Power chart of Trends: 30, 90 days or 0 — all the time
let markTests = BM_TESTS;   // the Brain Mark chart of Trends: the last tests or 0 — all of them
let calendarMonth = null;

// What Brain Power is made of (3.8, owner: «при нажатии на Brain Power — из чего он сформирован»): the games with the
// points for the level, for the bar and for the game of the training. `item` — a finished training of the calendar;
// without it — the last finished training. A training of 3.8 and later keeps its own parts; for an older one the
// parts are counted again from the levels of today and may not add up to the number shown then.
export function brainPowerSheet(app, item = null) {
  const t = app.t, profile = storage.getProfile();
  const last = item || profile.history.at(-1) || null;
  const live = brainPowerParts(profile, last ? {results: last.results || {}} : null, app.config), rules = live.rules;
  const games = (last?.parts
    ? Object.entries(last.parts).map(([gameId, [level, bar, played]]) => ({gameId, level, bar, played, diff: Math.round(level / rules.level) - 1, inTraining: Object.hasOwn(last.results || {}, gameId)}))
    : live.games).sort((a, b) => TRAINING_ORDER.indexOf(a.gameId) - TRAINING_ORDER.indexOf(b.gameId));
  const sum = key => games.reduce((n, g) => n + g[key], 0), total = sum('level') + sum('bar') + sum('played');
  const shown = item ? item.score : profile.brainScore;
  const num = (v, cls = 'bp-num') => h('span', {class: cls}, v === null ? '—' : fmt(v));
  const table = h('div', {class: 'bp-table'},
    h('span', {class: 'bp-head bp-left'}, t('Games', 'Игры')), h('span', {class: 'bp-head'}, t('Level', 'Уровень')), h('span', {class: 'bp-head'}, t('Bar', 'Шкала')),
    h('span', {class: 'bp-head'}, t('Game', 'Партия')), h('span', {class: 'bp-head'}, 'Σ'),
    games.flatMap(g => [
      h('span', {class: 'bp-game'}, h('b', null, app.gameTitle(g.gameId)), h('span', {class: 'tiny muted'}, app.diffLabel(DIFFICULTIES[g.diff] || 'easy'))),
      num(g.level), num(g.bar), num(g.inTraining ? g.played : null), num(g.level + g.bar + g.played, 'bp-num bp-sum')]),
    h('span', {class: 'bp-total bp-left'}, t('Total', 'Итого')), num(sum('level'), 'bp-num bp-total'), num(sum('bar'), 'bp-num bp-total'),
    num(sum('played'), 'bp-num bp-total'), num(total, 'bp-num bp-sum bp-total'));
  const fill = (text, values) => Object.entries(values).reduce((out, [k, v]) => out.replaceAll(`@${k}`, v), text);
  // The ceiling of levels and bars with the open games (3.12.20, owner on the review of 20 Dec: «ок, можем так»): once
  // every game is on its top level with a full bar, Brain Power moves only with the games of a training. 3.12.20 named
  // one total with 30 for every game of a training, which needs twice the threshold — on Hard practically out of reach,
  // so the total could not be reached (final review of 20 Dec). Now the sheet names the part that can be filled up and
  // says that the games come on top of it. For today, not for a past day.
  let ceiling = null, later = false;
  if (!item && live.games.length) {
    const base = live.games.reduce((n, g) => n + (trainingInfo(profile, app.config, g.gameId).maxDiff + 1) * rules.level + rules.bar, 0);
    const now = live.games.reduce((n, g) => n + g.level + g.bar, 0);
    // Steps earned since the last finished training are not in its table yet (3.12.23: the table said 870, the line under
    // it «yours now 894», and nothing explained the difference — since 3.8 the total of the table always equals the number).
    later = now !== sum('level') + sum('bar');
    ceiling = h('p', {class: 'small muted bp-ceiling'}, fill(t('With the open games, levels and bars give at most @B: the top level and a full bar in each. Yours now: @N of @B. The games of a training come on top; once every game is the Champion, Brain Power changes only with them.',
      'Уровни и шкалы дают с открытыми играми не больше @B — высший уровень и полная шкала в каждой. У вас сейчас @N из @B. Сверху добавляют партии тренировки; когда все игры станут «Чемпионами», Brain Power меняется только от них.'),
    {B: fmt(base), N: fmt(now)}));
  }
  sheet({title: t('What Brain Power is made of', 'Из чего складывается Brain Power'), body: [
    h('div', {class: 'result-hero'}, h('div', {class: 'card-kicker'}, last ? dayLabel(last.date) : 'Brain Power'), h('div', {class: 'big-number num'}, fmt(shown))),
    h('p', {class: 'small muted'}, t('Brain Power is counted when a training is finished: the sum over the open games.', 'Brain Power считается, когда тренировка завершена: это сумма по открытым играм.')),
    h('ul', {class: 'small bp-rules'},
      h('li', null, fill(t('Level: @N points for every level of a game.', 'Уровень: @N очков за каждый уровень игры.'), {N: rules.level})),
      h('li', null, fill(t('Bar: up to @N points for the filled steps of the level.', 'Шкала: до @N очков за заполненные деления уровня.'), {N: rules.bar})),
      h('li', null, fill(t('A game of this training: @M points for a result at the threshold, up to @N for twice the threshold.', 'Партия этой тренировки: @M очков за результат на пороге, до @N — за вдвое больший.'), {N: rules.played, M: rules.atUp}))),
    games.length ? table : null,
    ceiling,
    (later || total !== shown) && games.length ? h('p', {class: 'small muted'}, t('Levels and bars have changed since the last finished training. Brain Power is counted again when the next training is finished.',
      'После последней завершённой тренировки уровни и шкалы изменились. Brain Power пересчитается, когда будет завершена следующая тренировка.')) : null]});
}

// Brain Power over the calendar (3.12.19, owner: «график по тренировкам выглядит не очень аккуратно и не понятно, что
// будет через ещё пару месяцев»). Until then a point was each of the last N days with a training, at equal steps:
// a nine-day break looked like two neighbouring days, the dates said only where the row began and ended, the scale
// had steps like 350 / 725 / 1 100, and 30 dots on the line read as a dotted line.
// Now `period` days back from today (0 — since the first training): a point is the last training of a day, and over
// 45 days the last training of a week, so three months stay readable. Points stand at their dates; the line breaks
// where no training was played for more than 3 days (10 for weekly points). Three date labels; a scale of round
// steps; dots only while there are few points. When every game is on Hard with a full bar, Brain Power stays near
// its ceiling and moves only with the results of the last training — the chart is then flat by design.
// 3.12.23 (review of 23 Dec). The first training of the player is always the first point: with weekly points alone the
// chart began at the end of the first week, after nearly all the growth of a player.
// Before the third day of play a point is a training, not a day: ten trainings of the first day were one dot. The scale
// is never shorter than POWER_SPAN, so the draw of the five games of a training does not fill the height of the chart.
const DAY = 86400000;
const dayOf = date => Date.parse(`${date}T12:00:00`);
// Over a window longer than 300 days the same day and month may stand twice, so the date labels get the year (final
// review of 20 Dec: a year of play read «09.11 · 31.05 · 20.12»).
const shortDate = (ms, year = false) => { const d = new Date(ms); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}${year ? `.${String(d.getFullYear()).slice(-2)}` : ''}`; };
const POWER_SPAN = 100, SKILL_SHIFT = 25;
export function powerChart(profile, period, height) {
  const byDay = {}, all = profile.history.filter(item => item.date && Number.isFinite(item.score));
  for (const item of all) byDay[item.date] = item.score;   // the later training of a day wins
  const dates = Object.keys(byDay).sort();
  if (!dates.length) return '';
  const end = dayOf(localDate()), first = dayOf(dates[0]);
  const start = period ? Math.max(first, end - (period - 1) * DAY) : first;
  let days = dates.filter(date => dayOf(date) >= start && dayOf(date) <= end);
  if (!days.length) return h('p', {class: 'small muted'}, i18n.t('No trainings in this period.', 'За этот период тренировок нет.'));   // back after a long break
  // one day of a longer history: a lone dot at the edge of an empty chart said less than its date (3.12.23)
  if (days.length === 1 && dates.length > 2) return h('p', {class: 'small muted'}, i18n.t('In this period there was training only on @D.', 'За этот период тренировка была только @D.').replace('@D', shortDate(dayOf(days[0]))));
  const weekly = (end - start) / DAY > 45;
  if (weekly) {   // the last training day of each week (weeks from Monday)
    const week = date => { const d = new Date(dayOf(date)); return localDate(new Date(d.getTime() - ((d.getDay() + 6) % 7) * DAY)); };
    const last = {};
    for (const date of days) last[week(date)] = date;
    days = Object.values(last).sort();
  }
  if (dates.length < 3) {
    const list = all.filter(item => days.includes(item.date));
    if (list.length > 1) {
      const points = list.map(item => ({label: shortDate(dayOf(item.date)), value: item.score})), scale = roundScale(Math.min(...points.map(p => p.value)), Math.max(...points.map(p => p.value)), POWER_SPAN);
      return lineChart(points, {...scale, height, area: scale.min === 0, dots: points.length > 16 ? 'last' : 'all',
        xTicks: days.length > 1 ? null : [{at: 0.5, label: points[0].label}]});
    }
  }
  const span = Math.max(DAY, end - start), share = ms => (end === start ? 0.5 : (ms - start) / span);
  const gapDays = weekly ? 10 : 3;
  const points = days.map((date, i) => ({label: shortDate(dayOf(date)), value: byDay[date], at: share(dayOf(date)),
    gap: i > 0 && Math.round((dayOf(date) - dayOf(days[i - 1])) / DAY) > gapDays}));
  if (weekly && start === first && !(days[0] === dates[0] && byDay[dates[0]] === all[0].score)) {
    points[0].gap = Math.round((dayOf(days[0]) - first) / DAY) > gapDays;
    points.unshift({label: shortDate(first), value: all[0].score, at: 0});
  }
  const values = points.map(p => p.value), scale = roundScale(Math.min(...values), Math.max(...values), POWER_SPAN);
  const xTicks = end === start ? [{at: 0.5, label: shortDate(end)}]
    : [0, 0.5, 1].map(f => ({at: f, label: shortDate(start + Math.round(f * (end - start) / DAY) * DAY, (end - start) / DAY > 300)}));
  return lineChart(points, {...scale, height, area: scale.min === 0, xTicks, dots: points.length > 16 ? 'last' : 'all'});
}

// progress/facts/N, progress/humor/N: the list at fact or joke number N (Home opens it, 3.12.14–3.12.15).
export function renderProgress(app, main, [tab = 'trends', at]) {
  const t = app.t;
  app.setTop({title: t('Progress', 'Прогресс')});
  // The calendar opens on the current month; coming back from a test of a day it stays on the month of that day.
  if (!app.lastRoute?.startsWith('test/result')) calendarMonth = null;
  const seg = h('div', {class: 'segmented scroll', role: 'tablist'}, TABS.map(([key, en, ru]) =>
    h('button', {role: 'tab', 'aria-pressed': key === tab, 'aria-selected': key === tab, onclick: () => app.go(`progress/${key}`)}, t(en, ru))));
  const edges = () => { seg.classList.toggle('more-left', seg.scrollLeft > 4); seg.classList.toggle('more-right', seg.scrollLeft + seg.clientWidth < seg.scrollWidth - 4); };
  seg.addEventListener('scroll', edges, {passive: true});
  requestAnimationFrame(() => { seg.querySelector('[aria-pressed="true"]')?.scrollIntoView({inline: 'center', block: 'nearest'}); edges(); });
  const panel = h('div', {class: 'stack'});
  ({trends, records, awards, facts, humor, calendar}[tab] || trends)(app, panel);
  main.replaceChildren(seg, panel);
  const item = at && panel.querySelector(`[data-n="${Number(at)}"]`);
  // A long one starts under the top bar, a short one stands in the middle of the screen.
  if (item) requestAnimationFrame(() => {
    const b = item.getBoundingClientRect(), top = Math.max(0, app.top?.getBoundingClientRect().bottom || 0) + 12;
    const bottom = document.querySelector('.tabbar')?.getBoundingClientRect().top || innerHeight;
    window.scrollTo(0, scrollY + b.top - Math.max(top, (top + bottom - b.height) / 2));
    item.classList.add('fact-here');
  });
}

// Trends: Brain Mark over the tests, every test skill, Brain Power over the trainings, trainings per week.
function trends(app, panel) {
  const t = app.t, profile = storage.getProfile();
  const tests = profile.tests;
  panel.append(indexCard(app, profile));
  if (tests.length) {
    // More tests than the chart shows: the switch opens all of them (3.12.23 — with a test a day it was the last 12 days).
    panel.append(h('section', {class: 'card'}, h('div', {class: 'card-head'}, h('h3', null, 'Brain Mark'),
      h('button', {class: 'btn btn-ghost btn-sm', onclick: () => app.go('test')}, icon('target'), t('Take the test', 'Пройти тест'))),
    tests.length > BM_TESTS ? switchable([[BM_TESTS, t('Last @N tests', 'Последние @N тестов').replace('@N', BM_TESTS)], [0, t('All time', 'Всё время')]],
      () => markTests, v => { markTests = v; }, v => brainMarkChart(app, profile, 170, v), t('Period', 'Период')) : brainMarkChart(app, profile)));
  }
  else panel.append(h('button', {class: 'btn btn-primary btn-block', onclick: () => app.go('test')}, icon('target'), t('Take the test', 'Пройти тест')));
  // Skills: the mark of every test game across the tests with per-game marks.
  const detailed = tests.filter(test => test.version >= 2 && test.items?.length);
  if (detailed.length) {
    const rows = testGames(app.config).map(miniGameRoute).map(({gameId}) => {
      // the last 12 tests, as the chart above: a hundred tests in 64 px are a scribble, not a trend
      const marks = detailed.slice(-12).map(test => test.items.find(item => item.game === gameId)?.mark).filter(v => Number.isFinite(v)).map(v => v / 100);
      if (!marks.length) return null;
      // Against the usual mark — the mean of up to three tests before (3.12.23). One mark jumps by 10–14 points from test to
      // test (sd, two real players), so the change to a single test was red or green in two cases of three; now a colour
      // means 25 points or more, which the noise of a mark gives in about one case of twenty.
      const last = marks.at(-1), before = marks.slice(-4, -1), delta = before.length ? Math.round(last - before.reduce((n, v) => n + v, 0) / before.length) : null;
      const tone = Math.abs(delta) < SKILL_SHIFT ? 'muted' : delta > 0 ? 'bm-change up' : 'bm-change down';
      return h('div', {class: 'trend-row'}, gameIcon(gameId, 'sm'),
        h('span', {class: 'lr-main'}, h('b', {class: 'small'}, skillName(app, gameId)), h('span', {class: 'tiny muted'}, app.gameTitle(gameId))),
        sparkline(marks, {width: 64}),
        h('span', {class: 'tr-val'}, h('b', null, fmt(Math.round(last))),
          delta !== null ? h('span', {class: `tiny ${tone}`}, `${delta > 0 ? '+' : delta < 0 ? '−' : '±'}${Math.abs(delta)}`) : h('span', {class: 'tiny muted'}, '—')));
    }).filter(Boolean);
    panel.append(h('section', {class: 'card'}, h('h3', null, t('Skills', 'Навыки')),
      h('p', {class: 'tiny muted'}, t('The mark of each test game, test by test; the change is to your usual mark, the mean of the three tests before.', 'Оценка каждой игры теста от теста к тесту; изменение — к вашей обычной оценке, среднему трёх прошлых тестов.')), h('div', null, rows)));
  }
  // Brain Power over 30 or 90 days or all the time (3.12.19).
  if (profile.history.length) {
    panel.append(h('section', {class: 'card'},
      h('button', {class: 'card-head bp-open', onclick: () => brainPowerSheet(app)}, h('h3', null, 'Brain Power', icon('info', 16)), h('b', {class: 'num'}, fmt(profile.brainScore))),
      h('p', {class: 'tiny muted'}, t('Grows with the difficulty and the progress of the open games.', 'Растёт вместе со сложностью и прогрессом открытых игр.')),
      switchable([[30, t('30 days', '30 дней')], [90, t('90 days', '90 дней')], [0, t('All time', 'Всё время')]],
        () => powerPeriod, v => { powerPeriod = v; }, v => powerChart(profile, v, 130), t('Period', 'Период'))));
  }
  // Days of play per week, the last 8 weeks (3.12.23; until then — trainings per week). The solid part is the days with a
  // finished training, the pale part the days with games only: a player of one game a day had eight empty weeks. The
  // scale is the seven days of a week, so it says how regular the play is for one training a day and for ten.
  const monday = date => { const d = new Date(`${date}T12:00:00`); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return localDate(d); };
  const weeks = [];
  for (let i = 7; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i * 7); weeks.push(monday(localDate(d))); }
  const trained = new Set(profile.history.map(item => item.date)), played = new Set([...Object.keys(gamesOfDays(profile)), ...tests.map(test => test.date)]);
  const count = (set, w) => [...set].filter(date => date && monday(date) === w).length;
  const perWeek = weeks.map(w => ({w, full: count(trained, w), some: count(new Set([...played].filter(date => !trained.has(date))), w)}));
  panel.append(h('section', {class: 'card'}, h('div', {class: 'card-head'}, h('h3', null, t('Days of play per week', 'Дней с игрой в неделю')),
    h('span', {class: 'pill'}, `${t('Trainings', 'Тренировок')}: ${fmt(profile.history.length)}`)),
  h('div', {class: 'week-bars'}, perWeek.map(({w, full, some}) => h('span', {class: full + some ? '' : 'wb-none'},
    h('b', {class: 'tiny'}, full + some ? String(full + some) : ''),
    h('span', {class: 'wb-track'}, some ? h('i', {class: 'wb-some', style: {height: `${Math.round(some / 7 * 100)}%`}}) : null, full || !some ? h('i', {style: {height: `${Math.round(full / 7 * 100)}%`}}) : null),
    h('span', {class: 'wb-date'}, w.slice(8, 10) + '.' + w.slice(5, 7))))),
  h('div', {class: 'cal-legend'}, h('span', null, h('i', {class: 'cal-key trained'}), t('with a finished training', 'с завершённой тренировкой')),
    h('span', null, h('i', {class: 'cal-key played'}), t('without it', 'без неё')))));
}

// A chart with a switch of its period: options [[value, name]], the chosen value lives in the module.
function switchable(options, get, set, chart, label) {
  const seg = h('div', {class: 'segmented four', role: 'group', 'aria-label': label}), box = h('div');   // `four`: shared by the length of the names («Tout le temps»)
  const draw = () => {
    seg.replaceChildren(...options.map(([value, name]) => h('button', {'aria-pressed': get() === value, onclick: () => { set(value); draw(); }}, name)));
    box.replaceChildren(chart(get()));
  };
  draw();
  return [seg, box];
}

function records(app, panel) {
  const t = app.t, profile = storage.getProfile();
  const days = recordsWindow === '7' ? 7 : null;
  const cutoff = Date.now() - 7 * 86400000;
  const inWindow = date => !days || Date.parse(`${date}T23:59:59`) >= cutoff;
  const bp = Math.max(0, ...profile.history.filter(item => inWindow(item.date)).map(item => item.score));
  const bm = Math.max(0, ...profile.tests.filter(test => inWindow(test.date)).map(test => test.bm));
  const seg = h('div', {class: 'segmented'}, [['all', 'All time', 'За всё время'], ['7', 'Last 7 days', 'За 7 дней']].map(([key, en, ru]) =>
    h('button', {'aria-pressed': recordsWindow === key, onclick: () => { recordsWindow = key; panel.replaceChildren(); records(app, panel); }}, t(en, ru))));
  const head = h('section', {class: 'grid-2'},
    h('div', {class: 'card'}, h('span', {class: 'stat-label'}, 'Brain Power'), h('span', {class: 'stat-value num'}, bp ? fmt(bp) : '—')),
    h('div', {class: 'card'}, h('span', {class: 'stat-label'}, t('Best test', 'Лучший тест')), h('span', {class: 'stat-value num'}, bm ? fmt(Math.round(bm)) : '—')));
  const rows = TRAINING_ORDER.map(id => {
    const by = profile.bestByDiff[id] || {}, recent = days ? storage.bestGame(id, days) : null;   // «Last 7 days»: nothing of the row is older (3.12.23)
    const best = days ? recent?.score || 0 : storage.getHighScore(id);
    // The main record of the game when it is not its points (a time, a run): the record book (js/records.js).
    const top = days ? null : headline(profile, id), other = top && !top.def.score ? `${recordTitle(top.def)}: ${recordValue(top.def, top.entry.v)}${top.level ? ` · ${app.diffLabel(top.level)}` : ''}` : '';
    return h('button', {class: 'list-row', onclick: () => recordSheet(app, id, profile)}, gameIcon(id, 'sm'),
      h('span', {class: 'lr-main'}, h('span', {class: 'lr-title'}, app.gameTitle(id)),
        h('span', {class: 'lr-sub num'}, days ? (recent ? app.diffLabel(recent.diff) : t('Not played in these days', 'За эти дни не сыграно')) : ['easy', 'medium', 'hard', 'ultra'].filter(d => by[d] > 0).map(d => `${app.diffLabel(d)} ${fmt(by[d])}`).join(' · ') || (best || other ? '' : t('Not played yet', 'Ещё не сыграно'))),
        other ? h('span', {class: 'lr-sub num'}, other) : null),
      h('b', {class: 'num'}, best ? fmt(best) : '—'), icon('chevron'));
  });
  panel.append(seg, head, h('div', {class: 'list'}, rows));
}

// data/facts.json: {en, ru, key}. A fact of the original keeps `key` — its English text as the locale tables of
// the original have it (with the line breaks of the config written as \n); a fact reworded in 3.7 is its own key.
// data/jokes.json: {en, ru}, the English text is the key of the other languages; the same function gives its text.
// A slot of the jokes may hold different jokes in different languages (3.10), and a verse has real line breaks,
// which stay (the texts are shown with white-space: pre-line).
export function factText(f) {
  const lang = i18n.getLang();
  if (lang === 'ru') return f.ru;
  if (lang === 'en') return f.en;
  return String(i18n.t(f.key || f.en)).replace(/\\n/g, ' ').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
}

function facts(app, panel) {
  const t = app.t, profile = storage.getProfile(), total = app.facts.length;
  const opened = openedFacts(profile, total), perDay = app.config.rules?.facts?.per_day ?? 1, left = factsLeftToday(profile, app.config);
  panel.append(h('section', {class: 'card'}, h('div', {class: 'row'},
    h('div', {class: 'stack', style: {gap: '2px', flex: 1}}, h('b', null, `${t('Opened', 'Открыто')} ${opened.length} ${t('of', 'из')} ${total}`),
      h('span', {class: 'small muted'}, opened.length >= total ? t('All the facts are open.', 'Все факты открыты.') : perDay === 1
        ? t('Each new day with a finished training opens one more fact.', 'Каждый новый день с завершённой тренировкой открывает ещё один факт.')
        : t('Every finished training opens one more fact, up to @N a day.', 'Каждая завершённая тренировка открывает ещё один факт, до @N в день.').replace('@N', perDay))),
    h('span', {class: 'rank-badge'}, icon('bulb')))));
  if (!opened.length) { panel.append(h('p', {class: 'empty'}, t('Finish your first training to open the first fact.', 'Завершите первую тренировку, чтобы открыть первый факт.'))); return; }
  panel.append(h('div', {class: 'stack'}, [...opened].reverse().map(i => h('article', {class: 'card fact', 'data-n': i + 1}, h('span', {class: 'fact-n'}, String(i + 1)), h('p', null, factText(app.facts[i])))),
    opened.length < total ? h('div', {class: 'card flat fact-locked'}, icon('lock'), h('span', {class: 'small'}, perDay === 1
      ? t('The next fact opens after the next training day.', 'Следующий факт откроется после следующего дня тренировки.')
      : left ? t('The next fact opens after the next training.', 'Следующий факт откроется после следующей тренировки.')
      : t('All the facts of today are open. The next one opens tomorrow.', 'Сегодняшние факты открыты. Следующий откроется завтра.'))) : null));
}

// Jokes open together with the facts, one for one (progression.js openedJokes).
function humor(app, panel) {
  const t = app.t, profile = storage.getProfile(), total = app.jokes.length;
  const opened = openedJokes(profile, app.facts.length, total);
  panel.append(h('section', {class: 'card'}, h('div', {class: 'row'},
    h('div', {class: 'stack', style: {gap: '2px', flex: 1}}, h('b', null, `${t('Opened', 'Открыто')} ${opened.length} ${t('of', 'из')} ${total}`),
      h('span', {class: 'small muted'}, opened.length >= total ? t('All the jokes are open.', 'Все шутки открыты.') : t('A joke opens together with every new fact.', 'Шутка открывается вместе с каждым новым фактом.'))),
    h('span', {class: 'rank-badge'}, icon('smile')))));
  if (!opened.length) { panel.append(h('p', {class: 'empty'}, t('Finish your first training to open the first joke.', 'Завершите первую тренировку, чтобы открыть первую шутку.'))); return; }
  panel.append(h('div', {class: 'stack'}, [...opened].reverse().map(i => h('article', {class: 'card fact', 'data-n': i + 1}, h('span', {class: 'fact-n'}, String(i + 1)), h('p', null, factText(app.jokes[i])))),
    opened.length < total ? h('div', {class: 'card flat fact-locked'}, icon('lock'), h('span', {class: 'small'},
      t('The next joke opens with the next fact.', 'Следующая шутка откроется вместе со следующим фактом.'))) : null));
}

// Achievements first; then the two diplomas. Game levels live on the training screen, champions in the «Champion» achievement.
function awards(app, panel) {
  const t = app.t, profile = storage.getProfile();
  renderAchievements(app, panel, profile, {bests: p => recordBook(app, p, profile)});
  const diploma = (key, ic, title, condition) => {
    const earned = profile.awards.includes(key);
    return h('div', {class: `diploma ${earned ? '' : 'locked'}`}, icon(ic), h('span', {class: 'card-kicker'}, t('Diploma', 'Диплом')), h('h3', null, title),
      earned ? h('span', {class: 'dp-name'}, profile.name) : null, h('p', {class: 'small muted'}, condition));
  };
  panel.append(
    h('h2', {class: 'section-title'}, t('Diplomas', 'Дипломы')),
    diploma('training_complete', 'certificate', t('Training Program Complete', 'Тренировка пройдена'), t('Become a champion in any 12 games.', 'Станьте чемпионом в любых 12 играх.')),
    diploma('nobel', 'medal', t('Nobel Prize-winner', 'Нобелевский лауреат'), t('Reach a Brain Mark index of 90.', 'Получите индекс Brain Mark 90.')));
}

const dayLabel = date => { const s = new Date(`${date}T12:00:00`).toLocaleDateString(document.documentElement.lang, {day: 'numeric', month: 'long', weekday: 'short'}); return s.charAt(0).toUpperCase() + s.slice(1); };

// Calendar of trainings and tests: a training day is filled, a test day carries a badge, today is outlined. A day with
// finished games but no finished training and no test is outlined with a dot (3.12.23).
function calendar(app, panel) {
  const t = app.t, profile = storage.getProfile(), lang = i18n.getLang();
  const now = new Date();
  const view = calendarMonth || {year: now.getFullYear(), month: now.getMonth()};
  const mondayFirst = lang !== 'en';
  const first = new Date(view.year, view.month, 1).getDay();
  const offset = mondayFirst ? (first + 6) % 7 : first;
  const days = new Date(view.year, view.month + 1, 0).getDate();
  const trainings = {}, tests = {}, games = gamesOfDays(profile);
  for (const item of profile.history) trainings[item.date] = (trainings[item.date] || 0) + 1;
  for (const test of profile.tests) if (test.date) tests[test.date] = (tests[test.date] || 0) + 1;
  const monthName = `${new Date(view.year, view.month, 1).toLocaleDateString(document.documentElement.lang, {month: 'long'})} ${view.year}`;
  const weekdays = Array.from({length: 7}, (_, i) => new Date(2024, 0, (mondayFirst ? 1 : 7) + i).toLocaleDateString(document.documentElement.lang, {weekday: 'short'}));
  const shift = d => { const n = new Date(view.year, view.month + d, 1); calendarMonth = {year: n.getFullYear(), month: n.getMonth()}; panel.replaceChildren(); calendar(app, panel); };
  const today = localDate();
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(h('span', {class: 'cal-blank'}));
  for (let d = 1; d <= days; d++) {
    const date = `${view.year}-${String(view.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const n = trainings[date] || 0, k = tests[date] || 0, g = n || k ? 0 : games[date]?.length || 0;
    const label = [String(d), n ? `${t('trainings', 'тренировок')}: ${n}` : '', k ? `${t('tests', 'тестов')}: ${k}` : '', g ? `${t('games', 'партий')}: ${g}` : '', date === today ? t('today', 'сегодня') : ''].filter(Boolean).join(' · ');
    cells.push(h('button', {class: `cal-day${n ? ' trained' : ''}${k ? ' tested' : ''}${g ? ' played' : ''}${date === today ? ' today' : ''}`, disabled: !n && !k && !g, 'aria-label': label,
      onclick: () => daySheet(app, date)}, h('span', null, String(d)),
      n ? h('span', {class: 'cal-mark'}, n > 1 ? `×${n}` : icon('check', 12)) : g ? h('span', {class: 'cal-dot'}) : null,
      k ? h('span', {class: 'cal-test', 'aria-hidden': 'true'}, k > 1 ? String(k) : '') : null));
  }
  // The list under the month: one row per day (3.11.3). A row per training gave a player who trains ten times a day
  // a hundred rows a fortnight; now a month is 31 rows at most, and the day opens its sheet with every training.
  const prefix = `${view.year}-${String(view.month + 1).padStart(2, '0')}-`;
  const byDay = {};
  for (const item of profile.history) if (item.date?.startsWith(prefix)) (byDay[item.date] ||= {trainings: [], tests: []}).trainings.push(item);
  for (const test of profile.tests) if (test.date?.startsWith(prefix)) (byDay[test.date] ||= {trainings: [], tests: []}).tests.push(test);
  for (const date of Object.keys(games)) if (date.startsWith(prefix)) byDay[date] ||= {trainings: [], tests: []};
  const dayRows = Object.keys(byDay).sort().reverse().map(date => ({date, ...byDay[date], games: games[date] || []}));
  const monthTrainings = dayRows.reduce((n, d) => n + d.trainings.length, 0), monthTests = dayRows.reduce((n, d) => n + d.tests.length, 0);
  const testMarks = test => (test.version >= 2 ? test.items.map(item => `${app.gameTitle(item.game)} ${fmt(item.mark / 100, 0)}`).join(' · ') : t('no details', 'без разбивки'));
  const dayRow = ({date, trainings: tr, tests: ts, games: gs}) => {
    const last = tr.at(-1), test = ts.at(-1), single = tr.length + ts.length === 1;
    const about = !last && !test ? `${t('games', 'партий')}: ${gs.length} · ${[...new Set(gs.map(e => app.gameTitle(e.gameId)))].join(', ')}` : single && last ? [t('Training', 'Тренировка'), Object.keys(last.results || {}).map(id => app.gameTitle(id)).join(', ')].filter(Boolean).join(' · ')
      : single ? `${t('Test', 'Тест')} · ${testMarks(test)}`
      : [tr.length > 1 ? `${t('trainings', 'тренировок')}: ${tr.length}` : tr.length ? t('Training', 'Тренировка') : '',
          ts.length > 1 ? `${t('tests', 'тестов')}: ${ts.length}` : ts.length ? `${t('Test', 'Тест')} ${fmt(Math.round(test.bm))}` : ''].filter(Boolean).join(' · ');
    const toTest = single && test && test.version >= 2;
    return h('button', {class: 'list-row', onclick: () => (toTest ? app.go(`test/result/${test.id}`) : daySheet(app, date))},
      h('span', {class: `cal-key ${last ? 'trained' : test ? 'tested' : 'played'}`, style: {flex: 'none'}}),
      h('span', {class: 'lr-main'}, h('span', {class: 'lr-title'}, dayLabel(date)), h('span', {class: 'lr-sub'}, about.charAt(0).toUpperCase() + about.slice(1))),
      last ? h('span', {class: 'pill accent'}, `Brain Power ${fmt(last.score)}`) : test ? h('span', {class: 'pill reward'}, `${t('Result', 'Результат')} ${fmt(Math.round(test.bm))}`) : icon('chevron'));
  };
  // Months without a day of play lie behind the first day and ahead of today: the arrows stop there.
  const known = [...Object.keys(trainings), ...Object.keys(tests), ...Object.keys(games)].sort()[0] || today, month = prefix.slice(0, 7);
  const training = todaysTraining(profile), pendingTraining = training && !training.complete && Object.keys(training.results).length;
  const pendingTest = profile.marking && profile.marking.index > 0;
  const hint = (text, route) => h('button', {class: 'hint-card', style: {border: 0, textAlign: 'left', width: '100%'}, onclick: () => app.go(route)}, icon('info'), h('span', null, text));

  panel.append(h('section', {class: 'card'},
    h('div', {class: 'row'}, h('button', {class: 'icon-btn', 'aria-label': t('Previous month', 'Предыдущий месяц'), disabled: month <= known.slice(0, 7), onclick: () => shift(-1)}, icon('back')),
      h('h3', {style: {flex: 1, textAlign: 'center', textTransform: 'capitalize'}}, monthName),
      h('button', {class: 'icon-btn', 'aria-label': t('Next month', 'Следующий месяц'), disabled: month >= today.slice(0, 7), onclick: () => shift(1)}, icon('chevron'))),
    h('div', {class: 'cal'}, weekdays.map(w => h('span', {class: 'cal-wd'}, w)), cells),
    h('div', {class: 'cal-legend'},
      h('span', null, h('i', {class: 'cal-key trained'}), t('training', 'тренировка')),
      h('span', null, h('i', {class: 'cal-key tested'}), t('test', 'тест')),
      Object.keys(games).some(date => date.startsWith(prefix) && !trainings[date] && !tests[date]) ? h('span', null, h('i', {class: 'cal-key played'}), t('games without a finished training', 'партии без завершённой тренировки')) : null,
      h('span', null, h('i', {class: 'cal-key today'}), t('today', 'сегодня')))),
  pendingTraining ? hint(`${t('Training in progress today', 'Сегодня идёт тренировка')}: ${Object.keys(profile.training.results).length} ${t('of', 'из')} ${profile.training.required}. ${t('The day is marked when all its games are played.', 'День отметится, когда будут сыграны все её игры.')}`, 'training') : '',
  pendingTest ? hint(`${t('The test is not finished', 'Тест не завершён')}: ${t('task', 'задание')} ${profile.marking.index + 1} ${t('of', 'из')} ${profile.marking.order.length}. ${t('It appears in the calendar when all five tasks are done.', 'Он появится в календаре, когда будут пройдены все пять заданий.')}`, 'test') : '',
  h('section', {class: 'stack'},
    h('h2', {class: 'section-title'}, `${t('This month', 'За месяц')}\u00a0· ${t('days of play', 'дней с игрой')}\u00a0${dayRows.length}\u00a0· ${t('trainings', 'тренировок')}\u00a0${monthTrainings}\u00a0· ${t('tests', 'тестов')}\u00a0${monthTests}`),
    dayRows.length
      ? h('div', {class: 'list'}, dayRows.map(dayRow))
      : h('p', {class: 'empty'}, t('No games this month yet. A training counts when all its games are played, a test when all five tasks are done.', 'В этом месяце партий пока нет. Тренировка засчитывается, когда сыграны все её игры, тест — когда пройдены все пять заданий.'))));
}

// A day of the calendar. Up to three trainings and tests are shown in full; a busier day (3.11.3: ten trainings were
// six screens of scrolling) shows every training as its number and one line of results.
function daySheet(app, date) {
  const t = app.t, profile = storage.getProfile();
  const list = profile.history.filter(item => item.date === date);
  const tests = profile.tests.filter(test => test.date === date);
  const other = {};   // the games outside the finished trainings: one line per game and level, with the best result
  for (const e of gamesOfDays(profile)[date] || []) { const o = other[`${e.gameId}:${e.diff}`] ||= {id: e.gameId, diff: e.diff, n: 0, best: 0}; o.n++; o.best = Math.max(o.best, e.score); }
  const compact = list.length + tests.length > 3, cls = `card flat${compact ? ' day-compact' : ''}`;
  // a game and its number stay on one line, the dot stays with the number before it
  const line = pairs => h('p', {class: 'small muted day-line'}, pairs.map(([name, value]) => `${name} ${value}`.replace(/ /g, '\u00a0')).join('\u00a0· '));
  let s;
  const body = [
    ...list.map((item, i) => h('div', {class: cls},
      // the number stays with its word: at 320 px the Brain Power pill left «Тренировка» on one line and «1» on the next
      h('div', {class: 'row'}, h('b', {style: {flex: 1}}, `${t('Training', 'Тренировка')}${list.length > 1 ? `\u00a0${i + 1}` : ''}`),
        item.parts ? h('button', {class: 'pill accent bp-open', onclick: () => brainPowerSheet(app, item)}, `Brain Power ${fmt(item.score)}`, icon('info', 12))
          : h('span', {class: 'pill accent'}, `Brain Power ${fmt(item.score)}`)),
      compact ? line(Object.entries(item.results || {}).map(([id, score]) => [app.gameTitle(id), fmt(score)]))
        : h('div', {class: 'results-list'}, Object.entries(item.results || {}).map(([id, score]) => h('div', {class: 'results-item'}, h('span', {class: 'ri-label'}, app.gameTitle(id)), h('span', {class: 'ri-val'}, fmt(score))))))),
    ...tests.map((test, i) => h('div', {class: cls},
      h('div', {class: 'row'}, h('b', {style: {flex: 1}}, `${t('Test', 'Тест')}${tests.length > 1 ? `\u00a0${i + 1}` : ''}`), h('span', {class: 'pill reward'}, `${t('Result', 'Результат')} ${fmt(Math.round(test.bm))}`)),
      test.version < 2 ? null : compact ? line(test.items.map(item => [app.gameTitle(item.game), fmt(item.mark / 100, 1)]))
        : h('div', {class: 'results-list'}, test.items.map(item => h('div', {class: 'results-item'}, h('span', {class: 'ri-label'}, app.gameTitle(item.game)), h('span', {class: 'ri-val'}, fmt(item.mark / 100, 1))))),
      test.version >= 2 ? h('button', {class: `btn btn-outline${compact ? ' btn-sm' : ''}`, onclick: () => { s.close(); app.go(`test/result/${test.id}`); }}, t('Test results', 'Результаты теста')) : null)),
    Object.keys(other).length ? h('div', {class: 'card flat'}, h('b', null, list.length ? t('Other games', 'Другие партии') : t('Games', 'Партии')),
      h('div', {class: 'results-list'}, Object.values(other).map(o => h('div', {class: 'results-item'},
        h('span', {class: 'ri-label'}, `${app.gameTitle(o.id)} · ${app.diffLabel(o.diff)}${o.n > 1 ? `\u00a0×${o.n}` : ''}`), h('span', {class: 'ri-val'}, o.n > 1 ? `${t('best', 'лучшая')} ${fmt(o.best)}` : fmt(o.best)))))) : null,
  ];
  s = sheet({title: dayLabel(date), body});
}
