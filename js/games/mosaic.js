// Mosaic: find the rules of a 3 × 3 table of figures and pick the figure of its empty cell. The puzzles, their single
// answer and the prices — mosaic-model.js; the drawing of a figure — mosaic-figure.js. The answers stand in the footer, near
// the thumb. After a mistake (and after a right answer, on request) a card under the table solves the puzzle: every rule in
// words, the same rule shown alone in all three rows, and what the player's figure did not fit. The clock waits.
import { RestoredGame, tr, escapeHTML } from './restored-game.js';
import { createRandom } from '../original.js';
import { audio } from '../audio.js';
import { i18n } from '../i18n.js';
import { icon } from '../core/icons.js';
import { fmt } from '../core/dom.js';
import { figureSVG, traitSVG } from './mosaic-figure.js';
import * as M from './mosaic-model.js';

const NEXT_MS = 2000, TAP_MS = 450;   // a right answer stands in the table for a moment («Why?» can be tapped), then the next puzzle comes by itself, or at a tap

// What a rule of a table says, under the heading «In every row». Exact steps: «more is filled every time»
// was true for a wrong answer that skipped a step (24 December).
const NAMES = {shape: () => tr('Форма', 'Shape'), fill: () => tr('Закраска', 'Filling'), count: () => tr('Количество', 'Number'), spot: () => tr('Точка', 'Dot'), size: () => tr('Размер', 'Size')};
const RULES = {
  shape: {three: () => tr('те же три формы в разном порядке', 'the same three shapes in a different order'), same: () => tr('во всей строке одна и та же', 'the same in the whole row')},
  fill: {up: () => tr('каждый раз на треть больше', 'a third more is filled every time'), down: () => tr('каждый раз на треть меньше', 'a third less is filled every time'),
    three: () => tr('те же три вида закраски в разном порядке', 'the same three fillings in a different order'), same: () => tr('во всей строке одинаковая', 'the same filling in the whole row')},
  count: {up: () => tr('каждый раз на одну фигуру больше', 'one figure more every time'), down: () => tr('каждый раз на одну фигуру меньше', 'one figure less every time'),
    three: () => tr('те же три числа в разном порядке', 'the same three numbers in a different order'), same: () => tr('во всей строке одинаковое', 'the same number in the whole row'),
    sum: () => tr('в третьей клетке столько фигур, сколько в первых двух вместе', 'the third cell has as many figures as the first two together')},
  spot: {up: () => tr('каждый раз в следующем углу по часовой стрелке', 'one corner further every time, clockwise'), down: () => tr('каждый раз в следующем углу против часовой стрелки', 'one corner further every time, counterclockwise'),
    same: () => tr('во всей строке в одном и том же углу', 'in the same corner in the whole row')},
  size: {up: () => tr('каждый раз крупнее', 'bigger every time'), down: () => tr('каждый раз мельче', 'smaller every time'),
    three: () => tr('все три размера в разном порядке', 'all three sizes in a different order'), same: () => tr('во всей строке одинаковый', 'the same size in the whole row')},
};
const ruleText = ({attr, kind}) => RULES[attr][kind]();
// The signs between the three cells of a row: 1 + 2 = 3, a → b → c, a = a = a; the same three in another order have none.
const SIGNS = {up: ['→', '→'], down: ['→', '→'], sum: ['+', '='], same: ['=', '='], three: ['', '']};
const WORDS = {
  shape: () => [tr('круг', 'circle'), tr('квадрат', 'square'), tr('треугольник', 'triangle'), tr('звезда', 'star'), tr('крест', 'cross'), tr('ромб', 'diamond')],
  fill: () => [tr('без закраски', 'not filled'), tr('закраска на треть', 'one third filled'), tr('закраска на две трети', 'two thirds filled'), tr('полная закраска', 'completely filled')],
  spot: () => [tr('точка слева вверху', 'dot at the upper left'), tr('точка справа вверху', 'dot at the upper right'), tr('точка справа внизу', 'dot at the lower right'), tr('точка слева внизу', 'dot at the lower left')],
  size: () => [tr('маленький размер', 'small size'), tr('средний размер', 'medium size'), tr('большой размер', 'large size')],
};

