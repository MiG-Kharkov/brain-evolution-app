// Tracking: a few of the identical balls light up, then all of them move; when they stop, the player points at the ones
// that lit up. The motion and the prices — tracking-model.js; here — the screen, the phases of a round and the pause.
//   show    the marked balls are lit, nothing moves          move    all balls are alike and move
//   answer  one tap = one try, right or wrong                review  the balls that were missed are marked
import { RestoredGame, tr, escapeHTML } from './restored-game.js';
import { createRandom } from '../original.js';
import { audio } from '../audio.js';
import { i18n } from '../i18n.js';
import { icon } from '../core/icons.js';
import { fmt } from '../core/dom.js';
import * as M from './tracking-model.js';

const SHOW_MS = 2200, FADE_MS = 350, REVIEW_MS = 450, HOLD_MS = 900;

export class TrackingGame extends RestoredGame {
  id = 'tracking';
  get title() { return tr('Слежение', 'Tracking'); }
  // held — the most balls followed in a round without a mistake; r1 … r8 — the right balls of every round, for checking the
  // player model (tools/analysis/train_balance_tracking.mjs).
  feats() {
    return {perfect: this.wrong === 0 && this.right > 0, mistakes: this.wrong, held: this.held,
      ...Object.fromEntries(this.log.map((right, i) => [`r${i + 1}`, right]))};
  }

  get isPaused() { return this._paused; }
  set isPaused(value) {
    const was = this._paused;
    this._paused = value;
    this.syncPause();
    if (was && !value) this.resumeRound();
  }

  async init(difficulty = 'easy') {
    if (!await this.begin(difficulty)) return;
    const d = Math.min(this.diff, 2);
    this.levels = M.levelParams(this.original[`tr_lev_${d}`]);
    this.prices = M.prices(this.original.tr_results, d);
    this.rand = createRandom(Date.now());
    this.roundIndex = 0; this.right = 0; this.wrong = 0; this.held = 0; this.log = []; this.redealt = false;
    this.render();
    this.startRound();
    this.tick(() => { this.elapsed++; this.setClock(); });
    // The app went to the background while the balls moved: they are lost anyway, so the game waits on the pause sheet.
    this.onHide = () => { if (document.hidden && this.playable && ['show', 'move'].includes(this.phase)) this.menu(); };
    document.addEventListener('visibilitychange', this.onHide);
  }

  render() {
    this.frame(this.title, `
      <div class="board trk-board" data-board>
        <div class="trk-head" data-head aria-live="polite"></div>
        <div class="trk-field" data-field role="group" tabindex="-1" aria-label="${escapeHTML(tr('Поле с шарами', 'Field with the balls'))}">
          <div class="trk-mask" aria-hidden="true">${escapeHTML(i18n.t('Paused', 'Пауза'))}</div>
        </div>
        <div class="trk-meta" data-meta aria-hidden="true"></div>
      </div>`,
      `<button class="btn btn-primary btn-block btn-lg" data-action></button>`);
    const q = sel => this.container.querySelector(sel);
    this.board = q('[data-board]'); this.field = q('[data-field]'); this.action = q('[data-action]');
    this.field.onclick = event => this.tapAt(event);
    this.action.onclick = () => this.next();
    this.resizer = new ResizeObserver(() => this.place());
    this.resizer.observe(this.field);
    this.setClock(0);
    this.syncPause();
  }

  startRound(round = null) {
    this.spec = this.levels[this.roundIndex];
    this.round = round || M.createRound(this.spec, this.rand);
    this.motion = M.startMotion(this.round);
    this.found = new Set(); this.crossed = new Set(); this.tries = this.spec.targets;
    this.field.querySelectorAll('.trk-ball').forEach(el => el.remove());
    this.balls = this.round.balls.map((_, i) => {
      const el = document.createElement('button');
      el.className = 'trk-ball'; el.dataset.ball = i; el.tabIndex = -1;
      el.style.width = `${2 * this.spec.radius / M.FIELD.w * 100}%`;
      el.innerHTML = '<span class="trk-face" aria-hidden="true"></span>';
      this.field.append(el);
      return el;
    });
    this.place();
    this.setStatus(`${this.roundIndex + 1} / ${this.levels.length}`);
    this.show();
  }

  show() {
    this.setPhase('show');
    this.later(SHOW_MS, () => {
      this.setPhase('move');
      this.later(FADE_MS, () => this.run());
    });
  }

  // One pending step of the round at a time: a new one cancels the one before.
  later(ms, callback) {
    const id = this.stepId = (this.stepId || 0) + 1;
    this.defer(() => { if (id === this.stepId) callback(); }, ms);
  }

  run() {
    let last = performance.now(), spare = 0;
    const generation = this.generation, frame = now => {
      if (generation !== this.generation || this.phase !== 'move') return;
      this.raf = requestAnimationFrame(frame);
      if (!this.playable || document.hidden) { last = now; return; }
      spare += Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;   // a late frame slows the balls, it does not make them jump
      while (spare >= M.STEP && this.motion.step < this.round.steps) { M.advance(this.round, this.motion); spare -= M.STEP; }
      this.place();
      if (this.motion.step >= this.round.steps) this.setPhase('answer');
    };
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(frame);
  }

  place() {
    if (!this.balls || !this.motion) return;
    const scale = this.field.clientWidth / M.FIELD.w, r = this.spec.radius;
    this.motion.balls.forEach((b, i) => { this.balls[i].style.transform = `translate3d(${((b.x - r) * scale).toFixed(2)}px, ${((b.y - r) * scale).toFixed(2)}px, 0)`; });
  }

