// What a training game says in its results sheet: the lines about the bar, the level, the opened games and the Champion,
// a note when the game did not count, and the label of the main button. Texts only — the bookkeeping is recordResult in
// app.js, the rules are recordTraining in progression.js (`ev` is what it returned). Split from app.js in 3.12.23.
import { fmt } from '../core/dom.js';
import { t } from '../i18n.js';
import { storage } from '../storage.js';
import { DIFFICULTIES } from '../original.js';

const fill = (text, values) => Object.entries(values).reduce((out, [k, v]) => out.replaceAll(`@${k}`, v), text);

export function trainingLines(app, gameId, ev) {
  const events = [];
  let note = '', continueLabel = '';
  if (ev.noEffect) note = ev.reason === 'complete' ? t('This training is already complete, so the game did not count. Start a new training to count it.', 'Тренировка уже завершена, поэтому партия не пошла в зачёт. Начните новую тренировку.')
    : ev.reason === 'played' ? t('This game is already played in the current training, so it did not count.', 'Эта игра уже сыграна в текущей тренировке, поэтому партия не пошла в зачёт.')
    : ev.reason === 'difficulty' ? `${t('Only the current difficulty counts in training', 'В тренировке засчитывается только текущая сложность')}: ${app.diffLabel(ev.current)}.`
    : t('This result does not change the training progress.', 'Этот результат не влияет на прогресс тренировки.');
  const names = ids => ids.map(id => app.gameTitle(id)).join(', ');
  const step = ev.step;
  if (step?.closed) events.push({kind: 'champ', icon: 'trophy', title: t('Level closed', 'Уровень закрыт'),
    // Brain Power is counted when the training is finished: with one game a day it never was (3.12.23).
    text: ev.complete ? t('You are the Champion of this game: the bar is full and stays full. The game still counts for Brain Power and the records.',
      'Вы чемпион этой игры: шкала заполнена и больше не меняется. Партия по-прежнему идёт в Brain Power и в рекорды.')
      : t('You are the Champion of this game: the bar is full and stays full. The game counts for the records and, once the training is finished, for Brain Power.',
        'Вы чемпион этой игры: шкала заполнена и больше не меняется. Партия идёт в рекорды, а в Brain Power — когда тренировка завершена.')});
  else if (step && !ev.levelUp.length && !ev.regained.length && !ev.levelDown.length && !ev.champion.length) {
    const goal = step.next ? fill(t('the level @D', 'уровня «@D»'), {D: app.diffLabel(step.next)}) : t('the Champion award', 'награды «Чемпион»');
    const bar = ` · ${step.after}/${step.required}`;
    if (step.kind === 'up' && step.after > step.before) events.push({kind: 'up', icon: 'up', title: t('+1 step', '+1 деление') + bar,
      text: fill(t('Threshold @U reached. Good games left to @G: @L.', 'Порог @U пройден. До @G осталось удачных партий: @L.'), {U: fmt(step.up), G: goal, L: Math.max(0, step.required - step.after)})});
    else if (step.kind === 'none') events.push({kind: 'step', icon: 'info', title: t('The bar is unchanged', 'Шкала без изменений') + bar,
      text: fill(t('A step needs a score of at least @U.', 'Для деления нужен результат не меньше @U.'), {U: fmt(step.up)})});
    else if (step.kind === 'down' && step.after < step.before) events.push({kind: 'down', icon: 'down', title: t('Weak game: −1 step', 'Слабая партия: −1 деление') + bar,
      text: fill(t('A score under @D takes a step back.', 'Результат меньше @D снимает деление.'), {D: fmt(step.down)})});
    // A weak game is only a warning when the level could really drop soon (systematic failure); otherwise neutral.
    else if (step.kind === 'down' && step.canDrop && step.weakStreak >= Math.max(2, step.streak - 2)) events.push({kind: 'down', icon: 'down', title: t('Weak game', 'Слабая партия') + bar,
      text: fill(t('Weak games in a row: @K of @S. At @S in a row the difficulty goes down.', 'Слабых партий подряд: @K из @S. При @S подряд сложность понизится.'), {K: step.weakStreak, S: step.streak})});
    else if (step.kind === 'down') events.push({kind: 'step', icon: 'info', title: t('The bar is unchanged', 'Шкала без изменений') + bar,
      text: fill(t('A step needs a score of at least @U.', 'Для деления нужен результат не меньше @U.'), {U: fmt(step.up)})});
  }
  const newDiff = DIFFICULTIES[storage.getProfile().progress[gameId]?.difficulty || 0];
  if (ev.levelUp.length) events.push({kind: 'up', icon: 'up', title: t('Difficulty up!', 'Сложность повышена!'), text: `${names(ev.levelUp)}: ${app.diffLabel(newDiff)}`});
  if (ev.regained.length) events.push({kind: 'up', icon: 'up', title: t('Level regained', 'Уровень возвращён'), text: names(ev.regained)});
  if (ev.levelDown.length) events.push({kind: 'down', icon: 'down', title: t('Difficulty lowered', 'Сложность понижена'),
    text: t('@S very weak results in a row. Two good games bring the level back.', '@S совсем слабых партий подряд. Две удачные партии вернут уровень.').replace('@S', String(ev.step?.streak || 5))});
  if (ev.opened.length) events.push({kind: 'open', icon: 'spark', title: t('New game unlocked', 'Открыта новая игра'), text: names(ev.opened)});
  if (ev.champion.length) events.push({kind: 'champ', icon: 'trophy', title: t('Champion!', 'Чемпион!'),
    text: `${names(ev.champion)}. ${t('The top difficulty is passed, the level is closed.', 'Высшая сложность пройдена, уровень закрыт.')}`});
  // A Champion opens the free-play Maximum of its game (FREE_ONLY).
  if (ev.champion.includes('sudoku')) events.push({kind: 'open', icon: 'spark', title: t('Sudoku Maximum is open', 'Открыт судоку «Максимум»'),
    text: t('In Games: harder grids without a time limit, with their own records and achievements. They do not change Brain Power.',
      'В разделе «Игры»: поля труднее, без ограничения времени, со своими рекордами и достижениями. На Brain Power они не влияют.')});
  if (ev.champion.includes('guess_who')) events.push({kind: 'open', icon: 'spark', title: t('Guess Who Maximum is open', 'Открыт «Максимум» в «Кто это?»'),
    text: t('In Games: 20 figures and a different pair of features in every round, with its own records. It does not change Brain Power.',
      'В разделе «Игры»: 20 фигур и в каждом раунде своя пара признаков, свои рекорды. На Brain Power не влияет.')});
  // Matches has no Maximum: free play goes on with the puzzles training did not get to (games/matches.js).
  if (ev.champion.includes('matches')) events.push({kind: 'open', icon: 'spark', title: t('More Matches in Games', 'Ещё «Спички» — в «Играх»'),
    text: t('Free play goes on with the puzzles that training did not show, up to the hardest ones.', 'Свободная игра продолжится задачами, которых не было в тренировке, — до самых трудных.')});
  if (ev.complete !== undefined) continueLabel = t('Finish training', 'Завершить тренировку');
  return {events, note, continueLabel};
}