export class MosaicGame extends RestoredGame {
  id = 'mosaic';
  get title() { return tr('Узоры', 'Mosaic'); }
  // p1 … p8 — the seconds of every puzzle, negative for a wrong answer: the achievement «in a row» reads the order of the
  // answers from them, and they check the player model (tools/analysis/train_balance_mosaic.mjs).
  feats() {
    return {perfect: this.wrong === 0 && this.right > 0, mistakes: this.wrong,
      ...Object.fromEntries(this.log.map((e, i) => [`p${i + 1}`, e.right ? Math.max(1, e.seconds) : -Math.max(1, e.seconds)]))};
  }

  // The time stands on the pause, so the table and the answers are covered.
  get isPaused() { return this._paused; }
  set isPaused(value) { this._paused = value; this.syncPause(); }

  async init(difficulty = 'easy') {
    if (!await this.begin(difficulty)) return;
    const d = Math.min(this.diff, 2);
    this.levels = M.levelParams(this.original[`mo_lev_${d}`]);
    this.prices = M.prices(this.original.mo_results, d);
    this.rand = createRandom(Date.now());
    this.index = 0; this.right = 0; this.wrong = 0; this.log = [];
    this.render();
    this.startPuzzle();
    this.tick(() => {
      if (this.phase !== 'think') return;   // the explanation costs nothing
      this.elapsed++; this.setClock(); this.count();
    });
    this.onKey = event => {
      const n = Number(event.key) - 1;
      if (this.playable && this.phase === 'think' && !event.ctrlKey && !event.metaKey && !event.altKey && n >= 0 && n < this.puzzle.options.length) this.choose(n);
    };
    document.addEventListener('keydown', this.onKey);
  }

  render() {
    this.frame(this.title, `
      <div class="board mo-board" data-board>
        <div class="mo-head" aria-live="polite"><span data-head></span><span class="mo-sub" data-sub></span></div>
        <div class="mo-body"><div class="mo-table" data-table role="group" aria-label="${escapeHTML(tr('Таблица 3 на 3, последняя клетка пустая', 'A table of 3 by 3, the last cell is empty'))}"></div><div class="mo-mine" data-mine></div></div>
        <div class="mo-mask" aria-hidden="true">${escapeHTML(i18n.t('Paused', 'Пауза'))}</div>
      </div><div class="mo-why" data-why></div>`, '<div class="mo-foot" data-foot></div>');
    const q = sel => this.container.querySelector(sel);
    this.screen = q('[data-game]'); this.board = q('[data-board]'); this.table = q('[data-table]'); this.foot = q('[data-foot]'); this.why = q('[data-why]'); this.mine = q('[data-mine]');
    this.setClock(0);
    this.syncPause();
  }

  count() { this.score = M.totalScore(this.right, this.wrong, this.elapsed, this.prices); this.updateScore(); }

  startPuzzle(puzzle = M.createPuzzle(this.levels[this.index], this.rand)) {
    this.puzzle = puzzle;
    this.small = this.puzzle.rules.some(r => r.attr === 'count');
    this.startedSec = this.elapsed;
    this.phase = 'think';
    this.screen.classList.remove('is-why');
    this.why.innerHTML = ''; this.mine.innerHTML = '';
    this.board.onclick = this.foot.onclick = null;
    this.setStatus(`${this.index + 1} / ${this.levels.length}`);
    // The number of the rules says when all of them are found: without it a player picks a figure by the first one.
    this.say(tr('Какой фигуры не хватает?', 'Which figure is missing?'), tr('Правил в таблице: %d', 'Rules in the table: %d').replace('%d', this.puzzle.rules.length));
    this.table.innerHTML = this.puzzle.cells.map((f, i) => (i < 8
      ? `<div class="mo-cell" role="img" aria-label="${escapeHTML(this.describe(f))}">${figureSVG(f, this.small)}</div>`
      : `<div class="mo-cell is-empty" data-empty>?</div>`)).join('');
    this.foot.innerHTML = `<div class="mo-options">${this.puzzle.options.map((f, i) =>
      `<button class="mo-option" data-option="${i}" aria-label="${escapeHTML(`${i + 1}. ${this.describe(f)}`)}">${figureSVG(f, this.small)}</button>`).join('')}</div>`;
    this.foot.querySelectorAll('[data-option]').forEach(el => { el.onclick = () => this.choose(Number(el.dataset.option)); });
    this.syncPause();
  }

