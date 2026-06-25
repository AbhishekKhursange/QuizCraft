/**
 * QuizCraft - timer.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Manages the quiz countdown timer.
 *
 * Features:
 *  - Accurate tick using Date.now() delta (not drift-prone setInterval)
 *  - Circular SVG progress ring
 *  - Color transitions: green → amber → red
 *  - Pulse + shake animation when low
 *  - Sound hooks (correct/warning/end)
 *  - Pause / Resume / Reset / Destroy
 *  - onTick, onWarning, onExpire callbacks
 *
 * Usage:
 *   const timer = new QuizTimer({
 *     duration: 600,           // seconds
 *     containerId: 'timer-wrap',
 *     onTick:    (remaining, pct) => { ... },
 *     onWarning: (remaining)      => { ... },  // fired once at warningAt
 *     onExpire:  ()               => { ... }
 *   });
 *   timer.start();
 */

'use strict';

class QuizTimer {

  // ─── Constructor ─────────────────────────────────────────────────────────────

  /**
   * @param {Object} options
   * @param {number}   options.duration      Total seconds for the timer
   * @param {string}   [options.containerId] ID of DOM element to render into
   * @param {number}   [options.warningAt]   Seconds remaining to fire warning (default: 20% of duration)
   * @param {number}   [options.criticalAt]  Seconds remaining to turn red (default: 10% of duration)
   * @param {Function} [options.onTick]      (remaining, percentage) => void
   * @param {Function} [options.onWarning]   (remaining) => void
   * @param {Function} [options.onExpire]    () => void
   */
  constructor(options = {}) {
    this.duration    = options.duration    || 600;
    this.containerId = options.containerId || 'qc-timer';
    this.warningAt   = options.warningAt   ?? Math.round(this.duration * 0.20);
    this.criticalAt  = options.criticalAt  ?? Math.round(this.duration * 0.10);

    // Callbacks
    this.onTick    = options.onTick    || null;
    this.onWarning = options.onWarning || null;
    this.onExpire  = options.onExpire  || null;

    // State
    this.remaining      = this.duration;
    this.isRunning      = false;
    this.isPaused       = false;
    this._rafId         = null;
    this._lastTimestamp = null;
    this._warningFired  = false;
    this._startTime     = null;
    this._pausedAt      = null;
    this._totalPaused   = 0;

    // DOM references (set in _render)
    this._container   = null;
    this._svgRing     = null;
    this._textEl      = null;
    this._labelEl     = null;

    // SVG ring geometry
    this._RADIUS      = 52;
    this._CIRCUMFERENCE = 2 * Math.PI * this._RADIUS;
  }

  // ─── Public API ──────────────────────────────────────────────────────────────

  /** Render the timer UI into the container and start ticking. */
  start() {
    this._render();
    this.isRunning     = true;
    this.isPaused      = false;
    this._startTime    = Date.now();
    this._lastTimestamp = this._startTime;
    this._loop();
    return this;
  }

