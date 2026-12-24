// The record book on screen (data and rules — js/records.js): the group of tiles in the achievements tab, the sheet
// of one game with every record by level, and the line of a record that has just been beaten.
import { h, fmt } from '../core/dom.js';
import { i18n } from '../i18n.js';
import { sheet } from './overlay.js';
import { medal } from './achievements-ui.js';
import { icon } from '../core/icons.js';
import { lineChart, roundScale } from './components.js';
import { TRAINING_ORDER, FREE_ONLY, gameSection, levelParams } from '../progression.js';
import { LEVELS, recordsOf, recordOf, headline, recordCount, atCeiling } from '../records.js';

const t = (en, ru) => i18n.t(en, ru);
export const recordTitle = def => t(def.title[0], def.title[1]);
// A points record at the most its level gives (records.js pointsCeiling): the mark and the line that explains it.
const fullMark = () => h('span', {class: 'tiny rec-full'}, t('full marks', 'высший балл'));
const fullNote = () => t('Full marks: a game of this level gives no more. Time does not count, and a game without mistakes gives exactly this, so such a record can only be matched.',
  '«Высший балл» — больше партия этого уровня не даёт: время в ней не считается, и партия без ошибок приносит ровно столько. Такой рекорд можно только повторить.');

export function recordValue(def, v) {
  if (def.unit === 'time') {
    const s = Math.round(v), hours = Math.floor(s / 3600), min = Math.floor(s % 3600 / 60), sec = String(s % 60).padStart(2, '0');
    return hours ? `${hours}:${String(min).padStart(2, '0')}:${sec}` : `${min}:${sec}`;
  }
  return def.unit === 'percent' ? `${fmt(v)} %` : fmt(v);
}

// A record beaten just now, {def, level, value, prev}: «Medium · 0:41 (was 0:47)».
export function recordLine(app, r) {
  const value = `${recordValue(r.def, r.value)}${r.prev !== null && r.prev !== undefined ? ` (${t('was @V', 'было @V').replace('@V', recordValue(r.def, r.prev))})` : ''}`;
  return r.level ? `${app.diffLabel(r.level)} · ${value}` : value;
}

const dateOf = at => (at ? new Date(at).toLocaleDateString(document.documentElement.lang, {day: 'numeric', month: 'short', year: 'numeric'}) : '');
// The levels of a record. Ultra is the Maximum of a game, a free-play level opened by its Champion (FREE_ONLY: Sudoku 3.12.7,
// Guess Who 3.12.10): its row is shown once it is open or has a result, and never for a record that Maximum does not keep
// (`skip`, the time of a Sudoku grid).
const levelsOf = (profile, gameId, def = null) => LEVELS.filter(level => level !== 'ultra' || (!def?.skip?.includes(level)
  && (profile.bestByDiff?.[gameId]?.ultra > 0 || (FREE_ONLY[gameId] === 3 && profile.awards?.includes(`best_${gameId}`)))));