  say(head, sub = '') {
    this.container.querySelector('[data-head]').textContent = head;
    this.container.querySelector('[data-sub]').textContent = sub;
  }

  // The figure in words: only what can change in this table.
  describe(f) {
    const ruled = new Set(this.puzzle.rules.map(r => r.attr)), parts = [WORDS.shape()[f.shape], WORDS.fill()[f.fill]];
    if (ruled.has('count')) parts.unshift(String(f.count + 1));
    if (ruled.has('size')) parts.push(WORDS.size()[f.size]);
    if (f.spot >= 0) parts.push(WORDS.spot()[f.spot]);
    return parts.join(', ');
  }

  choose(i) {
    if (!this.playable || this.phase !== 'think') return;
    const right = i === this.puzzle.answer;
    this.log.push({right, seconds: this.elapsed - this.startedSec});
    if (right) { this.right++; audio.play('good'); } else { this.wrong++; audio.play('wrong'); }
    this.gain(right ? this.prices.right : this.prices.wrong);
    this.count();
    this.phase = 'review';
    const empty = this.table.querySelector('[data-empty]'), answer = this.puzzle.cells[8];
    empty.className = `mo-cell ${right ? 'is-right' : 'is-answer'}`;
    empty.setAttribute('role', 'img'); empty.setAttribute('aria-label', this.describe(answer));
    empty.innerHTML = figureSVG(answer, this.small);
    if (!right) { this.say(tr('Ошибка. Верный ответ в зелёной рамке', 'Wrong. The right answer is in the green frame')); this.explain(this.puzzle.options[i]); return; }
    this.foot.querySelectorAll('[data-option]').forEach((el, k) => { el.disabled = true; el.classList.toggle('is-right', k === i); });
    this.say(tr('Верно!', 'Right!'));
    // A lucky guess is right too: the solution can be read before the next puzzle comes.
    this.why.innerHTML = `<button class="btn btn-sm" data-solve>${escapeHTML(tr('Почему?', 'Why?'))}</button>`;
    this.why.querySelector('[data-solve]').onclick = () => { if (this.playable && !this.solved) { audio.play('click'); this.explain(); } };
    this.solved = false;
    const index = this.index, go = () => { if (!this.solved && this.index === index) this.next(); };
    this.defer(go, NEXT_MS);
    this.defer(() => { if (this.index === index && !this.solved) this.board.onclick = this.foot.onclick = go; }, TAP_MS);
  }