  /** Pause the timer. */
  pause() {
    if (!this.isRunning || this.isPaused) return this;
    this.isPaused  = true;
    this._pausedAt = Date.now();
    if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = null; }
    this._container?.classList.add('qc-timer--paused');
    return this;
  }

  /** Resume a paused timer. */
  resume() {
    if (!this.isRunning || !this.isPaused) return this;
    this.isPaused     = false;
    this._totalPaused += Date.now() - (this._pausedAt || Date.now());
    this._pausedAt    = null;
    this._lastTimestamp = Date.now();
    this._container?.classList.remove('qc-timer--paused');
    this._loop();
    return this;
  }

  /** Fully stop and reset to original duration. */
  reset() {
    this._stop();
    this.remaining     = this.duration;
    this._warningFired = false;
    this._totalPaused  = 0;
    this._update();
    return this;
  }

  /** Stop and clean up. */
  destroy() {
    this._stop();
    if (this._container) {
      this._container.innerHTML = '';
    }
    return this;
  }

  /** How many seconds have elapsed (excluding paused time). */
  getElapsed() {
    return this.duration - this.remaining;
  }

  /** Set duration mid-quiz (e.g., difficulty adjustment). */
  setDuration(seconds) {
    const elapsed = this.getElapsed();
    this.duration  = seconds;
    this.remaining = Math.max(0, seconds - elapsed);
    this.warningAt = Math.round(seconds * 0.20);
    this.criticalAt = Math.round(seconds * 0.10);
    this._update();
    return this;
  }

  /** Add bonus seconds (e.g., correct answer reward). */
  addTime(seconds) {
    this.remaining = Math.min(this.duration, this.remaining + seconds);
    this._update();
    return this;
  }

  // ─── Core Loop ───────────────────────────────────────────────────────────────

  _loop() {
    if (!this.isRunning || this.isPaused) return;

    const now   = Date.now();
    const delta = (now - this._lastTimestamp) / 1000;
    this._lastTimestamp = now;

    this.remaining = Math.max(0, this.remaining - delta);
    this._update();

    // Fire warning callback (once)
    if (!this._warningFired && this.remaining <= this.warningAt) {
      this._warningFired = true;
      this._playWarningAnimation();
      this.onWarning?.(Math.ceil(this.remaining));
      this._playSound('warning');
    }

    if (this.remaining <= 0) {
      this._expire();
      return;
    }

    this._rafId = requestAnimationFrame(() => this._loop());
  }

  _expire() {
    this._stop();
    this.remaining = 0;
    this._update();
    this._container?.classList.add('qc-timer--expired');
    this._playSound('end');
    this.onExpire?.();
  }

  _stop() {
    this.isRunning = false;
    this.isPaused  = false;
    if (this._rafId) { cancelAnimationFrame(this._rafId); this._rafId = null; }
  }

  // ─── DOM Rendering ────────────────────────────────────────────────────────────

  _render() {
    this._container = document.getElementById(this.containerId);
    if (!this._container) {
      console.warn(`[Timer] Container #${this.containerId} not found`);
      return;
    }

    const size = this._RADIUS * 2 + 24; // Padding for stroke

    this._container.innerHTML = `
      <div class="qc-timer-wrap" role="timer" aria-label="Time remaining" aria-live="polite">
        <svg class="qc-timer-svg"
             width="${size}" height="${size}"
             viewBox="0 0 ${size} ${size}"
             xmlns="http://www.w3.org/2000/svg">

          <!-- Background track -->
          <circle
            class="qc-timer-track"
            cx="${size / 2}" cy="${size / 2}"
            r="${this._RADIUS}"
            fill="none"
            stroke-width="8"/>

          <!-- Progress ring -->
          <circle
            class="qc-timer-ring"
            cx="${size / 2}" cy="${size / 2}"
            r="${this._RADIUS}"
            fill="none"
            stroke-width="8"
            stroke-linecap="round"
            stroke-dasharray="${this._CIRCUMFERENCE}"
            stroke-dashoffset="0"
            transform="rotate(-90 ${size / 2} ${size / 2})"/>

          <!-- Time text -->
          <text class="qc-timer-text"
                x="${size / 2}" y="${size / 2 - 4}"
                text-anchor="middle"
                dominant-baseline="middle">
            ${this._formatTime(this.remaining)}
          </text>

          <!-- Label -->
          <text class="qc-timer-label"
                x="${size / 2}" y="${size / 2 + 18}"
                text-anchor="middle"
                dominant-baseline="middle">
            TIME
          </text>
        </svg>
      </div>`;

    this._svgRing  = this._container.querySelector('.qc-timer-ring');
    this._textEl   = this._container.querySelector('.qc-timer-text');
    this._labelEl  = this._container.querySelector('.qc-timer-label');

    this._update(); // Set initial state
  }

  // ─── DOM Update ───────────────────────────────────────────────────────────────

  _update() {
    const pct = this.remaining / this.duration;

    // Ring progress
    if (this._svgRing) {
      const offset = this._CIRCUMFERENCE * (1 - pct);
      this._svgRing.style.strokeDashoffset = offset;
      this._svgRing.style.stroke           = this._getColor(pct);
    }

    // Time text
    if (this._textEl) {
      this._textEl.textContent = this._formatTime(this.remaining);
    }

    // State classes on container
    if (this._container) {
      this._container.classList.toggle('qc-timer--warning',  this.remaining <= this.warningAt  && this.remaining > this.criticalAt);
      this._container.classList.toggle('qc-timer--critical', this.remaining <= this.criticalAt && this.remaining > 0);
    }

    // Tick callback
    this.onTick?.(Math.ceil(this.remaining), pct);
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  /**
   * Format seconds → MM:SS
   * @param {number} seconds
   * @returns {string}
   */
  _formatTime(seconds) {
    const s = Math.ceil(seconds);
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }

  /**
   * Color gradient: green (1.0) → yellow (0.5) → orange (0.2) → red (0.0)
   * @param {number} pct 0–1
   * @returns {string} hex color
   */
  _getColor(pct) {
    if (pct > 0.5) return '#22c55e';       // green
    if (pct > 0.20) return '#f59e0b';      // amber
    if (pct > 0.10) return '#f97316';      // orange
    return '#ef4444';                       // red
  }

  /** Trigger CSS warning animation (pulse + shake) */
  _playWarningAnimation() {
    if (!this._container) return;
    this._container.classList.add('qc-timer--shake');
    setTimeout(() => this._container?.classList.remove('qc-timer--shake'), 600);
  }

  /**
   * Play a sound effect via the global SoundManager (defined in app.js).
   * @param {'correct'|'wrong'|'warning'|'end'} type
   */
  _playSound(type) {
    if (window.SoundManager) {
      window.SoundManager.play(type);
    }
  }
}

// ─── Timer Configuration Presets ─────────────────────────────────────────────
/**
 * Returns timer duration (seconds) based on difficulty and topic size.
 * @param {'easy'|'medium'|'hard'} difficulty
 * @param {number} questionCount
 * @returns {number} seconds
 */
function getTimerDuration(difficulty, questionCount) {
  const secondsPerQuestion = {
    easy:   30,
    medium: 45,
    hard:   60
  };
  const base = (secondsPerQuestion[difficulty] || 45) * questionCount;
  // Interview mode: stricter (70% of normal time)
  return base;
}

/**
 * Interview mode: 70% of standard time, minimum 120s.
 */
function getInterviewTimerDuration(difficulty, questionCount) {
  return Math.max(120, Math.round(getTimerDuration(difficulty, questionCount) * 0.7));
}

// ─── Export ───────────────────────────────────────────────────────────────────
window.QuizTimer             = QuizTimer;
window.getTimerDuration      = getTimerDuration;
window.getInterviewTimerDuration = getInterviewTimerDuration;
