/**
 * QuizCraft - leaderboard.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Renders the Leaderboard page and components.
 *
 * Features:
 *   - Full leaderboard table with rank, name, topic, score, date
 *   - Filter by topic / category / difficulty
 *   - Highlight current user's entries
 *   - Top-3 podium display
 *   - Animated rank badges
 *   - Personal best tracking
 *
 * Depends on: storage.js
 */

'use strict';

const Leaderboard = (() => {

  // ─── Rank Badge Config ────────────────────────────────────────────────────────
  const RANK_CONFIG = {
    1: { icon: '🥇', color: '#f59e0b', bg: 'rgba(245,158,11,0.15)',  label: '1st' },
    2: { icon: '🥈', color: '#94a3b8', bg: 'rgba(148,163,184,0.15)', label: '2nd' },
    3: { icon: '🥉', color: '#b45309', bg: 'rgba(180,83,9,0.15)',    label: '3rd' }
  };

  // ─── Render Full Leaderboard ──────────────────────────────────────────────────

  /**
   * Render the leaderboard into a container element.
   * @param {string} containerId
   */
  function render(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const entries  = Storage.Leaderboard.get();
    const profile  = Storage.UserProfile.get();
    const topics   = QuizEngine.getTopics().map(t => t.name);
    const categories = QuizEngine.getCategories();

    container.innerHTML = `
      <!-- Header Stats -->
      <div class="row g-3 mb-4">
        ${_headerStat('Total Players', '1 (You)', '👤')}
        ${_headerStat('Total Attempts', entries.length, '📝')}
        ${_headerStat('Your Best', _getUserBest(entries, profile.name) + '%', '🏆')}
        ${_headerStat('Top Score', entries.length ? entries[0].percentage + '%' : '—', '⭐')}
      </div>

      <!-- Top 3 Podium -->
      ${entries.length >= 3 ? _renderPodium(entries.slice(0, 3)) : ''}

      <!-- Filters -->
      <div class="qc-card mb-4">
        <div class="p-3 d-flex flex-wrap gap-2 align-items-center">
          <span class="text-muted small me-2">Filter:</span>

          <select id="lb-filter-topic" class="form-select form-select-sm w-auto bg-dark text-light border-secondary">
            <option value="">All Topics</option>
            ${topics.map(t => `<option value="${t}">${t}</option>`).join('')}
          </select>

          <select id="lb-filter-diff" class="form-select form-select-sm w-auto bg-dark text-light border-secondary">
            <option value="">All Difficulties</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>

          <button class="btn btn-sm btn-outline-secondary ms-auto" id="lb-clear-filters">
            ✕ Clear
          </button>
        </div>
      </div>

      <!-- Leaderboard Table -->
      <div class="qc-card">
        <div class="qc-card__header">
          <span class="qc-card__icon">🏆</span>
          <h6 class="qc-card__title">Rankings</h6>
          <span class="badge bg-secondary ms-auto" id="lb-count">${entries.length} entries</span>
        </div>
        <div id="lb-table-wrap">
          ${_renderTable(entries, profile.name)}
        </div>
      </div>`;

    // Bind filter events
    _bindFilters(entries, profile.name);
  }

  // ─── Podium ───────────────────────────────────────────────────────────────────

  function _renderPodium(top3) {
    // Arrange as 2nd, 1st, 3rd
    const order = [top3[1], top3[0], top3[2]];
    const heights = ['100px', '130px', '80px'];
    const ranks   = [2, 1, 3];

    return `
      <div class="qc-podium mb-4">
        ${order.map((entry, i) => {
          if (!entry) return '';
          const cfg = RANK_CONFIG[ranks[i]];
          return `
            <div class="qc-podium__slot qc-podium__slot--${ranks[i]}">
              <div class="qc-podium__avatar">${entry.name.charAt(0).toUpperCase()}</div>
              <div class="qc-podium__name">${_truncate(entry.name, 12)}</div>
              <div class="qc-podium__score" style="color:${cfg.color}">${entry.percentage}%</div>
              <div class="qc-podium__topic text-muted">${_truncate(entry.topic, 10)}</div>
              <div class="qc-podium__stand" style="height:${heights[i]};background:${cfg.bg};border-top:3px solid ${cfg.color}">
                <span class="qc-podium__rank">${cfg.icon}</span>
              </div>
            </div>`;
        }).join('')}
      </div>`;
  }

  // ─── Table ────────────────────────────────────────────────────────────────────

  function _renderTable(entries, currentUser) {
    if (!entries.length) {
      return `
        <div class="text-center py-5">
          <div style="font-size:3rem">🏆</div>
          <p class="text-muted mt-2">No entries yet. Complete a quiz to appear here!</p>
        </div>`;
    }

    return `
      <div class="table-responsive">
        <table class="table table-dark table-hover mb-0 align-middle">
          <thead class="table-dark">
            <tr>
              <th style="width:60px">Rank</th>
              <th>Name</th>
              <th>Topic</th>
              <th>Difficulty</th>
              <th>Score</th>
              <th>Time</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody>
            ${entries.map((e, i) => _tableRow(e, i + 1, currentUser)).join('')}
          </tbody>
        </table>
      </div>`;
  }

  function _tableRow(entry, rank, currentUser) {
    const cfg        = RANK_CONFIG[rank];
    const isMe       = entry.name === currentUser;
    const scoreColor = entry.percentage >= 80 ? '#22c55e'
                     : entry.percentage >= 60 ? '#f59e0b' : '#ef4444';
    const diffBadge  = { easy: 'success', medium: 'warning', hard: 'danger' };

    return `
      <tr class="${isMe ? 'qc-lb-row--me' : ''}" style="${isMe ? 'background:rgba(99,102,241,0.08);' : ''}">
        <td>
          ${cfg
            ? `<span style="font-size:1.2rem">${cfg.icon}</span>`
            : `<span class="text-muted fw-bold">#${rank}</span>`}
        </td>
        <td>
          <div class="d-flex align-items-center gap-2">
            <div class="qc-avatar qc-avatar--sm"
                 style="${isMe ? 'background:linear-gradient(135deg,#6366f1,#8b5cf6)' : ''}">
              ${entry.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <span class="fw-semibold text-light">${entry.name}</span>
              ${isMe ? '<span class="badge bg-primary ms-1 small">You</span>' : ''}
            </div>
          </div>
        </td>
        <td>
          <span class="text-light">${entry.topic}</span>
          ${entry.category ? `<br><small class="text-muted">${entry.category}</small>` : ''}
        </td>
        <td>
          <span class="badge bg-${diffBadge[entry.difficulty] || 'secondary'}">
            ${_capitalize(entry.difficulty || 'medium')}
          </span>
        </td>
        <td>
          <span class="fw-bold" style="color:${scoreColor}">${entry.percentage}%</span>
          <br><small class="text-muted">${entry.score} pts</small>
        </td>
        <td class="text-muted small">${_fmtTime(entry.timeTaken)}</td>
        <td class="text-muted small">${_fmtDate(entry.date)}</td>
      </tr>`;
  }

  // ─── Filters ──────────────────────────────────────────────────────────────────

  function _bindFilters(allEntries, currentUser) {
    const topicSel = document.getElementById('lb-filter-topic');
    const diffSel  = document.getElementById('lb-filter-diff');
    const clearBtn = document.getElementById('lb-clear-filters');
    const tableWrap = document.getElementById('lb-table-wrap');
    const countEl  = document.getElementById('lb-count');

    function applyFilters() {
      const topic = topicSel?.value || '';
      const diff  = diffSel?.value  || '';
      let filtered = allEntries;
      if (topic) filtered = filtered.filter(e => e.topic === topic);
      if (diff)  filtered = filtered.filter(e => e.difficulty === diff);
      if (tableWrap) tableWrap.innerHTML = _renderTable(filtered, currentUser);
      if (countEl)   countEl.textContent = `${filtered.length} entries`;
    }

    topicSel?.addEventListener('change', applyFilters);
    diffSel?.addEventListener('change',  applyFilters);
    clearBtn?.addEventListener('click', () => {
      if (topicSel) topicSel.value = '';
      if (diffSel)  diffSel.value  = '';
      applyFilters();
    });
  }

  // ─── Mini Leaderboard (for result page) ──────────────────────────────────────

  /**
   * Render a compact leaderboard widget (top 5 for a specific topic).
   * @param {string} containerId
   * @param {string} topic
   * @param {string} highlightName  – current user's name to highlight
   */
  function renderMini(containerId, topic, highlightName) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const entries = Storage.Leaderboard.getTop(5, topic);
    if (!entries.length) {
      container.innerHTML = '<p class="text-muted small text-center py-2">No entries for this topic yet.</p>';
      return;
    }

    container.innerHTML = `
      <div class="list-group list-group-flush">
        ${entries.map((e, i) => {
          const cfg    = RANK_CONFIG[i + 1];
          const isMe   = e.name === highlightName;
          const color  = e.percentage >= 80 ? '#22c55e' : e.percentage >= 60 ? '#f59e0b' : '#ef4444';
          return `
            <div class="list-group-item d-flex align-items-center gap-2 bg-transparent border-secondary py-2"
                 style="${isMe ? 'background:rgba(99,102,241,0.1)!important' : ''}">
              <span style="width:24px;text-align:center">
                ${cfg ? cfg.icon : `<small class="text-muted">#${i + 1}</small>`}
              </span>
              <div class="qc-avatar qc-avatar--xs">${e.name.charAt(0).toUpperCase()}</div>
              <span class="flex-grow-1 text-light small">${e.name} ${isMe ? '<span class="badge bg-primary">You</span>' : ''}</span>
              <span class="fw-bold small" style="color:${color}">${e.percentage}%</span>
            </div>`;
        }).join('')}
      </div>`;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────────────

  function _getUserBest(entries, name) {
    const mine = entries.filter(e => e.name === name);
    return mine.length ? Math.max(...mine.map(e => e.percentage)) : 0;
  }

  function _headerStat(label, value, icon) {
    return `
      <div class="col-6 col-md-3">
        <div class="qc-stat-card qc-stat-card--primary text-center">
          <div style="font-size:1.5rem">${icon}</div>
          <div class="qc-stat-card__value">${value}</div>
          <div class="qc-stat-card__label">${label}</div>
        </div>
      </div>`;
  }

  function _capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
  }

  function _truncate(str, n) {
    return str && str.length > n ? str.slice(0, n - 1) + '…' : str || '';
  }

  function _fmtTime(seconds) {
    if (!seconds) return '—';
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
  }

  function _fmtDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
  }

  // ─── Public API ───────────────────────────────────────────────────────────────
  return { render, renderMini };

})();

window.Leaderboard = Leaderboard;
