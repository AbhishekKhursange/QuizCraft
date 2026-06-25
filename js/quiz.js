/**
 * QuizCraft - quiz.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Core quiz engine. Handles:
 *   - Question loading & filtering (topic / language / difficulty)
 *   - Quiz session lifecycle (start → navigate → submit → result)
 *   - Answer recording (single, true/false, multiple)
 *   - Skip / Mark-for-review / Clear-selection
 *   - Navigation palette (answered / unanswered / skipped / review)
 *   - Scoring with positive & negative marks
 *   - Result computation & review generation
 *   - XP award calculation
 *   - Achievement check triggers
 *   - Auto-save progress to Storage
 *
 * Depends on: storage.js, timer.js (both must be loaded first)
 */

'use strict';

const QuizEngine = (() => {

  // ─── Scoring Config ──────────────────────────────────────────────────────────
  const SCORING = {
    easy:   { correct: 2,  wrong: -0.5, skip: 0 },
    medium: { correct: 3,  wrong: -1,   skip: 0 },
    hard:   { correct: 4,  wrong: -1.5, skip: 0 }
  };

  const XP_AWARD = {
    easy:   { base: 10, perfectBonus: 20, speedBonus: 10 },
    medium: { base: 20, perfectBonus: 40, speedBonus: 20 },
    hard:   { base: 30, perfectBonus: 60, speedBonus: 30 }
  };

  // ─── Session State ────────────────────────────────────────────────────────────
  let _session = null;

  /**
   * Session shape:
   * {
   *   id, topic, category, difficulty, language, mode,
   *   questions: [...],
   *   currentIndex: number,
   *   answers: {
   *     [index]: {
   *       selected: number[],   // option indices chosen
   *       isCorrect: boolean,
   *       isSkipped: boolean,
   *       markedForReview: boolean,
   *       timeTaken: number     // seconds spent on this question
   *     }
   *   },
   *   startedAt: ISO string,
   *   totalTime: number,        // seconds allowed
   *   timer: QuizTimer instance,
   *   scoring: { correct, wrong, skip },
   *   status: 'active'|'paused'|'submitted'
   * }
   */

  // ─── Question Bank ────────────────────────────────────────────────────────────
  let _questionBank = null; // Loaded once from questions.json

  /**
   * Load questions.json into memory (called once at app init).
   * @returns {Promise<void>}
   */
  async function loadQuestions() {
    if (_questionBank) return; // Already loaded
    try {
      const res  = await fetch('questions.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      _questionBank = data;
      console.log(`[Quiz] Loaded ${data.questions.length} questions across ${data.topics.length} topics`);
    } catch (err) {
      console.error('[Quiz] Failed to load questions:', err);
      throw err;
    }
  }

  /**
   * Get all topics metadata.
   * @returns {Array}
   */
  function getTopics() {
    return _questionBank?.topics || [];
  }

  /**
   * Get topics filtered by category.
   * @param {string} category
   * @returns {Array}
   */
  function getTopicsByCategory(category) {
    if (!category || category === 'All') return getTopics();
    return getTopics().filter(t => t.category === category);
  }

  /**
   * Get unique category names.
   * @returns {string[]}
   */
  function getCategories() {
    return [...new Set(getTopics().map(t => t.category))];
  }

  /**
   * Filter questions for a quiz session.
   * @param {Object} opts
   * @param {string} opts.topic
   * @param {string} opts.language
   * @param {string} [opts.difficulty]  'easy'|'medium'|'hard'|'all'
   * @param {number} [opts.limit]       Max questions (default: all matching)
   * @param {boolean}[opts.shuffle]     Shuffle order (default: false)
   * @returns {Array}
   */
  function filterQuestions({ topic, language, difficulty = 'all', limit = null, shuffle = false }) {
    if (!_questionBank) return [];

    let qs = _questionBank.questions.filter(q => {
      const topicMatch = q.topic === topic;
      const langMatch  = q.language === language;
      const diffMatch  = difficulty === 'all' || q.difficulty === difficulty;
      return topicMatch && langMatch && diffMatch;
    });

    if (shuffle) qs = _shuffle(qs);
    if (limit)   qs = qs.slice(0, limit);

    return qs;
  }

  /**
   * Get mixed questions for interview mode.
   * @param {string} language
   * @param {number} count   Total questions
   * @returns {Array}
   */
  function getMixedQuestions(language, count = 20) {
    if (!_questionBank) return [];

    const topics  = getTopics();
    const perTopic = Math.max(1, Math.floor(count / topics.length));
    let   all     = [];

    topics.forEach(t => {
      const qs = filterQuestions({ topic: t.name, language, shuffle: true, limit: perTopic });
      all = all.concat(qs);
    });

    return _shuffle(all).slice(0, count);
  }

  // ─── Session Lifecycle ────────────────────────────────────────────────────────

  /**
   * Start a new quiz session.
   * @param {Object} opts
   * @param {string}   opts.topic
   * @param {string}   opts.category
   * @param {string}   opts.difficulty  'easy'|'medium'|'hard'
   * @param {string}   opts.language    'en'|'hi'|'te'
   * @param {string}   [opts.mode]      'standard'|'interview'|'daily'
   * @param {Function} [opts.onExpire]  Called when timer runs out
   * @param {Function} [opts.onUpdate]  Called on each navigation/answer change
   * @returns {Object} session
   */
  function startSession(opts) {
    const {
      topic, category, difficulty, language,
      mode = 'standard',
      onExpire, onUpdate
    } = opts;

    // Filter questions
    const isInterview = mode === 'interview';
    const questions   = isInterview
      ? getMixedQuestions(language, 20)
      : filterQuestions({ topic, language, difficulty, shuffle: true });

    if (!questions.length) {
      throw new Error(`No questions found for topic="${topic}" lang="${language}" diff="${difficulty}"`);
    }

    // Timer config
    const totalTime = isInterview
      ? getInterviewTimerDuration(difficulty, questions.length)
      : getTimerDuration(difficulty, questions.length);

    const scoring   = SCORING[difficulty] || SCORING.medium;

    _session = {
      id:           _uid(),
      topic, category, difficulty, language, mode,
      questions,
      currentIndex:  0,
      answers:       {},           // index → answer record
      startedAt:     new Date().toISOString(),
      totalTime,
      scoring,
      status:        'active',
      _onUpdate:     onUpdate || null,
      _questionStartedAt: Date.now()
    };

    // Set up timer
    _session.timer = new QuizTimer({
      duration:    totalTime,
      containerId: 'qc-timer',
      warningAt:   Math.round(totalTime * 0.20),
      criticalAt:  Math.round(totalTime * 0.10),
      onTick:      (remaining, pct) => {
        _session._timerRemaining = remaining;
      },
      onWarning:   (remaining) => {
        console.log(`[Quiz] Timer warning: ${remaining}s left`);
      },
      onExpire:    () => {
        console.log('[Quiz] Timer expired — auto-submitting');
        onExpire?.();
        submitSession();
      }
    });

    _session.timer.start();

    // Auto-save
    _autoSave();

    console.log(`[Quiz] Session started: ${topic} | ${difficulty} | ${language} | ${questions.length} Qs`);
    return _getPublicSession();
  }

  /**
   * Resume a previously saved session.
   * @returns {Object|null} session or null if none saved
   */
  function resumeSession(onExpire, onUpdate) {
    const saved = Storage.QuizProgress.load();
    if (!saved) return null;

    // Restore session from saved state
    _session = {
      ...saved,
      _onUpdate: onUpdate || null,
      _questionStartedAt: Date.now()
    };

    // Restart timer from remaining time
    _session.timer = new QuizTimer({
      duration:    saved.totalTime,
      containerId: 'qc-timer',
      warningAt:   Math.round(saved._timerRemaining * 0.30),
      criticalAt:  Math.round(saved._timerRemaining * 0.15),
      onExpire:    () => { onExpire?.(); submitSession(); }
    });

    // Adjust timer to remaining time
    if (saved._timerRemaining) {
      _session.timer.remaining = saved._timerRemaining;
    }
    _session.timer.start();

    console.log(`[Quiz] Session resumed: ${_session.topic}`);
    return _getPublicSession();
  }

  /**
   * Get current session state (read-only snapshot).
   * @returns {Object}
   */
  function getSession() {
    if (!_session) return null;
    return _getPublicSession();
  }

  function hasActiveSession() {
    return _session !== null && _session.status === 'active';
  }

  // ─── Navigation ───────────────────────────────────────────────────────────────

  /**
   * Go to a specific question by index.
   * @param {number} index 0-based
   */
  function goTo(index) {
    if (!_session) return;
    if (index < 0 || index >= _session.questions.length) return;

    // Record time spent on current question
    _recordQuestionTime();

    _session.currentIndex = index;
    _session._questionStartedAt = Date.now();
    _autoSave();
    _session._onUpdate?.(_getPublicSession());
  }

  /** Go to next question. */
  function next() {
    goTo(_session.currentIndex + 1);
  }

  /** Go to previous question. */
  function prev() {
    goTo(_session.currentIndex - 1);
  }

  // ─── Answer Recording ─────────────────────────────────────────────────────────

  /**
   * Record a selected option for the current question.
   * For single/truefalse: replaces selection.
   * For multiple: toggles selection.
   * @param {number} optionIndex
   */
  function selectOption(optionIndex) {
    if (!_session || _session.status !== 'active') return;

    const idx = _session.currentIndex;
    const q   = _session.questions[idx];
    if (!q) return;

    const record = _session.answers[idx] || _newAnswerRecord();

    if (q.type === 'multiple') {
      // Toggle multi-select
      const pos = record.selected.indexOf(optionIndex);
      if (pos === -1) {
        record.selected.push(optionIndex);
      } else {
        record.selected.splice(pos, 1);
      }
    } else {
      // Single / True-False: replace
      record.selected = [optionIndex];
    }

    record.isSkipped = false;
    _session.answers[idx] = record;
    _autoSave();
    _session._onUpdate?.(_getPublicSession());
  }

  /**
   * Save the current selection (explicit save button).
   * Marks the question as definitively answered.
   */
  function saveCurrentAnswer() {
    if (!_session) return;
    const idx    = _session.currentIndex;
    const record = _session.answers[idx];
    if (!record || !record.selected.length) return;

    record.isSaved = true;
    _session.answers[idx] = record;
    _autoSave();
    _session._onUpdate?.(_getPublicSession());
  }

  /**
   * Clear the selection for the current question.
   */
  function clearCurrentAnswer() {
    if (!_session) return;
    const idx    = _session.currentIndex;
    const record = _session.answers[idx];
    if (!record) return;

    record.selected = [];
    record.isSaved  = false;
    _session.answers[idx] = record;
    _autoSave();
    _session._onUpdate?.(_getPublicSession());
  }

  /**
   * Skip the current question (move without answering).
   */
  function skipCurrent() {
    if (!_session) return;
    const idx    = _session.currentIndex;
    const record = _session.answers[idx] || _newAnswerRecord();

    record.isSkipped = true;
    record.selected  = [];
    _session.answers[idx] = record;

    _autoSave();
    // Auto-advance
    next();
  }

  /**
   * Toggle "mark for review" flag on the current question.
   */
  function toggleMarkForReview() {
    if (!_session) return;
    const idx    = _session.currentIndex;
    const record = _session.answers[idx] || _newAnswerRecord();

    record.markedForReview = !record.markedForReview;
    _session.answers[idx]  = record;
    _autoSave();
    _session._onUpdate?.(_getPublicSession());
    return record.markedForReview;
  }

  // ─── Question State Queries ────────────────────────────────────────────────────

  /** Get the answer record for a specific question index. */
  function getAnswerRecord(index) {
    return _session?.answers[index] || null;
  }

  /** Get the current question object. */
  function getCurrentQuestion() {
    if (!_session) return null;
    return _session.questions[_session.currentIndex] || null;
  }

  /**
   * Get the navigation palette state (used to render the question grid).
   * @returns {Array<{ index, status: 'answered'|'unanswered'|'skipped'|'review'|'review-answered' }>}
   */
  function getPaletteStatus() {
    if (!_session) return [];
    return _session.questions.map((_, i) => {
      const record = _session.answers[i];
      let status   = 'unanswered';

      if (record) {
        if (record.markedForReview && record.selected.length) status = 'review-answered';
        else if (record.markedForReview)                       status = 'review';
        else if (record.isSkipped)                             status = 'skipped';
        else if (record.selected.length)                       status = 'answered';
      }

      return { index: i, status, isCurrent: i === _session.currentIndex };
    });
  }

  /**
   * Get summary counts for the palette legend.
   */
  function getPaletteSummary() {
    const palette = getPaletteStatus();
    return {
      answered:       palette.filter(p => p.status === 'answered').length,
      unanswered:     palette.filter(p => p.status === 'unanswered').length,
      skipped:        palette.filter(p => p.status === 'skipped').length,
      markedReview:   palette.filter(p => p.status.startsWith('review')).length,
      total:          palette.length
    };
  }

  // ─── Session Submission ───────────────────────────────────────────────────────

  /**
   * Submit the quiz, compute results, save to Storage, return result object.
   * @returns {Object} result
   */
  function submitSession() {
    if (!_session) return null;
    if (_session.status === 'submitted') return _session._result;

    // Record last question time
    _recordQuestionTime();

    // Stop timer
    _session.timer?.pause();
    _session.status = 'submitted';

    const result = _computeResult();
    _session._result = result;

    // Persist
    _saveResult(result);

    // Clear in-progress save
    Storage.QuizProgress.clear();

    console.log(`[Quiz] Session submitted. Score: ${result.score}/${result.maxScore} (${result.percentage}%)`);
    return result;
  }

  // ─── Result Computation ───────────────────────────────────────────────────────

  /**
   * Compute the full result object from session answers.
   * @returns {Object} result
   */
  function _computeResult() {
    const { questions, answers, scoring, difficulty, topic, category,
            language, mode, startedAt, totalTime, _timerRemaining } = _session;

    let correctCount  = 0;
    let wrongCount    = 0;
    let skippedCount  = 0;
    let rawScore      = 0;
    const reviewData  = [];

    questions.forEach((q, i) => {
      const record = answers[i] || _newAnswerRecord();
      const correct = _isCorrect(q, record.selected);

      if (record.isSkipped || !record.selected.length) {
        skippedCount++;
        rawScore += scoring.skip;
        record.isCorrect = false;
        record.isSkipped = true;
      } else if (correct) {
        correctCount++;
        rawScore += scoring.correct;
        record.isCorrect = true;
      } else {
        wrongCount++;
        rawScore += scoring.wrong;
        record.isCorrect = false;
      }

      reviewData.push({
        index:          i,
        question:       q.question,
        options:        q.options,
        type:           q.type,
        userAnswer:     record.selected,
        correctAnswer:  q.answer,
        isCorrect:      record.isCorrect,
        isSkipped:      record.isSkipped,
        explanation:    q.explanation,
        timeTaken:      record.timeTaken || 0
      });
    });

    const maxScore   = questions.length * scoring.correct;
    const finalScore = Math.max(0, rawScore);  // Floor at 0
    const percentage = maxScore > 0 ? Math.round((finalScore / maxScore) * 100) : 0;
    const accuracy   = (correctCount + wrongCount) > 0
      ? Math.round((correctCount / (correctCount + wrongCount)) * 100) : 0;

    const timeTaken  = _timerRemaining !== undefined
      ? totalTime - Math.ceil(_timerRemaining)
      : totalTime;

    const grade      = _getGrade(percentage);
    const xpEarned   = _calcXP(difficulty, percentage, timeTaken, totalTime);

    return {
      sessionId:     _session.id,
      topic, category, difficulty, language, mode,
      startedAt,
      submittedAt:   new Date().toISOString(),
      totalQuestions: questions.length,
      correct:       correctCount,
      wrong:         wrongCount,
      skipped:       skippedCount,
      score:         Math.round(finalScore),
      maxScore:      Math.round(maxScore),
      percentage,
      accuracy,
      timeTaken,
      totalTime,
      grade,
      xpEarned,
      reviewData
    };
  }

  /**
   * Check if a user's selection matches the correct answer.
   * @param {Object}   q       Question object
   * @param {number[]} selected
   * @returns {boolean}
   */
  function _isCorrect(q, selected) {
    if (!selected || !selected.length) return false;
    const correct = [...q.answer].sort().join(',');
    const chosen  = [...selected].sort().join(',');
    return correct === chosen;
  }

  /**
   * Determine certificate grade.
   * @param {number} pct
   * @returns {'Gold'|'Silver'|'Bronze'|'None'}
   */
  function _getGrade(pct) {
    if (pct >= 90) return 'Gold';
    if (pct >= 75) return 'Silver';
    if (pct >= 60) return 'Bronze';
    return 'None';
  }

  /**
   * Calculate XP to award for this result.
   */
  function _calcXP(difficulty, percentage, timeTaken, totalTime) {
    const cfg   = XP_AWARD[difficulty] || XP_AWARD.medium;
    let   xp    = Math.round((percentage / 100) * cfg.base * 10);

    if (percentage === 100) xp += cfg.perfectBonus;

    // Speed bonus: finish in < 50% of allotted time
    if (timeTaken < totalTime * 0.5) xp += cfg.speedBonus;

    return Math.max(0, xp);
  }

  // ─── Result Persistence ───────────────────────────────────────────────────────

  function _saveResult(result) {
    const profile = Storage.UserProfile.get();

    // Leaderboard
    const lbEntry = Storage.Leaderboard.add({
      name:       profile.name || 'Anonymous',
      topic:      result.topic,
      category:   result.category,
      score:      result.score,
      percentage: result.percentage,
      difficulty: result.difficulty,
      timeTaken:  result.timeTaken,
      date:       result.submittedAt,
      language:   result.language
    });

    // Profile stats
    Storage.UserProfile.updateStats({
      score:     result.percentage,
      total:     100,
      topic:     result.topic,
      timeTaken: result.timeTaken
    });

    // Analytics
    Storage.Analytics.record({
      topic:      result.topic,
      category:   result.category,
      correct:    result.correct,
      wrong:      result.wrong,
      skipped:    result.skipped,
      percentage: result.percentage,
      timeTaken:  result.timeTaken,
      language:   result.language
    });

    // XP
    const xpResult = Storage.XP.add(result.xpEarned);
    result.xpResult = xpResult;

    // Certificates
    if (result.percentage >= 60) {
      const cert = Storage.Certificates.add({
        level:      1,
        topic:      result.topic,
        category:   result.category,
        userName:   profile.name || 'Learner',
        score:      result.score,
        percentage: result.percentage,
        grade:      result.grade,
        language:   result.language
      });
      result.certificate = cert;
    }

    // Daily streak
    const streak = Storage.DailyStreak.update();
    result.streak = streak;

    // Achievements check
    _checkAchievements(result);

    return lbEntry;
  }

  // ─── Achievement Checks ───────────────────────────────────────────────────────

  function _checkAchievements(result) {
    const profile  = Storage.UserProfile.get();
    const streak   = Storage.DailyStreak.get();
    const certs    = Storage.Certificates.get();

    // First quiz
    if (profile.totalQuizzes === 1) {
      Storage.Achievements.unlock('first_quiz');
    }

    // Perfect score
    if (result.percentage === 100) {
      Storage.Achievements.unlock('perfect_score');
    }

    // Fast learner: finish in under 2 minutes (120s)
    if (result.timeTaken < 120) {
      Storage.Achievements.unlock('fast_learner');
    }

    // Quiz master: 10 quizzes
    if (profile.totalQuizzes >= 10) {
      Storage.Achievements.unlock('quiz_master');
    }

    // Topic expert: 90%+ on 3+ topics
    const analytics  = Storage.Analytics.get();
    const expertCount = Object.values(analytics.topicStats || {})
      .filter(s => s.attempts > 0 && s.bestScore >= 90).length;
    if (expertCount >= 3) {
      Storage.Achievements.unlock('topic_expert');
    }

    // Streaks
    if (streak.count >= 3) Storage.Achievements.unlock('streak_3');
    if (streak.count >= 7) Storage.Achievements.unlock('streak_7');

    // Multilingual: quizzes in 2+ languages
    const langUsage = analytics.languageUsage || {};
    const langsUsed = Object.values(langUsage).filter(v => v > 0).length;
    if (langsUsed >= 2) {
      Storage.Achievements.unlock('multilingual');
    }

    // Bookworm: 10+ bookmarks
    const bookmarks = Storage.Bookmarks.get();
    if (bookmarks.length >= 10) {
      Storage.Achievements.unlock('bookworm');
    }

    // Grand master: certificates for every category
    const categories = getCategories();
    const certCategories = [...new Set(certs.map(c => c.category))];
    if (categories.length > 0 && categories.every(c => certCategories.includes(c))) {
      Storage.Achievements.unlock('grand_master');
    }
  }

  // ─── Review Data ──────────────────────────────────────────────────────────────

  /**
   * Get the full review data after submission.
   * @returns {Array|null}
   */
  function getReviewData() {
    return _session?._result?.reviewData || null;
  }

  /**
   * Get result summary (without full review data).
   * @returns {Object|null}
   */
  function getResult() {
    if (!_session?._result) return null;
    const { reviewData, ...summary } = _session._result;
    return summary;
  }

  // ─── Live Score (for internal display) ───────────────────────────────────────

  /**
   * Compute live running score (before final submission).
   * @returns {{ score: number, correct: number, wrong: number }}
   */
  function getLiveScore() {
    if (!_session) return { score: 0, correct: 0, wrong: 0 };
    const { questions, answers, scoring } = _session;

    let score   = 0;
    let correct = 0;
    let wrong   = 0;

    questions.forEach((q, i) => {
      const record = answers[i];
      if (!record || !record.selected.length) return;
      if (_isCorrect(q, record.selected)) { correct++; score += scoring.correct; }
      else                                { wrong++;   score += scoring.wrong;   }
    });

    return { score: Math.max(0, Math.round(score)), correct, wrong };
  }

  // ─── Private Helpers ──────────────────────────────────────────────────────────

  function _newAnswerRecord() {
    return {
      selected:        [],
      isCorrect:       false,
      isSkipped:       false,
      isSaved:         false,
      markedForReview: false,
      timeTaken:       0
    };
  }

  function _recordQuestionTime() {
    if (!_session) return;
    const idx     = _session.currentIndex;
    const record  = _session.answers[idx] || _newAnswerRecord();
    const elapsed = (Date.now() - (_session._questionStartedAt || Date.now())) / 1000;
    record.timeTaken += elapsed;
    _session.answers[idx] = record;
  }

  function _autoSave() {
    if (!_session) return;
    Storage.QuizProgress.save({
      id:              _session.id,
      topic:           _session.topic,
      category:        _session.category,
      difficulty:      _session.difficulty,
      language:        _session.language,
      mode:            _session.mode,
      questions:       _session.questions,
      currentIndex:    _session.currentIndex,
      answers:         _session.answers,
      startedAt:       _session.startedAt,
      totalTime:       _session.totalTime,
      scoring:         _session.scoring,
      status:          _session.status,
      _timerRemaining: _session._timerRemaining
    });
  }

  function _getPublicSession() {
    if (!_session) return null;
    return {
      id:            _session.id,
      topic:         _session.topic,
      category:      _session.category,
      difficulty:    _session.difficulty,
      language:      _session.language,
      mode:          _session.mode,
      currentIndex:  _session.currentIndex,
      totalQuestions: _session.questions.length,
      currentQuestion: _session.questions[_session.currentIndex],
      status:        _session.status,
      palette:       getPaletteStatus(),
      summary:       getPaletteSummary(),
      liveScore:     getLiveScore(),
      isFirst:       _session.currentIndex === 0,
      isLast:        _session.currentIndex === _session.questions.length - 1,
      currentAnswer: _session.answers[_session.currentIndex] || _newAnswerRecord()
    };
  }

  function _shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function _uid() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  function clearSession() {
    if (_session?.timer) _session.timer.destroy();
    _session = null;
    Storage.QuizProgress.clear();
  }

  // ─── Public API ───────────────────────────────────────────────────────────────
  return {
    // Data
    loadQuestions,
    getTopics,
    getTopicsByCategory,
    getCategories,
    filterQuestions,
    getMixedQuestions,

    // Session
    startSession,
    resumeSession,
    getSession,
    hasActiveSession,
    clearSession,

    // Navigation
    goTo,
    next,
    prev,

    // Answer
    selectOption,
    saveCurrentAnswer,
    clearCurrentAnswer,
    skipCurrent,
    toggleMarkForReview,

    // State queries
    getAnswerRecord,
    getCurrentQuestion,
    getPaletteStatus,
    getPaletteSummary,
    getLiveScore,

    // Submission & results
    submitSession,
    getResult,
    getReviewData
  };

})();

window.QuizEngine = QuizEngine;