  // The pause hides the balls. While the marked ones are lit, they light up anew afterwards. While the balls move, the first
  // pause of a game deals the round again; after a later one the same balls stand still for a moment and go on, so that a
  // pause is no way to throw a lost round away.
  resumeRound() {
    if (this.destroyed || this.finished || !this.round) return;
    if (this.phase === 'show') this.show();
    else if (this.phase === 'move') {
      if (!this.redealt) { this.redealt = true; this.startRound(); } else { this.phase = 'move'; cancelAnimationFrame(this.raf); this.later(HOLD_MS, () => this.run()); }
    }
  }

  setPhase(phase) {
    this.phase = phase;
    this.board.dataset.phase = phase;
    this.updateBalls(); this.updateHead(); this.updateMeta(); this.updateAction(); this.syncPause();
  }

  tapAt(event) {
    if (!this.playable || this.phase !== 'answer') return;
    let i;
    if (event.detail === 0) i = Number(event.target.closest('[data-ball]')?.dataset.ball ?? -1);   // Enter or Space on a ball
    else {
      const box = this.field.getBoundingClientRect(), scale = box.width / M.FIELD.w;
      i = M.ballAt(this.motion.balls, this.spec.radius, (event.clientX - box.left) / scale, (event.clientY - box.top) / scale);
    }
    if (i < 0 || this.found.has(i) || this.crossed.has(i)) return;
    const right = this.round.targets.has(i);
    (right ? this.found : this.crossed).add(i);
    this.tries--;
    if (right) { this.right++; audio.play('good'); } else { this.wrong++; audio.play('wrong'); }
    this.score = M.totalScore(this.right, this.wrong, this.prices);
    this.gain(right ? this.prices.right : this.prices.wrong);
    this.updateScore();
    if (this.tries > 0) { this.updateBalls(); this.updateHead(); this.updateMeta(); return; }
    this.log.push(this.found.size);
    if (!this.crossed.size) this.held = Math.max(this.held, this.spec.targets);
    this.phase = 'done';
    this.updateBalls(); this.updateMeta();
    this.later(REVIEW_MS, () => this.setPhase('review'));
  }

  next() {
    if (!this.playable || this.phase !== 'review') return;
    audio.play('click');
    if (++this.roundIndex >= this.levels.length) { this.finishGame(); return; }
    this.field.focus({preventScroll: true});
    this.startRound();
  }

  updateBalls() {
    const lit = this.phase === 'show', over = this.phase === 'review';
    this.balls.forEach((el, i) => {
      const target = this.round.targets.has(i), found = this.found.has(i), crossed = this.crossed.has(i), missed = over && target && !found;
      el.classList.toggle('is-lit', lit && target);
      el.classList.toggle('is-found', found);
      el.classList.toggle('is-crossed', crossed);
      el.classList.toggle('is-missed', missed);
      el.firstElementChild.innerHTML = found ? icon('check', 16).outerHTML : crossed ? icon('close', 16).outerHTML : (lit && target) || missed ? icon('star', 16).outerHTML : '';
      el.tabIndex = this.phase === 'answer' ? 0 : -1;
      const mark = found ? tr('верно', 'right') : crossed ? tr('ошибка', 'mistake') : missed ? tr('не найдено', 'missed') : lit && target ? tr('запомнить', 'remember') : '';
      el.setAttribute('aria-label', `${tr('Шар', 'Ball')} ${i + 1}${mark ? ` (${mark})` : ''}`);
    });
  }

  updateHead() {
    const head = this.container.querySelector('[data-head]'), lost = this.spec.targets - this.found.size;
    head.textContent = {
      show: `${tr('Запомните шары', 'Remember the balls')}: ${this.spec.targets}`,
      move: tr('Следите за ними', 'Follow them'),
      answer: `${tr('Где они? Осталось', 'Where are they? Left')}: ${this.tries}`,
      review: lost ? `${tr('Потеряно', 'Lost')}: ${lost}` : tr('Все найдены!', 'All found!'),
    }[this.phase] || head.textContent;
  }

  updateMeta() {
    const done = [...Array(this.found.size).fill('ok'), ...Array(this.crossed.size).fill('bad')];
    this.container.querySelector('[data-meta]').innerHTML = Array.from({length: this.spec.targets}, (_, i) => `<i class="${done[i] || ''}"></i>`).join('');
  }

  updateAction() {
    const last = this.roundIndex >= this.levels.length - 1, idle = this.phase !== 'review';
    this.action.classList.toggle('is-idle', idle);
    this.action.tabIndex = idle ? -1 : 0;
    this.action.innerHTML = last ? `${icon('check').outerHTML}${escapeHTML(i18n.t('Result', 'Результат'))}` : `${escapeHTML(i18n.t('Next', 'Далее'))}${icon('chevron').outerHTML}`;
  }

  syncPause() {
    this.board?.classList.toggle('is-masked', Boolean(this._paused) && !this.finished && ['show', 'move'].includes(this.phase));
  }

  finishGame() {
    const p = this.prices, all = this.right + this.wrong;
    this.finish(M.totalScore(this.right, this.wrong, p), null, {items: [
      {title: i18n.t('Right Answers'), text: `${this.right} ${tr('из', 'of')} ${all}`, result: this.right * p.right},
      {title: i18n.t('Wrong Answers'), text: `${this.wrong} x ${fmt(p.wrong)}`, result: this.wrong * p.wrong},
    ]});
  }

  destroy() {
    super.destroy();
    cancelAnimationFrame(this.raf);
    this.resizer?.disconnect();
    document.removeEventListener('visibilitychange', this.onHide);
  }
}
