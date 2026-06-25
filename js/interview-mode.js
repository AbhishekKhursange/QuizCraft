/**
 * QuizCraft - interview-mode.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Interview Preparation Mode.
 *
 * Features:
 *   - Mixed-topic question set (randomly selected across all topics)
 *   - Progressive difficulty increase (easy → medium → hard)
 *   - Stricter timer (70% of standard time)
 *   - Interview Readiness Score (0–100) based on performance history
 *   - Weak topic identification with recommended practice areas
 *   - Adaptive question selection (more questions from weak topics)
 *   - Session summary with readiness breakdown
 *   - Interview tips per topic
 *
 * Depends on: storage.js, quiz.js, timer.js
 */

'use strict';

const InterviewMode = (() => {

  // ─── Config ───────────────────────────────────────────────────────────────────
  const CONFIG = {
    totalQuestions:   20,
    timerMultiplier:  0.70,   // 70% of standard time
    minReadiness:     0,
    maxReadiness:     100,
    weakThreshold:    60,     // avg score below this = weak topic
    strongThreshold:  80,     // avg score above this = strong topic
    progressiveSteps: [       // difficulty distribution across 20 questions
      { from: 0,  to: 6,  difficulty: 'easy'   },
      { from: 7,  to: 14, difficulty: 'medium'  },
      { from: 15, to: 19, difficulty: 'hard'    }
    ]
  };

  // ─── Interview Tips per Category ──────────────────────────────────────────────
  const INTERVIEW_TIPS = {
    Programming: [
      'Explain your reasoning aloud while solving coding problems.',
      'Focus on time & space complexity when discussing algorithms.',
      'Be ready to write code on a whiteboard or shared editor.',
      'Know the difference between == and === in JavaScript.',
      'Understand OOP principles: encapsulation, inheritance, polymorphism.'
    ],
    'General Knowledge': [
      'Stay updated with recent news (last 6 months).',
      'Know key facts about India geography, constitution, and economy.',
      'Practice linking current affairs to static GK topics.',
      'Read editorials from leading newspapers regularly.',
      'Know international organisations (UN, WTO, IMF) and their roles.'
    ],
    History: [
      'Focus on cause-and-effect relationships in historical events.',
      'Know the timeline of the Indian freedom struggle.',
      'Understand the significance of key treaties and agreements.',
      'Be able to compare ancient, medieval, and modern history.',
      'Know the contributions of key historical figures.'
    ],
    Geography: [
      'Learn the physical features of India: mountains, rivers, plateaus.',
      'Understand climate zones and their economic impact.',
      'Know major dams, rivers, and their tributaries.',
      'Be familiar with important straits, gulfs, and bays.',
      'Practice map-based questions — visualise locations mentally.'
    ],
    Science: [
      'Understand fundamental laws and their applications.',
      'Be able to explain scientific phenomena in simple terms.',
      'Know the periodic table basics and chemical reactions.',
      'Understand Newton laws, thermodynamics, and electromagnetism.',
      'Stay updated on recent scientific discoveries and space missions.'
    ],
    Mathematics: [
      'Practice mental calculations to improve speed.',
      'Know shortcuts for percentage, ratio, and proportion.',
      'Understand the concept before memorising formulas.',
      'Practice timed problem sets to improve accuracy.',
      'Review common aptitude topics: time-speed-distance, profit-loss.'
    ],
    Aptitude: [
      'Practice 10-15 problems daily to build speed.',
      'Eliminate wrong answers using logic for MCQs.',
      'Know common reasoning patterns: series, syllogisms, coding.',
      'Do not spend more than 90 seconds on any one question.',
      'Review verbal ability: analogies, fill-in-the-blanks, reading comprehension.'
    ],
    Technology: [
      'Stay updated with AI, cloud, and cybersecurity trends.',
      'Understand basic networking concepts and OSI model.',
      'Know cloud platforms: AWS, GCP, Azure basics.',
      'Understand encryption, hashing, and security best practices.',
      'Be aware of emerging technologies: AI/ML, blockchain, IoT.'
    ],
    'Current Affairs': [
      'Read news daily and categorise by topic.',
      'Link current events to static GK and history.',
      'Know India foreign policy and recent bilateral agreements.',
      'Follow major summits, awards, and sports championships.',
      'Track government schemes, budgets, and economic indicators.'
    ]
  };
  // ─── Readiness Score Calculation ─────────────────────────────────────────────

  /**
   * Compute the Interview Readiness Score (0–100).
   * Factors:
   *   - Average score across all topics (40%)
   *   - Topic coverage (how many topics attempted) (25%)
   *   - Hard difficulty performance (20%)
   *   - Consistency (recent attempts trend) (15%)
   * @returns {{ score: number, breakdown: Object, grade: string }}
   */
  function computeReadinessScore() {
    const analytics  = Storage.Analytics.get();
    const topicStats = analytics.topicStats || {};
    const allTopics  = QuizEngine.getTopics();

    // ── Factor 1: Average score (40%) ──────────────────────────────────────────
    const attemptedTopics = Object.values(topicStats).filter(t => t.attempts > 0);
    const avgScore = attemptedTopics.length > 0
      ? Math.round(attemptedTopics.reduce((s, t) => s + t.avgScore, 0) / attemptedTopics.length)
      : 0;
    const scoreFactor = Math.round((avgScore / 100) * 40);

    // ── Factor 2: Topic coverage (25%) ─────────────────────────────────────────
    const totalTopics   = allTopics.length;
    const coveredTopics = Object.keys(topicStats).filter(t => topicStats[t].attempts > 0).length;
    const coveragePct   = totalTopics > 0 ? (coveredTopics / totalTopics) * 100 : 0;
    const coverageFactor = Math.round((coveragePct / 100) * 25);

    // ── Factor 3: Hard difficulty performance (20%) ────────────────────────────
    // Approximated via best scores (top 30% = likely hard)
    const bestScores    = attemptedTopics.map(t => t.bestScore);
    const hardAvg       = bestScores.length > 0
      ? bestScores.reduce((s, b) => s + b, 0) / bestScores.length : 0;
    const hardFactor    = Math.round((hardAvg / 100) * 20);

    // ── Factor 4: Consistency (15%) ───────────────────────────────────────────
    const weekly        = analytics.weeklyData || [];
    const recentAvg     = weekly.length > 0
      ? weekly.slice(-7).reduce((s, d) => s + d.avgScore, 0) / weekly.slice(-7).length : 0;
    const streak        = Storage.DailyStreak.get().count;
    const consistencyFactor = Math.min(15, Math.round((recentAvg / 100) * 10 + Math.min(streak, 5)));

    const totalScore    = scoreFactor + coverageFactor + hardFactor + consistencyFactor;
    const clampedScore  = Math.min(100, Math.max(0, totalScore));

    const grade = clampedScore >= 80 ? 'Interview Ready 🚀'
                : clampedScore >= 60 ? 'Almost Ready 📈'
                : clampedScore >= 40 ? 'Needs Practice 📚'
                : 'Just Starting 🌱';

    return {
      score: clampedScore,
      grade,
      breakdown: {
        avgScore:    { value: avgScore,    factor: scoreFactor,       label: 'Average Score (40%)' },
        coverage:    { value: Math.round(coveragePct), factor: coverageFactor, label: 'Topic Coverage (25%)' },
        hardPerf:    { value: Math.round(hardAvg),     factor: hardFactor,    label: 'Best Performance (20%)' },
        consistency: { value: streak,      factor: consistencyFactor, label: 'Consistency (15%)' }
      },
      coveredTopics,
      totalTopics
    };
  }

  // ─── Weak & Strong Topic Analysis ────────────────────────────────────────────

  /**
   * Get analysis of performance gaps.
   * @returns {{ weak, strong, notAttempted, recommended }}
   */
  function analyseTopics() {
    const analytics   = Storage.Analytics.get();
    const topicStats  = analytics.topicStats || {};
    const allTopics   = QuizEngine.getTopics();

    const weak         = [];
    const strong       = [];
    const notAttempted = [];

    allTopics.forEach(t => {
      const stats = topicStats[t.name];
      if (!stats || stats.attempts === 0) {
        notAttempted.push(t.name);
      } else if (stats.avgScore < CONFIG.weakThreshold) {
        weak.push({ topic: t.name, category: t.category, avgScore: stats.avgScore, attempts: stats.attempts });
      } else if (stats.avgScore >= CONFIG.strongThreshold) {
        strong.push({ topic: t.name, category: t.category, avgScore: stats.avgScore, attempts: stats.attempts });
      }
    });

    // Recommended: weak topics first, then not-attempted
    const recommended = [
      ...weak.sort((a, b) => a.avgScore - b.avgScore).slice(0, 5).map(t => t.topic),
      ...notAttempted.slice(0, 3)
    ].slice(0, 6);

    return { weak, strong, notAttempted, recommended };
  }

  // ─── Adaptive Question Selection ─────────────────────────────────────────────

  /**
   * Select interview questions with adaptive weighting:
   *   - Weak topics get more questions
   *   - Not-attempted topics get at least 1 question
   *   - Progressive difficulty across the session
   * @param {string} language
   * @returns {Array} questions
   */
  function selectAdaptiveQuestions(language) {
    const { weak, notAttempted } = analyseTopics();
    const allTopics  = QuizEngine.getTopics();
    const weakNames  = new Set(weak.map(t => t.topic));
    const naNames    = new Set(notAttempted);
    const selected   = [];

    // Phase 1: Easy questions (0–6)
    const easyPool = _getQuestionsForPhase('easy', language, allTopics, weakNames);
    selected.push(..._pickN(easyPool, 7));

    // Phase 2: Medium questions (7–14)
    const medPool  = _getQuestionsForPhase('medium', language, allTopics, weakNames);
    selected.push(..._pickN(medPool, 8));

    // Phase 3: Hard questions (15–19)
    const hardPool = _getQuestionsForPhase('hard', language, allTopics, weakNames);
    selected.push(..._pickN(hardPool, 5));

    // Ensure we have enough
    const total = CONFIG.totalQuestions;
    if (selected.length < total) {
      const extras = QuizEngine.getMixedQuestions(language, total - selected.length);
      selected.push(...extras);
    }

    return selected.slice(0, total);
  }

  function _getQuestionsForPhase(difficulty, language, topics, weakTopicNames) {
    let pool = [];
    topics.forEach(t => {
      const qs = QuizEngine.filterQuestions({
        topic: t.name, language, difficulty, shuffle: true, limit: 2
      });
      if (weakTopicNames.has(t.name)) {
        pool.push(...qs, ...qs); // Double weight for weak topics
      } else {
        pool.push(...qs);
      }
    });
    return _shuffleArr(pool);
  }

  function _pickN(arr, n) {
    const seen = new Set();
    const out  = [];
    for (const q of arr) {
      if (!seen.has(q.id)) { seen.add(q.id); out.push(q); }
      if (out.length >= n) break;
    }
    return out;
  }

  // ─── Session Start ────────────────────────────────────────────────────────────

  /**
   * Start an interview mode session via QuizEngine.
   * @param {string} language
   * @param {Function} onExpire
   * @param {Function} onUpdate
   * @returns {Object} session
   */
  function startSession(language, onExpire, onUpdate) {
    return QuizEngine.startSession({
      topic:      'Interview Mode',
      category:   'Mixed',
      difficulty: 'medium',   // baseline — actual difficulty is per-question
      language,
      mode:       'interview',
      onExpire,
      onUpdate
    });
  }

  // ─── Render: Landing Page ─────────────────────────────────────────────────────

  /**
   * Render the Interview Mode landing page.
   * @param {string} containerId
   */
  function renderLanding(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const readiness   = computeReadinessScore();
    const analysis    = analyseTopics();
    const profile     = Storage.UserProfile.get();

    container.innerHTML = `
      <!-- Readiness Score Hero -->
      <div class="qc-card qc-card--glow mb-4 text-center p-4">
        <div style="font-size:3rem;margin-bottom:8px">🎯</div>
        <h5 class="text-light mb-1">Interview Readiness Score</h5>
        <p class="text-muted small mb-3">Based on your quiz history across all topics</p>

        <!-- Circular Score -->
        <div class="qc-readiness-ring mx-auto mb-3" style="
          width:140px;height:140px;border-radius:50%;
          background:conic-gradient(
            ${_readinessColor(readiness.score)} 0deg,
            ${_readinessColor(readiness.score)} ${readiness.score * 3.6}deg,
            rgba(255,255,255,0.08) ${readiness.score * 3.6}deg
          );
          display:flex;align-items:center;justify-content:center;
          position:relative;
        ">
          <div style="
            width:110px;height:110px;border-radius:50%;
            background:#0f0f1a;
            display:flex;flex-direction:column;align-items:center;justify-content:center;
          ">
            <span style="font-size:2rem;font-weight:700;color:${_readinessColor(readiness.score)}">
              ${readiness.score}
            </span>
            <span style="font-size:0.65rem;color:#94a3b8;letter-spacing:1px">/ 100</span>
          </div>
        </div>

        <div class="badge fs-6 px-3 py-2 mb-3" style="background:${_readinessColor(readiness.score)}22;color:${_readinessColor(readiness.score)}">
          ${readiness.grade}
        </div>

        <!-- Breakdown bars -->
        <div class="text-start mt-3">
          ${Object.values(readiness.breakdown).map(b => `
            <div class="mb-2">
              <div class="d-flex justify-content-between mb-1">
                <small class="text-muted">${b.label}</small>
                <small class="text-light fw-semibold">+${b.factor}</small>
              </div>
              <div class="progress" style="height:5px">
                <div class="progress-bar" style="width:${(b.factor / parseInt(b.label.match(/\d+/)[0])) * 100}%;background:${_readinessColor(readiness.score)}"></div>
              </div>
            </div>`).join('')}
        </div>

        <div class="mt-3">
          <span class="text-muted small">Topics covered: </span>
          <span class="text-light small fw-semibold">${readiness.coveredTopics} / ${readiness.totalTopics}</span>
        </div>
      </div>

      <!-- Action Buttons -->
      <div class="row g-3 mb-4">
        <div class="col-md-6">
          <button class="btn btn-primary w-100 py-3" id="interview-start-btn">
            🚀 Start Interview Session
            <small class="d-block opacity-75 mt-1">${CONFIG.totalQuestions} questions · Mixed topics · Strict timer</small>
          </button>
        </div>
        <div class="col-md-6">
          <button class="btn btn-outline-info w-100 py-3" id="interview-practice-btn">
            📚 Targeted Practice
            <small class="d-block opacity-75 mt-1">Focus on your weak areas</small>
          </button>
        </div>
      </div>

      <!-- Weak Topics -->
      ${analysis.weak.length ? `
        <div class="qc-card mb-4">
          <div class="qc-card__header">
            <span class="qc-card__icon">⚠️</span>
            <h6 class="qc-card__title">Topics to Focus On</h6>
          </div>
          <div class="p-3">
            ${analysis.weak.slice(0, 6).map(t => `
              <div class="d-flex align-items-center justify-content-between mb-2">
                <div>
                  <span class="text-light small">${t.topic}</span>
                  <span class="badge bg-secondary ms-2 small">${t.category}</span>
                </div>
                <div class="d-flex align-items-center gap-2">
                  <div class="progress" style="width:80px;height:6px">
                    <div class="progress-bar bg-danger" style="width:${t.avgScore}%"></div>
                  </div>
                  <span class="text-danger small fw-bold">${t.avgScore}%</span>
                </div>
              </div>`).join('')}
          </div>
        </div>` : ''}

      <!-- Not Attempted -->
      ${analysis.notAttempted.length ? `
        <div class="qc-card mb-4">
          <div class="qc-card__header">
            <span class="qc-card__icon">🆕</span>
            <h6 class="qc-card__title">Not Yet Attempted (${analysis.notAttempted.length})</h6>
          </div>
          <div class="p-3">
            <div class="d-flex flex-wrap gap-2">
              ${analysis.notAttempted.slice(0, 10).map(t => `
                <span class="badge rounded-pill"
                      style="background:rgba(99,102,241,0.15);color:#818cf8;border:1px solid rgba(99,102,241,0.3)">
                  ${t}
                </span>`).join('')}
              ${analysis.notAttempted.length > 10
                ? `<span class="badge bg-secondary">+${analysis.notAttempted.length - 10} more</span>` : ''}
            </div>
          </div>
        </div>` : ''}

      <!-- Interview Tips -->
      <div class="qc-card mb-4">
        <div class="qc-card__header">
          <span class="qc-card__icon">💡</span>
          <h6 class="qc-card__title">Interview Tips</h6>
        </div>
        <div class="accordion accordion-flush" id="tips-accordion">
          ${_renderTipsAccordion()}
        </div>
      </div>`;

    // Bind buttons
    document.getElementById('interview-start-btn')?.addEventListener('click', () => {
      window.App?.navigate('interview-quiz');
    });
    document.getElementById('interview-practice-btn')?.addEventListener('click', () => {
      // Navigate to topics with weak topics pre-filtered
      window.App?.navigate('topics', { filter: 'weak' });
    });
  }

  // ─── Render: Post-Interview Summary ──────────────────────────────────────────

  /**
   * Render the interview session result with readiness update.
   * @param {string} containerId
   * @param {Object} result  – from QuizEngine.submitSession()
   */
  function renderSummary(containerId, result) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const readiness = computeReadinessScore();
    const analysis  = analyseTopics();

    const perfColor = result.percentage >= 80 ? '#22c55e'
                    : result.percentage >= 60 ? '#f59e0b' : '#ef4444';

    container.innerHTML = `
      <div class="text-center mb-4">
        <div style="font-size:3rem">🎯</div>
        <h5 class="text-light mt-2">Interview Session Complete</h5>
        <p class="text-muted small">${result.totalQuestions} questions · ${_fmtTime(result.timeTaken)}</p>
      </div>

      <!-- Score Cards -->
      <div class="row g-3 mb-4">
        <div class="col-6 col-md-3">
          <div class="qc-stat-card text-center" style="border-color:${perfColor}33">
            <div class="qc-stat-card__value" style="color:${perfColor}">${result.percentage}%</div>
            <div class="qc-stat-card__label">Score</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="qc-stat-card text-center" style="border-color:#22c55e33">
            <div class="qc-stat-card__value" style="color:#22c55e">${result.correct}</div>
            <div class="qc-stat-card__label">Correct</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="qc-stat-card text-center" style="border-color:#ef444433">
            <div class="qc-stat-card__value" style="color:#ef4444">${result.wrong}</div>
            <div class="qc-stat-card__label">Wrong</div>
          </div>
        </div>
        <div class="col-6 col-md-3">
          <div class="qc-stat-card text-center" style="border-color:${_readinessColor(readiness.score)}33">
            <div class="qc-stat-card__value" style="color:${_readinessColor(readiness.score)}">${readiness.score}</div>
            <div class="qc-stat-card__label">Readiness</div>
          </div>
        </div>
      </div>

      <!-- Readiness Grade -->
      <div class="qc-card mb-4 text-center p-3">
        <div class="badge fs-6 px-4 py-2" style="background:${_readinessColor(readiness.score)}22;color:${_readinessColor(readiness.score)}">
          ${readiness.grade}
        </div>
        <p class="text-muted small mt-2 mb-0">Your updated interview readiness grade</p>
      </div>

      <!-- Recommended Practice -->
      ${analysis.recommended.length ? `
        <div class="qc-card mb-4">
          <div class="qc-card__header">
            <span class="qc-card__icon">🎯</span>
            <h6 class="qc-card__title">Recommended Practice Areas</h6>
          </div>
          <div class="p-3 d-flex flex-wrap gap-2">
            ${analysis.recommended.map(t => `
              <button class="btn btn-sm btn-outline-primary practice-topic-btn" data-topic="${t}">
                📚 ${t}
              </button>`).join('')}
          </div>
        </div>` : ''}

      <!-- Action Buttons -->
      <div class="d-flex gap-3 flex-wrap justify-content-center">
        <button class="btn btn-primary" id="retry-interview-btn">🔄 Try Again</button>
        <button class="btn btn-outline-secondary" onclick="window.App?.navigate('results')">📊 Full Results</button>
        <button class="btn btn-outline-secondary" onclick="window.App?.navigate('home')">🏠 Home</button>
      </div>`;

    document.getElementById('retry-interview-btn')?.addEventListener('click', () => {
      window.App?.navigate('interview');
    });

    container.querySelectorAll('.practice-topic-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        window.App?.navigate('topics', { scrollTo: btn.dataset.topic });
      });
    });
  }

  // ─── HTML Helpers ─────────────────────────────────────────────────────────────

  function _renderTipsAccordion() {
    return Object.entries(INTERVIEW_TIPS).map(([category, tips], i) => `
      <div class="accordion-item bg-transparent border-0 border-bottom border-secondary">
        <h2 class="accordion-header">
          <button class="accordion-button collapsed bg-transparent text-light py-2" type="button"
                  data-bs-toggle="collapse" data-bs-target="#tip-${i}">
            ${category}
          </button>
        </h2>
        <div id="tip-${i}" class="accordion-collapse collapse" data-bs-parent="#tips-accordion">
          <div class="accordion-body py-2">
            <ul class="list-unstyled mb-0">
              ${tips.map(tip => `<li class="text-muted small mb-1">💡 ${tip}</li>`).join('')}
            </ul>
          </div>
        </div>
      </div>`).join('');
  }

  function _readinessColor(score) {
    if (score >= 80) return '#22c55e';
    if (score >= 60) return '#f59e0b';
    if (score >= 40) return '#f97316';
    return '#ef4444';
  }

  function _fmtTime(seconds) {
    if (!seconds) return '—';
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
  }

  function _shuffleArr(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ─── Public API ───────────────────────────────────────────────────────────────
  return {
    computeReadinessScore,
    analyseTopics,
    selectAdaptiveQuestions,
    startSession,
    renderLanding,
    renderSummary,
    CONFIG,
    INTERVIEW_TIPS
  };

})();

window.InterviewMode = InterviewMode;