// How the last games went (3.12.23, review of 23 Dec): the records say only what the best game was, and once a level is
// closed nothing else in the app shows whether the player gets better at it. The last FORM_GAMES games of training and free
// play on the highest level with at least FORM_LEAST of them in the log, the threshold of the level as a dashed line,
// and one line — the mean of the last games against as many before them. No colour: ten games still jump.
const FORM_GAMES = 30, FORM_LEAST = 5;
function form(app, gameId, profile) {
  const games = profile.scoreHistory.filter(e => e.gameId === gameId && e.mode !== 'test' && Number.isFinite(e.score));
  const level = [...LEVELS].reverse().find(l => games.filter(e => e.diff === l).length >= FORM_LEAST);
  if (!level) return null;
  const list = games.filter(e => e.diff === level).slice(-FORM_GAMES), scores = list.map(e => e.score);
  const up = levelParams(gameSection(app.config, gameId, LEVELS.indexOf(level)), app.config).up, target = up > 1 ? up : null;
  const k = list.length >= 2 * FORM_LEAST ? Math.min(10, Math.floor(list.length / 2)) : 0;
  const mean = part => fmt(Math.round(part.reduce((n, v) => n + v, 0) / part.length));
  const fill = (text, values) => Object.entries(values).reduce((out, [key, v]) => out.replaceAll(`@${key}`, v), text);
  const same = Math.min(...scores) === Math.max(...scores);
  const text = same ? fill(t('The last @N games: @A points in each.', 'Последние партии (@N): в каждой @A.'), {N: list.length, A: fmt(scores[0])})
    : k ? fill(t('The last @K games: @A on average, the @K before them: @B.', 'Последние @K партий: в среднем @A, @K партий до них — @B.'), {K: k, A: mean(scores.slice(-k)), B: mean(scores.slice(-2 * k, -k))})
    : fill(t('The last @N games: @A on average.', 'Последние @N партий: в среднем @A.'), {N: list.length, A: mean(scores)});
  const values = [...scores, ...(target ? [target] : [])], scale = roundScale(Math.min(...values), Math.max(...values));
  const day = e => { const d = new Date(e.date); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`; };
  return h('div', {class: 'rec-form stack'}, h('b', null, `${t('Last games', 'Последние партии')} · ${app.diffLabel(level)}`),
    same ? null : lineChart(list.map(e => ({label: day(e), value: e.score})), {...scale, height: 120, area: false, target, dots: list.length > 16 ? 'last' : 'all'}),
    h('p', {class: 'small'}, text), target && !same ? h('p', {class: 'tiny muted'}, t('Dashed line: the threshold of the level, @U.', 'Пунктир — порог уровня, @U.').replace('@U', fmt(target))) : null);
}

export function recordSheet(app, gameId, profile) {
  let full = false;
  const row = (def, level) => {
    const entry = recordOf(profile, def, level), top = atCeiling(app.config, def, level, entry);
    full ||= top;
    return h('div', {class: `rec-row${entry ? '' : ' none'}`},
      h('span', {class: 'small'}, level ? app.diffLabel(level) : t('All levels', 'Все уровни'), top ? fullMark() : null),
      h('span', {class: 'tiny muted'}, entry ? dateOf(entry.at) : ''),
      h('b', {class: 'num'}, entry ? recordValue(def, entry.v) : '—'));
  };
  const blocks = recordsOf(gameId).map(def => h('div', {class: 'rec-block'}, h('b', null, recordTitle(def)),
    def.level === false ? row(def, null) : levelsOf(profile, gameId, def).map(level => row(def, level))));
  const s = sheet({title: app.gameTitle(gameId), body: [
    h('div', {class: 'ach-detail'}, medal({game: gameId, icon: gameId, group: 'bests'}, {tier: 2, earned: Boolean(headline(profile, gameId)), size: 80}),
      h('p', {class: 'muted small'}, t('A record is set in training and in free play, on each level separately. Test tasks set no records.',
        'Рекорд ставится в тренировке и в свободной игре, на каждом уровне отдельно. Задания теста рекордов не ставят.')),
      full ? h('p', {class: 'muted small'}, fullNote()) : null),
    form(app, gameId, profile),
    ...blocks],
    actions: [h('button', {class: 'btn btn-primary btn-block', onclick: () => s.close()}, t('Got it', 'Понятно'))]});
}

// The tile of one game: the medal, the name, the value of its main record and the level it was set on.
function tile(app, gameId, profile) {
  const top = headline(profile, gameId);
  return h('button', {class: `ach-tile rec-tile${top ? ' earned' : ''}`, onclick: () => recordSheet(app, gameId, profile)},
    medal({game: gameId, icon: gameId, group: 'bests'}, {tier: 2, earned: Boolean(top), size: 58}),
    h('b', null, app.gameTitle(gameId)),
    h('span', {class: 'rec-val num'}, top ? recordValue(top.def, top.entry.v) : '—'),
    h('span', {class: 'tiny muted'}, top ? (top.level ? app.diffLabel(top.level) : top.def.short ? t(top.def.short[0], top.def.short[1]) : recordTitle(top.def)) : t('no record yet', 'рекорда нет')),
    top && atCeiling(app.config, top.def, top.level, top.entry) ? fullMark() : null);
}

// The best Brain Power and the best single test, with their dates. The test is not called Brain Mark (3.12.23): Brain Mark
// is the level by all the tests, and the diplomas ask for that one.
function overall(name, ic, value, date) {
  return h('div', {class: `ach-tile rec-tile${value ? ' earned' : ''}`},
    medal({icon: ic, group: 'mark'}, {tier: 2, earned: Boolean(value), size: 58}),
    h('b', null, name), h('span', {class: 'rec-val num'}, value ? fmt(Math.round(value)) : '—'),
    h('span', {class: 'tiny muted'}, value && date ? dateOf(Date.parse(`${date}T12:00:00`)) : t('no record yet', 'рекорда нет')));
}

// The group «Record book» of the achievements tab.
export function recordBook(app, panel, profile) {
  const bp = [...(profile.history || [])].sort((a, b) => b.score - a.score)[0];
  const bm = [...(profile.tests || [])].sort((a, b) => b.bm - a.bm)[0];
  panel.append(
    h('h2', {class: 'section-title ach-group-title'}, h('span', {class: 'ach-group-icon', style: '--grp:#c98a00'}, icon('trophy')),
      t('Record book', 'Книга рекордов'), h('span', {class: 'pill'}, String(recordCount(profile) + (bp ? 1 : 0) + (bm ? 1 : 0)))),
    h('p', {class: 'small muted rec-note'}, t('Your best results. A record has no last step: beat it, and the book shows the new one.',
      'Ваши лучшие результаты. У рекорда нет последней ступени: побейте его — и в книге появится новый.'),
      TRAINING_ORDER.some(id => { const top = headline(profile, id); return top && atCeiling(app.config, top.def, top.level, top.entry); })
        ? ` ${t('Full marks: a level gives no more, so such a record can only be matched.', '«Высший балл» — больше уровень не даёт: такой рекорд можно только повторить.')}` : ''),
    h('div', {class: 'ach-grid'}, overall('Brain Power', 'spark', bp?.score, bp?.date), overall(t('Best test', 'Лучший тест'), 'target', bm?.bm, bm?.date),
      TRAINING_ORDER.map(id => tile(app, id, profile))));
}
