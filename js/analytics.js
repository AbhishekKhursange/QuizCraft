/**
 * QuizCraft - analytics.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders the Analytics Dashboard using pure Canvas API.
 *
 * Charts:
 *   1. Donut  – Overall accuracy (correct / wrong / skipped)
 *   2. Bar    – Topic-wise average scores
 *   3. Line   – 7-day performance trend
 *   4. Radar  – Category strength map
 *   5. Gauge  – Overall performance meter
 *
 * Also renders:
 *   - Recent attempts table
 *   - Weak / Strong topic cards
 *   - Admin summary cards (total users simulated, attempts, popular topics)
 *
 * Depends on: storage.js
 */

'use strict';

const Analytics = (() => {

  // ─── Color Palette ───────────────────────────────────────────────────────────
  const COLORS = {
    primary:   '#6366f1',
    success:   '#22c55e',
    warning:   '#f59e0b',
    danger:    '#ef4444',
    info:      '#06b6d4',
    purple:    '#a855f7',
    pink:      '#ec4899',
    orange:    '#f97316',
    teal:      '#14b8a6',
    lime:      '#84cc16',
    bg:        'rgba(255,255,255,0.05)',
    track:     'rgba(255,255,255,0.1)',
    text:      '#e2e8f0',
    subtext:   '#94a3b8',
    grid:      'rgba(255,255,255,0.08)'
  };

  const TOPIC_COLORS = [
    '#6366f1','#22c55e','#f59e0b','#ef4444','#06b6d4',
    '#a855f7','#ec4899','#f97316','#14b8a6','#84cc16',
    '#3b82f6','#d946ef','#10b981','#f43f5e','#8b5cf6'
  ];

  // ─── Canvas Utilities ─────────────────────────────────────────────────────────

  function _getCtx(canvasId) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) { console.warn(`[Analytics] Canvas #${canvasId} not found`); return null; }
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width  = rect.width  * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx._w = rect.width;
    ctx._h = rect.height;
    return ctx;
  }

  function _clearCanvas(ctx) {
    ctx.clearRect(0, 0, ctx._w, ctx._h);
  }

  function _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ─── 1. Donut Chart – Accuracy Breakdown ─────────────────────────────────────

  /**
   * Draw a donut chart showing correct / wrong / skipped distribution.
   * @param {string} canvasId
   * @param {{ correct, wrong, skipped }} data
   */
  function drawDonut(canvasId, data) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return;
    _clearCanvas(ctx);

    const { correct = 0, wrong = 0, skipped = 0 } = data;
    const total = correct + wrong + skipped;

    const cx = ctx._w / 2;
    const cy = ctx._h / 2;
    const outerR = Math.min(cx, cy) - 20;
    const innerR = outerR * 0.62;

    if (total === 0) {
      _drawEmptyState(ctx, 'No quiz data yet');
      return;
    }

    const segments = [
      { value: correct,  color: COLORS.success, label: 'Correct'  },
      { value: wrong,    color: COLORS.danger,  label: 'Wrong'    },
      { value: skipped,  color: COLORS.warning, label: 'Skipped'  }
    ].filter(s => s.value > 0);

    let startAngle = -Math.PI / 2;
    const gap = 0.04;

    segments.forEach(seg => {
      const sweep = (seg.value / total) * (Math.PI * 2) - gap;

      // Outer arc
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, outerR, startAngle, startAngle + sweep);
      ctx.closePath();

      // Gradient fill
      const grad = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
      grad.addColorStop(0, seg.color + 'aa');
      grad.addColorStop(1, seg.color);
      ctx.fillStyle = grad;
      ctx.fill();

      startAngle += sweep + gap;
    });

    // Inner hole (clear)
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fillStyle = 'transparent';
    ctx.fill();

    // Punch hole
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    // Center text
    const accuracy = total > 0 ? Math.round((correct / total) * 100) : 0;
    ctx.fillStyle = COLORS.text;
    ctx.font      = `bold ${Math.round(outerR * 0.38)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`${accuracy}%`, cx, cy + 6);
    ctx.font      = `${Math.round(outerR * 0.16)}px Inter, sans-serif`;
    ctx.fillStyle = COLORS.subtext;
    ctx.fillText('Accuracy', cx, cy + outerR * 0.34);

    // Legend
    const legendY = ctx._h - 28;
    const legendItems = [
      { label: `Correct (${correct})`,  color: COLORS.success },
      { label: `Wrong (${wrong})`,      color: COLORS.danger  },
      { label: `Skipped (${skipped})`,  color: COLORS.warning }
    ];
    const itemW = ctx._w / 3;
    legendItems.forEach((item, i) => {
      const x = i * itemW + itemW / 2;
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(x - 30, legendY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = COLORS.subtext;
      ctx.font      = '11px Inter, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(item.label, x - 21, legendY + 4);
    });
  }

  // ─── 2. Bar Chart – Topic-wise Scores ────────────────────────────────────────

  /**
   * Draw a horizontal bar chart for topic average scores.
   * @param {string} canvasId
   * @param {Array<{ topic: string, avgScore: number, attempts: number }>} topics
   */
  function drawTopicBars(canvasId, topics) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return;
    _clearCanvas(ctx);

    if (!topics || topics.length === 0) {
      _drawEmptyState(ctx, 'Complete quizzes to see topic performance');
      return;
    }

    const padL  = 130, padR = 60, padT = 20, padB = 30;
    const W     = ctx._w - padL - padR;
    const H     = ctx._h - padT - padB;
    const items = topics.slice(0, 10); // Max 10
    const barH  = Math.min(28, (H / items.length) - 8);
    const gap   = (H - barH * items.length) / (items.length + 1);

    // X axis grid lines
    [0, 25, 50, 75, 100].forEach(pct => {
      const x = padL + (pct / 100) * W;
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth   = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + H);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = COLORS.subtext;
      ctx.font      = '10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${pct}`, x, padT + H + 16);
    });

    items.forEach((item, i) => {
      const y   = padT + gap * (i + 1) + barH * i;
      const barW = (item.avgScore / 100) * W;
      const color = item.avgScore >= 80 ? COLORS.success
                  : item.avgScore >= 60 ? COLORS.warning
                  : COLORS.danger;

      // Track bar
      _roundRect(ctx, padL, y, W, barH, 4);
      ctx.fillStyle = COLORS.track;
      ctx.fill();

      // Score bar (animated via CSS; drawn at full width here)
      if (barW > 0) {
        _roundRect(ctx, padL, y, barW, barH, 4);
        const grad = ctx.createLinearGradient(padL, 0, padL + W, 0);
        grad.addColorStop(0, color + '99');
        grad.addColorStop(1, color);
        ctx.fillStyle = grad;
        ctx.fill();
      }

      // Topic label
      ctx.fillStyle = COLORS.text;
      ctx.font      = `${Math.min(12, barH * 0.6)}px Inter, sans-serif`;
      ctx.textAlign = 'right';
      const label   = item.topic.length > 14 ? item.topic.slice(0, 13) + '…' : item.topic;
      ctx.fillText(label, padL - 8, y + barH / 2 + 4);

      // Score label
      ctx.fillStyle = COLORS.text;
      ctx.font      = `bold ${Math.min(11, barH * 0.55)}px Inter, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(`${item.avgScore}%`, padL + barW + 6, y + barH / 2 + 4);
    });
  }

  // ─── 3. Line Chart – 7-Day Trend ─────────────────────────────────────────────

  /**
   * Draw a line chart for the last 7 days of performance.
   * @param {string} canvasId
   * @param {Array<{ date: string, avgScore: number, attempts: number }>} weeklyData
   */
  function drawTrendLine(canvasId, weeklyData) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return;
    _clearCanvas(ctx);

    if (!weeklyData || weeklyData.length < 2) {
      _drawEmptyState(ctx, 'Need at least 2 days of data for trend');
      return;
    }

    const padL = 40, padR = 20, padT = 20, padB = 35;
    const W    = ctx._w - padL - padR;
    const H    = ctx._h - padT - padB;
    const pts  = weeklyData.slice(-7);
    const n    = pts.length;

    // Grid lines
    [0, 25, 50, 75, 100].forEach(v => {
      const y = padT + H - (v / 100) * H;
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth   = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + W, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = COLORS.subtext;
      ctx.font      = '10px Inter, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(v, padL - 6, y + 3);
    });

    // Compute point positions
    const points = pts.map((d, i) => ({
      x: padL + (i / (n - 1)) * W,
      y: padT + H - (d.avgScore / 100) * H,
      score: d.avgScore,
      date:  d.date,
      attempts: d.attempts
    }));

    // Gradient fill below line
    const grad = ctx.createLinearGradient(0, padT, 0, padT + H);
    grad.addColorStop(0, COLORS.primary + '55');
    grad.addColorStop(1, COLORS.primary + '00');

    ctx.beginPath();
    ctx.moveTo(points[0].x, padT + H);
    points.forEach(p => ctx.lineTo(p.x, p.y));
    ctx.lineTo(points[n - 1].x, padT + H);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Line
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      const cp1x = (points[i - 1].x + points[i].x) / 2;
      ctx.bezierCurveTo(cp1x, points[i - 1].y, cp1x, points[i].y, points[i].x, points[i].y);
    }
    ctx.strokeStyle = COLORS.primary;
    ctx.lineWidth   = 2.5;
    ctx.stroke();

    // Dots + labels
    points.forEach(p => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.primary;
      ctx.fill();
      ctx.strokeStyle = '#1e1e3a';
      ctx.lineWidth   = 2;
      ctx.stroke();

      // Score above dot
      ctx.fillStyle = COLORS.text;
      ctx.font      = 'bold 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${p.score}%`, p.x, p.y - 10);

      // Date below x-axis
      const dateLabel = p.date.slice(5); // MM-DD
      ctx.fillStyle   = COLORS.subtext;
      ctx.font        = '10px Inter, sans-serif';
      ctx.fillText(dateLabel, p.x, padT + H + 16);
    });
  }

  // ─── 4. Radar Chart – Category Strengths ─────────────────────────────────────

  /**
   * Draw a radar/spider chart for category performance.
   * @param {string} canvasId
   * @param {Array<{ category: string, avgScore: number }>} categories
   */
  function drawRadar(canvasId, categories) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return;
    _clearCanvas(ctx);

    if (!categories || categories.length < 3) {
      _drawEmptyState(ctx, 'Complete quizzes in 3+ categories to see radar');
      return;
    }

    const cx    = ctx._w / 2;
    const cy    = ctx._h / 2;
    const R     = Math.min(cx, cy) - 40;
    const n     = categories.length;
    const rings = 4;

    // Background rings
    for (let r = 1; r <= rings; r++) {
      const radius = (r / rings) * R;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
        const x = cx + radius * Math.cos(angle);
        const y = cy + radius * Math.sin(angle);
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth   = 1;
      ctx.stroke();

      // Ring label
      ctx.fillStyle = COLORS.subtext;
      ctx.font      = '9px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${r * 25}`, cx + 4, cy - radius + 4);
    }

    // Spokes
    categories.forEach((_, i) => {
      const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + R * Math.cos(angle), cy + R * Math.sin(angle));
      ctx.strokeStyle = COLORS.grid;
      ctx.lineWidth   = 1;
      ctx.stroke();
    });

    // Data polygon
    ctx.beginPath();
    categories.forEach((cat, i) => {
      const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
      const r     = ((cat.avgScore || 0) / 100) * R;
      const x     = cx + r * Math.cos(angle);
      const y     = cy + r * Math.sin(angle);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.closePath();
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
    grad.addColorStop(0, COLORS.primary + 'cc');
    grad.addColorStop(1, COLORS.info    + '44');
    ctx.fillStyle   = grad;
    ctx.fill();
    ctx.strokeStyle = COLORS.primary;
    ctx.lineWidth   = 2;
    ctx.stroke();

    // Data points + labels
    categories.forEach((cat, i) => {
      const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
      const r     = ((cat.avgScore || 0) / 100) * R;
      const x     = cx + r * Math.cos(angle);
      const y     = cy + r * Math.sin(angle);

      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.primary;
      ctx.fill();

      // Category label
      const lx = cx + (R + 22) * Math.cos(angle);
      const ly = cy + (R + 22) * Math.sin(angle);
      ctx.fillStyle = COLORS.text;
      ctx.font      = 'bold 10px Inter, sans-serif';
      ctx.textAlign = Math.cos(angle) > 0.1 ? 'left' : Math.cos(angle) < -0.1 ? 'right' : 'center';
      const label   = cat.category.length > 10 ? cat.category.slice(0, 9) + '…' : cat.category;
      ctx.fillText(label, lx, ly + 4);
      ctx.fillStyle = COLORS.subtext;
      ctx.font      = '9px Inter, sans-serif';
      ctx.fillText(`${cat.avgScore || 0}%`, lx, ly + 15);
    });
  }

  // ─── 5. Gauge – Overall Performance ──────────────────────────────────────────

  /**
   * Draw a semicircular gauge for overall average score.
   * @param {string} canvasId
   * @param {number} score 0–100
   */
  function drawGauge(canvasId, score) {
    const ctx = _getCtx(canvasId);
    if (!ctx) return;
    _clearCanvas(ctx);

    const cx   = ctx._w / 2;
    const cy   = ctx._h * 0.72;
    const R    = Math.min(cx, cy) * 0.85;
    const startA = Math.PI;
    const endA   = Math.PI * 2;
    const sweep  = (score / 100) * Math.PI;

    // Track arc
    ctx.beginPath();
    ctx.arc(cx, cy, R, startA, endA);
    ctx.strokeStyle = COLORS.track;
    ctx.lineWidth   = 16;
    ctx.lineCap     = 'round';
    ctx.stroke();

    // Score arc (color depends on value)
    const color = score >= 80 ? COLORS.success : score >= 60 ? COLORS.warning : COLORS.danger;
    const grad  = ctx.createLinearGradient(cx - R, cy, cx + R, cy);
    grad.addColorStop(0, color);
    grad.addColorStop(1, COLORS.primary);

    ctx.beginPath();
    ctx.arc(cx, cy, R, startA, startA + sweep);
    ctx.strokeStyle = grad;
    ctx.lineWidth   = 16;
    ctx.lineCap     = 'round';
    ctx.stroke();

    // Needle
    const needleAngle = startA + sweep;
    const nx = cx + (R - 4) * Math.cos(needleAngle);
    const ny = cy + (R - 4) * Math.sin(needleAngle);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(nx, ny);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth   = 3;
    ctx.lineCap     = 'round';
    ctx.stroke();

    // Center pivot
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    // Score text
    ctx.fillStyle = COLORS.text;
    ctx.font      = `bold ${R * 0.38}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`${score}%`, cx, cy - 16);
    ctx.font      = `${R * 0.16}px Inter, sans-serif`;
    ctx.fillStyle = COLORS.subtext;
    ctx.fillText('Average Score', cx, cy + 8);

    // Scale labels
    ['0', '25', '50', '75', '100'].forEach((label, i) => {
      const a = startA + (i / 4) * Math.PI;
      const lx = cx + (R + 18) * Math.cos(a);
      const ly = cy + (R + 18) * Math.sin(a);
      ctx.fillStyle = COLORS.subtext;
      ctx.font      = '10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, lx, ly + 4);
    });
  }

  // ─── HTML Rendering ───────────────────────────────────────────────────────────

  /**
   * Render the full analytics dashboard into a container element.
   * @param {string} containerId
   */
  function renderDashboard(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const data        = Storage.Analytics.get();
    const profile     = Storage.UserProfile.get();
    const weakTopics  = Storage.Analytics.getWeakTopics(60);
    const strongTopics= Storage.Analytics.getStrongTopics(80);
    const streak      = Storage.DailyStreak.get();
    const xp          = Storage.XP.getProgressToNext();

    // Topic stats array
    const topicArr = Object.entries(data.topicStats || {})
      .map(([topic, s]) => ({ topic, ...s }))
      .sort((a, b) => b.avgScore - a.avgScore);

    // Category stats array
    const catArr = Object.entries(data.categoryStats || {})
      .map(([category, s]) => ({ category, ...s }))
      .sort((a, b) => b.avgScore - a.avgScore);

    const accuracy = (data.totalCorrect + data.totalWrong) > 0
      ? Math.round((data.totalCorrect / (data.totalCorrect + data.totalWrong)) * 100) : 0;

    container.innerHTML = `
      <!-- Summary Cards -->
      <div class="row g-3 mb-4">
        ${_statCard('Total Attempts',   data.totalAttempts,         '🎯', 'primary')}
        ${_statCard('Correct Answers',  data.totalCorrect,          '✅', 'success')}
        ${_statCard('Current Streak',   `${streak.count} days`,     '🔥', 'warning')}
        ${_statCard('XP Points',        xp.xp,                     '⭐', 'purple')}
      </div>

      <!-- Charts Row 1 -->
      <div class="row g-4 mb-4">
        <div class="col-lg-4 col-md-6">
          <div class="qc-card h-100">
            <div class="qc-card__header">
              <span class="qc-card__icon">🎯</span>
              <h6 class="qc-card__title">Accuracy Breakdown</h6>
            </div>
            <div class="qc-chart-wrap">
              <canvas id="chart-donut" class="qc-canvas"></canvas>
            </div>
          </div>
        </div>
        <div class="col-lg-4 col-md-6">
          <div class="qc-card h-100">
            <div class="qc-card__header">
              <span class="qc-card__icon">📊</span>
              <h6 class="qc-card__title">Overall Performance</h6>
            </div>
            <div class="qc-chart-wrap">
              <canvas id="chart-gauge" class="qc-canvas"></canvas>
            </div>
          </div>
        </div>
        <div class="col-lg-4 col-md-12">
          <div class="qc-card h-100">
            <div class="qc-card__header">
              <span class="qc-card__icon">📈</span>
              <h6 class="qc-card__title">7-Day Trend</h6>
            </div>
            <div class="qc-chart-wrap">
              <canvas id="chart-trend" class="qc-canvas"></canvas>
            </div>
          </div>
        </div>
      </div>

      <!-- Charts Row 2 -->
      <div class="row g-4 mb-4">
        <div class="col-lg-7">
          <div class="qc-card h-100">
            <div class="qc-card__header">
              <span class="qc-card__icon">📚</span>
              <h6 class="qc-card__title">Topic-wise Performance</h6>
            </div>
            <div class="qc-chart-wrap qc-chart-wrap--tall">
              <canvas id="chart-topics" class="qc-canvas"></canvas>
            </div>
          </div>
        </div>
        <div class="col-lg-5">
          <div class="qc-card h-100">
            <div class="qc-card__header">
              <span class="qc-card__icon">🕸️</span>
              <h6 class="qc-card__title">Category Strengths</h6>
            </div>
            <div class="qc-chart-wrap qc-chart-wrap--tall">
              <canvas id="chart-radar" class="qc-canvas"></canvas>
            </div>
          </div>
        </div>
      </div>

      <!-- Weak / Strong Topics -->
      <div class="row g-4 mb-4">
        <div class="col-md-6">
          <div class="qc-card">
            <div class="qc-card__header">
              <span class="qc-card__icon">⚠️</span>
              <h6 class="qc-card__title">Topics to Improve</h6>
            </div>
            <div class="qc-topic-list">
              ${weakTopics.length
                ? weakTopics.slice(0, 5).map(t => _topicRow(t, 'danger')).join('')
                : '<p class="text-muted small p-3">No weak topics yet — keep quizzing!</p>'}
            </div>
          </div>
        </div>
        <div class="col-md-6">
          <div class="qc-card">
            <div class="qc-card__header">
              <span class="qc-card__icon">🏆</span>
              <h6 class="qc-card__title">Strong Topics</h6>
            </div>
            <div class="qc-topic-list">
              ${strongTopics.length
                ? strongTopics.slice(0, 5).map(t => _topicRow(t, 'success')).join('')
                : '<p class="text-muted small p-3">Score 80%+ on a topic to see it here!</p>'}
            </div>
          </div>
        </div>
      </div>

      <!-- Recent Attempts -->
      <div class="qc-card mb-4">
        <div class="qc-card__header">
          <span class="qc-card__icon">🕐</span>
          <h6 class="qc-card__title">Recent Attempts</h6>
        </div>
        ${_recentAttemptsTable(data.recentAttempts || [])}
      </div>

      <!-- Language Usage -->
      <div class="qc-card mb-4">
        <div class="qc-card__header">
          <span class="qc-card__icon">🌐</span>
          <h6 class="qc-card__title">Language Usage</h6>
        </div>
        <div class="p-3">
          ${_languageBars(data.languageUsage || {})}
        </div>
      </div>`;

    // Render charts after DOM is ready
    requestAnimationFrame(() => {
      drawDonut('chart-donut', {
        correct: data.totalCorrect,
        wrong:   data.totalWrong,
        skipped: data.totalSkipped
      });

      const avgScore = profile.averageScore || 0;
      drawGauge('chart-gauge', avgScore);

      drawTrendLine('chart-trend', data.weeklyData || []);

      drawTopicBars('chart-topics', topicArr);

      drawRadar('chart-radar', catArr);
    });
  }

  // ─── Admin Dashboard ──────────────────────────────────────────────────────────

  /**
   * Render the admin analytics panel.
   * @param {string} containerId
   */
  function renderAdminDashboard(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const data    = Storage.Analytics.get();
    const lb      = Storage.Leaderboard.get();
    const certs   = Storage.Certificates.get();
    const profile = Storage.UserProfile.get();

    // Simulated admin data (local-only app)
    const topTopics = Object.entries(data.topicStats || {})
      .map(([t, s]) => ({ topic: t, attempts: s.attempts }))
      .sort((a, b) => b.attempts - a.attempts)
      .slice(0, 5);

    container.innerHTML = `
      <div class="row g-3 mb-4">
        ${_statCard('Total Users',       '1 (You)',              '👤', 'primary')}
        ${_statCard('Quiz Attempts',     data.totalAttempts,    '📝', 'info')}
        ${_statCard('Certificates',      certs.length,          '🎓', 'success')}
        ${_statCard('Avg Score',         `${profile.averageScore || 0}%`, '📊', 'warning')}
      </div>

      <div class="row g-4 mb-4">
        <div class="col-md-6">
          <div class="qc-card">
            <div class="qc-card__header">
              <span class="qc-card__icon">🔥</span>
              <h6 class="qc-card__title">Most Popular Topics</h6>
            </div>
            <ul class="list-group list-group-flush">
              ${topTopics.length
                ? topTopics.map((t, i) => `
                    <li class="list-group-item d-flex justify-content-between align-items-center bg-transparent border-secondary">
                      <span class="text-light"><span class="badge bg-primary me-2">#${i + 1}</span>${t.topic}</span>
                      <span class="badge bg-secondary">${t.attempts} attempt${t.attempts !== 1 ? 's' : ''}</span>
                    </li>`).join('')
                : '<li class="list-group-item bg-transparent text-muted">No data yet</li>'}
            </ul>
          </div>
        </div>
        <div class="col-md-6">
          <div class="qc-card">
            <div class="qc-card__header">
              <span class="qc-card__icon">📈</span>
              <h6 class="qc-card__title">Category Performance</h6>
            </div>
            <div class="p-3">
              ${Object.entries(data.categoryStats || {}).length
                ? Object.entries(data.categoryStats).map(([cat, s]) => `
                    <div class="mb-3">
                      <div class="d-flex justify-content-between mb-1">
                        <small class="text-light">${cat}</small>
                        <small class="text-muted">${s.avgScore}% avg · ${s.attempts} attempts</small>
                      </div>
                      <div class="progress" style="height:6px">
                        <div class="progress-bar" style="width:${s.avgScore}%;background:${s.avgScore >= 80 ? '#22c55e' : s.avgScore >= 60 ? '#f59e0b' : '#ef4444'}"></div>
                      </div>
                    </div>`).join('')
                : '<p class="text-muted small">Complete quizzes to see category data</p>'}
            </div>
          </div>
        </div>
      </div>`;
  }

  // ─── HTML Helpers ─────────────────────────────────────────────────────────────

  function _statCard(label, value, icon, color) {
    return `
      <div class="col-6 col-lg-3">
        <div class="qc-stat-card qc-stat-card--${color}">
          <div class="qc-stat-card__icon">${icon}</div>
          <div class="qc-stat-card__value">${value}</div>
          <div class="qc-stat-card__label">${label}</div>
        </div>
      </div>`;
  }

  function _topicRow(t, variant) {
    const barColor = variant === 'success' ? '#22c55e' : '#ef4444';
    return `
      <div class="d-flex align-items-center justify-content-between px-3 py-2 border-bottom border-secondary">
        <span class="text-light small">${t.topic}</span>
        <div class="d-flex align-items-center gap-2">
          <div class="progress flex-grow-1" style="width:80px;height:6px">
            <div class="progress-bar" style="width:${t.avgScore}%;background:${barColor}"></div>
          </div>
          <span class="badge" style="background:${barColor}20;color:${barColor};min-width:40px">${t.avgScore}%</span>
        </div>
      </div>`;
  }

  function _recentAttemptsTable(attempts) {
    if (!attempts.length) {
      return '<p class="text-muted small p-3">No attempts recorded yet.</p>';
    }
    return `
      <div class="table-responsive">
        <table class="table table-dark table-hover table-sm mb-0">
          <thead>
            <tr>
              <th>Topic</th><th>Category</th><th>Score</th><th>Time</th><th>Date</th>
            </tr>
          </thead>
          <tbody>
            ${attempts.slice(0, 10).map(a => `
              <tr>
                <td>${a.topic}</td>
                <td><span class="badge bg-secondary">${a.category || '—'}</span></td>
                <td>
                  <span class="badge" style="background:${a.percentage >= 80 ? '#22c55e22' : a.percentage >= 60 ? '#f59e0b22' : '#ef444422'};
                                              color:${a.percentage >= 80 ? '#22c55e' : a.percentage >= 60 ? '#f59e0b' : '#ef4444'}">
                    ${a.percentage}%
                  </span>
                </td>
                <td>${_fmtTime(a.timeTaken)}</td>
                <td class="text-muted">${_fmtDate(a.date)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function _languageBars(usage) {
    const total = Object.values(usage).reduce((a, b) => a + b, 0) || 1;
    const langs = { en: '🇬🇧 English', hi: '🇮🇳 Hindi', te: '🏳️ Telugu' };
    const colors = { en: '#6366f1', hi: '#f59e0b', te: '#22c55e' };

    return Object.entries(langs).map(([code, label]) => {
      const count = usage[code] || 0;
      const pct   = Math.round((count / total) * 100);
      return `
        <div class="mb-3">
          <div class="d-flex justify-content-between mb-1">
            <small class="text-light">${label}</small>
            <small class="text-muted">${count} quizzes (${pct}%)</small>
          </div>
          <div class="progress" style="height:8px;border-radius:4px">
            <div class="progress-bar" style="width:${pct}%;background:${colors[code]};border-radius:4px"></div>
          </div>
        </div>`;
    }).join('');
  }

  function _drawEmptyState(ctx, msg) {
    ctx.fillStyle = COLORS.subtext;
    ctx.font      = '13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(msg, ctx._w / 2, ctx._h / 2);
  }

  function _fmtTime(seconds) {
    if (!seconds) return '—';
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
  }

  function _fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  }

  // ─── Public API ───────────────────────────────────────────────────────────────
  return {
    renderDashboard,
    renderAdminDashboard,
    drawDonut,
    drawTopicBars,
    drawTrendLine,
    drawRadar,
    drawGauge
  };

})();

window.Analytics = Analytics;
