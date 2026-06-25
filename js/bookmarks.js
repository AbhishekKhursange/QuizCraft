/**
 * QuizCraft - bookmarks.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Bookmark management module.
 *
 * Features:
 *   - Save/unsave questions during a quiz
 *   - Render the full bookmarks review page
 *   - Filter bookmarks by topic
 *   - Show correct answer + explanation inline
 *   - Remove individual or all bookmarks
 *   - Bookmark count badge
 *
 * Depends on: storage.js
 */

'use strict';

const Bookmarks = (() => {

  // ─── Toggle from Quiz Screen ──────────────────────────────────────────────────

  /**
   * Toggle bookmark for a question. Called from the quiz screen bookmark button.
   * @param {Object} question  – full question object from questions.json
   * @param {HTMLElement} [btn] – button to update visually
   * @returns {boolean} new bookmarked state
   */
  function toggle(question, btn) {
    const state = Storage.Bookmarks.toggle({
      id:          question.id,
      question:    question.question,
      options:     question.options,
      answer:      question.answer,
      explanation: question.explanation,
      topic:       question.topic,
      category:    question.category,
      difficulty:  question.difficulty,
      language:    question.language,
      type:        question.type
    });

    // Update button appearance
    if (btn) {
      btn.classList.toggle('qc-btn-bookmark--active', state);
      btn.title    = state ? 'Remove bookmark' : 'Bookmark this question';
      btn.textContent = state ? '🔖' : '📄';
    }

    // Update badge count in nav
    _updateBadge();

    // Unlock bookworm achievement check
    const count = Storage.Bookmarks.get().length;
    if (count >= 10) Storage.Achievements.unlock('bookworm');

    return state;
  }

  /**
   * Sync the bookmark button state for the current question.
   * @param {string} questionId
   * @param {HTMLElement} btn
   */
  function syncButton(questionId, btn) {
    if (!btn) return;
    const bookmarked = Storage.Bookmarks.isBookmarked(questionId);
    btn.classList.toggle('qc-btn-bookmark--active', bookmarked);
    btn.title       = bookmarked ? 'Remove bookmark' : 'Bookmark this question';
    btn.textContent = bookmarked ? '🔖' : '📄';
  }

  // ─── Full Review Page ─────────────────────────────────────────────────────────

  /**
   * Render the bookmarks review page.
   * @param {string} containerId
   */
  function renderPage(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const bookmarks = Storage.Bookmarks.get();
    const topics    = [...new Set(bookmarks.map(b => b.topic))].sort();

    container.innerHTML = `
      <!-- Header -->
      <div class="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-2">
        <div>
          <h5 class="text-light mb-1">📚 Saved Questions</h5>
          <p class="text-muted small mb-0">${bookmarks.length} question${bookmarks.length !== 1 ? 's' : ''} bookmarked</p>
        </div>
        <div class="d-flex gap-2">
          ${bookmarks.length ? `
            <button class="btn btn-sm btn-outline-danger" id="bm-clear-all">
              🗑️ Clear All
            </button>` : ''}
        </div>
      </div>

      ${bookmarks.length === 0 ? _emptyState() : `
        <!-- Topic Filter Tabs -->
        <div class="qc-filter-tabs mb-4" id="bm-topic-tabs">
          <button class="qc-filter-tab qc-filter-tab--active" data-topic="">
            All <span class="badge bg-secondary ms-1">${bookmarks.length}</span>
          </button>
          ${topics.map(t => {
            const count = bookmarks.filter(b => b.topic === t).length;
            return `<button class="qc-filter-tab" data-topic="${t}">
              ${t} <span class="badge bg-secondary ms-1">${count}</span>
            </button>`;
          }).join('')}
        </div>

        <!-- Question Cards -->
        <div id="bm-list">
          ${bookmarks.map((bm, i) => _bookmarkCard(bm, i)).join('')}
        </div>`}`;

    // Bind events
    _bindEvents(bookmarks);
  }

  // ─── Bookmark Card ────────────────────────────────────────────────────────────

  function _bookmarkCard(bm, index) {
    const diffColor = { easy: '#22c55e', medium: '#f59e0b', hard: '#ef4444' };
    const typeIcon  = { single: '🔘', truefalse: '✅', multiple: '☑️' };
    const savedDate = new Date(bm.savedAt).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric'
    });

    return `
      <div class="qc-bookmark-card mb-3" data-topic="${bm.topic}" id="bm-card-${bm.id}">
        <!-- Card Header -->
        <div class="qc-bookmark-card__header">
          <div class="d-flex align-items-center gap-2 flex-wrap">
            <span class="badge" style="background:rgba(99,102,241,0.2);color:#818cf8">${bm.topic}</span>
            <span class="badge" style="background:${diffColor[bm.difficulty] || '#6b7280'}22;color:${diffColor[bm.difficulty] || '#6b7280'}">
              ${_capitalize(bm.difficulty)}
            </span>
            <span class="badge bg-secondary">${typeIcon[bm.type] || '❓'} ${_typeLabel(bm.type)}</span>
          </div>
          <div class="d-flex align-items-center gap-2">
            <span class="text-muted small">${savedDate}</span>
            <button class="btn btn-sm btn-outline-danger py-0 px-2 bm-remove-btn"
                    data-id="${bm.id}" title="Remove bookmark">✕</button>
          </div>
        </div>

        <!-- Question -->
        <div class="qc-bookmark-card__question">
          <span class="text-muted small me-2">#${index + 1}</span>
          <span class="text-light">${bm.question}</span>
        </div>

        <!-- Options -->
        <div class="qc-bookmark-card__options mt-2">
          ${bm.options.map((opt, i) => {
            const isCorrect = bm.answer.includes(i);
            return `
              <div class="qc-review-option ${isCorrect ? 'qc-review-option--correct' : ''} mb-1">
                <span class="qc-review-option__marker"
                      style="background:${isCorrect ? '#22c55e' : 'rgba(255,255,255,0.05)'};
                             color:${isCorrect ? '#fff' : '#94a3b8'}">
                  ${String.fromCharCode(65 + i)}
                </span>
                <span style="color:${isCorrect ? '#22c55e' : '#94a3b8'}">${opt}</span>
                ${isCorrect ? '<span class="ms-auto text-success small">✓ Correct</span>' : ''}
              </div>`;
          }).join('')}
        </div>

        <!-- Explanation (collapsible) -->
        <div class="mt-2">
          <button class="btn btn-sm btn-link text-muted p-0 bm-explain-toggle"
                  data-target="bm-explain-${bm.id}">
            💡 Show Explanation
          </button>
          <div id="bm-explain-${bm.id}" class="qc-explanation mt-2" style="display:none">
            ${bm.explanation || 'No explanation available.'}
          </div>
        </div>
      </div>`;
  }

  // ─── Event Binding ────────────────────────────────────────────────────────────

  function _bindEvents(bookmarks) {
    const container = document.getElementById('bm-list');
    const tabs      = document.getElementById('bm-topic-tabs');
    const clearBtn  = document.getElementById('bm-clear-all');

    // Topic filter tabs
    tabs?.addEventListener('click', e => {
      const btn = e.target.closest('.qc-filter-tab');
      if (!btn) return;

      tabs.querySelectorAll('.qc-filter-tab').forEach(b => b.classList.remove('qc-filter-tab--active'));
      btn.classList.add('qc-filter-tab--active');

      const topic = btn.dataset.topic;
      document.querySelectorAll('.qc-bookmark-card').forEach(card => {
        card.style.display = !topic || card.dataset.topic === topic ? '' : 'none';
      });
    });

    // Remove individual bookmark
    container?.addEventListener('click', e => {
      const removeBtn = e.target.closest('.bm-remove-btn');
      if (removeBtn) {
        const id = removeBtn.dataset.id;
        Storage.Bookmarks.remove(id);
        document.getElementById(`bm-card-${id}`)?.remove();
        _updateBadge();
        // Re-render if empty
        if (!Storage.Bookmarks.get().length) {
          document.getElementById('bm-list')?.replaceWith(
            Object.assign(document.createElement('div'), { innerHTML: _emptyState() }).firstElementChild
          );
        }
        return;
      }

      // Toggle explanation
      const explainBtn = e.target.closest('.bm-explain-toggle');
      if (explainBtn) {
        const target = document.getElementById(explainBtn.dataset.target);
        if (target) {
          const isHidden = target.style.display === 'none';
          target.style.display = isHidden ? 'block' : 'none';
          explainBtn.textContent = isHidden ? '💡 Hide Explanation' : '💡 Show Explanation';
        }
      }
    });

    // Clear all
    clearBtn?.addEventListener('click', () => {
      if (confirm('Remove all bookmarks?')) {
        Storage.Bookmarks.clear();
        _updateBadge();
        // Re-render
        const wrap = document.getElementById('bm-list');
        if (wrap) wrap.innerHTML = _emptyState();
        clearBtn.remove();
        document.getElementById('bm-topic-tabs')?.remove();
      }
    });
  }

  // ─── Badge Counter ────────────────────────────────────────────────────────────

  function _updateBadge() {
    const count = Storage.Bookmarks.get().length;
    const badge = document.getElementById('bm-badge');
    if (badge) {
      badge.textContent = count;
      badge.style.display = count > 0 ? 'inline' : 'none';
    }
  }

  /** Initialize the badge on page load. */
  function initBadge() {
    _updateBadge();
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  function _emptyState() {
    return `
      <div class="text-center py-5">
        <div style="font-size:4rem;opacity:0.4">📄</div>
        <h6 class="text-muted mt-3">No bookmarks yet</h6>
        <p class="text-muted small">
          During a quiz, click the 📄 bookmark button on any question to save it here for later review.
        </p>
      </div>`;
  }

  function _capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
  }

  function _typeLabel(type) {
    const labels = { single: 'MCQ', truefalse: 'T/F', multiple: 'Multi' };
    return labels[type] || type;
  }

  // ─── Public API ───────────────────────────────────────────────────────────────
  return { toggle, syncButton, renderPage, initBadge };

})();

window.Bookmarks = Bookmarks;