  // The solution under the table. mine — the wrong figure of the player: every rule says if that figure fits it.
  explain(mine = null) {
    const {rules, cells} = this.puzzle, shape = (mine || cells[8]).shape, broken = rules.filter(r => mine && mine[r.attr] !== cells[8][r.attr]).length;
    const fits = r => !mine || mine[r.attr] === cells[8][r.attr], trait = (r, f, cls = '') => `<span class="mo-trait ${cls}">${traitSVG(r.attr, f, shape)}</span>`;
    // Why the player's value does not fit: a wrong answer often looks right to the one who chose it («but it is one of the three»).
    const reason = ({attr, kind}) => {
      const [a, b, c] = [cells[6], cells[7], mine].map(f => f[attr]), n = M.ATTRS[attr];
      if (kind === 'three') return a === c || b === c ? tr('уже есть в этой строке', 'already in this row') : tr('нет в строках выше', 'not in the rows above');
      if (kind === 'same') return tr('не как в этой строке', 'not like the rest of the row');
      if (kind === 'sum') return `${a + 1} + ${b + 1} = ${a + b + 2}`;
      if (b === c) return tr('как в клетке слева', 'same as the cell before');
      const forward = attr === 'spot' ? (c - b + n) % n !== (kind === 'up' ? n - 1 : 1) : (c > b) === (kind === 'up');
      return forward ? tr('пропущен шаг', 'a step is skipped') : tr('не в ту сторону', 'goes the wrong way');
    };
    // The table again with this attribute alone; the signs stand between its columns.
    const proof = r => [0, 1, 2].map(n => [0, 1, 2].map(c => `<i>${c ? SIGNS[r.kind][c - 1] : ''}</i>${trait(r, cells[n * 3 + c], n === 2 && c === 2 ? 'is-answer' : '')}`).join('')).join('');
    this.solved = true;
    this.screen.classList.add('is-why');
    if (mine) this.mine.innerHTML = `<span class="mo-option is-wrong" role="img" aria-label="${escapeHTML(this.describe(mine))}">${figureSVG(mine, this.small)}</span>
      <p><b>${escapeHTML(tr('Ваш ответ', 'Your answer'))}</b>${rules.length > 1 ? escapeHTML(tr('Нарушено правил: %d из %d', 'Rules broken: %d of %d').replace(/%d (\S+) %d/, `${broken}\u00a0$1\u00a0${rules.length}`)) : ''}</p>`;
    this.why.innerHTML = `<div class="mo-card"><p class="mo-lead">${escapeHTML(tr('В каждой строке:', 'In every row:'))}</p>
      <ol>${[...rules].sort((a, b) => fits(a) - fits(b)).map(r => `<li class="${fits(r) ? 'is-ok' : 'is-bad'}">
        ${icon(fits(r) ? 'check' : 'close', 16).outerHTML}<p><b>${escapeHTML(NAMES[r.attr]())}</b>${i18n.getLang() === 'fr' ? '\u00a0' : ''}: ${escapeHTML(ruleText(r))}</p>
        <div class="mo-proof" aria-hidden="true">${proof(r)}</div>
        ${fits(r) ? '' : `<p class="mo-miss"><span>${escapeHTML(tr('Нужно', 'Needed'))} ${trait(r, cells[8], 'is-answer')}</span><span>${escapeHTML(tr('У вас', 'You chose'))} ${trait(r, mine, 'is-wrong')}</span> <em>${escapeHTML(reason(r))}</em></p>`}</li>`).join('')}</ol></div>`;
    const last = this.index >= this.levels.length - 1;
    this.foot.innerHTML = `<button class="btn btn-primary btn-block btn-lg" data-next>${last ? `${icon('check').outerHTML}${escapeHTML(i18n.t('Result', 'Результат'))}` : `${escapeHTML(i18n.t('Next', 'Далее'))}${icon('chevron').outerHTML}`}</button>`;
    const button = this.foot.querySelector('[data-next]');
    // it comes up where the answers were: the second tap of a double tap must not close the explanation unseen
    button.classList.add('is-fresh'); setTimeout(() => button.classList.remove('is-fresh'), 450);
    button.onclick = () => { if (this.playable) { audio.play('click'); this.next(); } };
    button.focus({preventScroll: true});
  }

  next() {
    if (!this.playable || this.phase !== 'review') return;
    if (++this.index >= this.levels.length) { this.finishGame(); return; }
    this.startPuzzle();
  }

  syncPause() {
    const hidden = Boolean(this._paused) && !this.finished && this.phase === 'think';
    this.board?.classList.toggle('is-masked', hidden);
    this.foot?.classList.toggle('is-masked', hidden);
  }

  finishGame() {
    const p = this.prices;
    this.finish(M.totalScore(this.right, this.wrong, this.elapsed, p), null, {items: [
      {title: i18n.t('Right Answers'), text: `${this.right} x ${fmt(p.right)}`, result: this.right * p.right},
      {title: i18n.t('Wrong Answers'), text: `${this.wrong} x ${fmt(p.wrong)}`, result: this.wrong * p.wrong},
      {title: i18n.t('Time Penalty'), text: `${this.elapsed} x ${fmt(p.second)}`, result: this.elapsed * p.second},
    ]});
  }

  destroy() {
    super.destroy();
    document.removeEventListener('keydown', this.onKey);
  }
}
