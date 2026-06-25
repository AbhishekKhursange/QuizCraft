/**
 * QuizCraft - storage.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Single source of truth for ALL localStorage operations.
 * No other module should read/write localStorage directly.
 *
 * Storage Keys (all prefixed with 'qc_'):
 *   qc_user_profile       – name, email, avatar
 *   qc_language           – 'en' | 'hi' | 'te'
 *   qc_theme              – 'light' | 'dark'
 *   qc_quiz_progress      – current in-progress quiz state
 *   qc_leaderboard        – array of result entries
 *   qc_achievements       – unlocked badge IDs + dates
 *   qc_certificates       – earned certificate objects
 *   qc_analytics          – topic-wise performance history
 *   qc_daily_streak       – streak counter + last-played date
 *   qc_bookmarks          – saved question IDs
 *   qc_xp                 – total XP points
 *   qc_level              – current level
 *   qc_mute               – boolean sound mute state
 *   qc_daily_challenge    – today's challenge state
 */

'use strict';

const Storage = (() => {

  // ─── Key Registry ────────────────────────────────────────────────────────────
  const KEYS = {
    USER_PROFILE:    'qc_user_profile',
    LANGUAGE:        'qc_language',
    THEME:           'qc_theme',
    QUIZ_PROGRESS:   'qc_quiz_progress',
    LEADERBOARD:     'qc_leaderboard',
    ACHIEVEMENTS:    'qc_achievements',
    CERTIFICATES:    'qc_certificates',
    ANALYTICS:       'qc_analytics',
    DAILY_STREAK:    'qc_daily_streak',
    BOOKMARKS:       'qc_bookmarks',
    XP:              'qc_xp',
    LEVEL:           'qc_level',
    MUTE:            'qc_mute',
    DAILY_CHALLENGE: 'qc_daily_challenge',
    INSTALL_PROMPT:  'qc_install_prompt_dismissed'
  };

  // ─── Low-level helpers ────────────────────────────────────────────────────────

  /**
   * Safely parse JSON; return fallback on error.
   * @param {string} raw
   * @param {*} fallback
   */
  function safeParse(raw, fallback) {
    if (raw === null || raw === undefined) return fallback;
    try { return JSON.parse(raw); }
    catch { return fallback; }
  }

  /**
   * Write a value to localStorage as JSON.
   * @param {string} key
   * @param {*} value
   * @returns {boolean} success
   */
  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      // Quota exceeded or private browsing
      console.error(`[Storage] Write failed for key "${key}":`, e);
      return false;
    }
  }

  /**
   * Read a value from localStorage.
   * @param {string} key
   * @param {*} fallback
   * @returns {*}
   */
  function read(key, fallback = null) {
    return safeParse(localStorage.getItem(key), fallback);
  }

  /**
   * Remove a key from localStorage.
   * @param {string} key
   */
  function remove(key) {
    localStorage.removeItem(key);
  }

  // ─── User Profile ─────────────────────────────────────────────────────────────

  const UserProfile = {
    /**
     * Default profile template.
     */
    _default() {
      return {
        name:           '',
        email:          '',
        avatar:         '🧠',
        joinedAt:       new Date().toISOString(),
        totalQuizzes:   0,
        totalScore:     0,
        bestScore:      0,
        averageScore:   0,
        favoriteTopic:  '',
        totalTimeTaken: 0   // seconds
      };
    },

    get() {
      return read(KEYS.USER_PROFILE, this._default());
    },

    set(profile) {
      const current = this.get();
      return write(KEYS.USER_PROFILE, { ...current, ...profile });
    },

    exists() {
      const p = this.get();
      return p.name && p.name.trim().length > 0;
    },

    /**
     * Update aggregate stats after a quiz attempt.
     * @param {{ score: number, total: number, topic: string, timeTaken: number }} result
     */
    updateStats(result) {
      const profile = this.get();
      const percentage = Math.round((result.score / result.total) * 100);

      profile.totalQuizzes   += 1;
      profile.totalScore     += percentage;
      profile.averageScore    = Math.round(profile.totalScore / profile.totalQuizzes);
      profile.bestScore       = Math.max(profile.bestScore, percentage);
      profile.totalTimeTaken += result.timeTaken || 0;
      profile.favoriteTopic   = _computeFavoriteTopic(profile.favoriteTopic, result.topic);

      return write(KEYS.USER_PROFILE, profile);
    },

    clear() {
      remove(KEYS.USER_PROFILE);
    }
  };

  /** Helper: pick the topic that appears most across analytics */
  function _computeFavoriteTopic(current, newTopic) {
    const analytics = Analytics.get();
    if (!analytics || !analytics.topicStats) return newTopic || current;

    let maxAttempts = 0;
    let fav = current;
    Object.entries(analytics.topicStats).forEach(([topic, stats]) => {
      if (stats.attempts > maxAttempts) {
        maxAttempts = stats.attempts;
        fav = topic;
      }
    });
    return fav;
  }

  // ─── Language ─────────────────────────────────────────────────────────────────

  const Language = {
    SUPPORTED: ['en', 'hi', 'te'],
    LABELS: { en: 'English', hi: 'हिंदी', te: 'తెలుగు' },

    get() {
      return read(KEYS.LANGUAGE, 'en');
    },

    set(lang) {
      if (!this.SUPPORTED.includes(lang)) {
        console.warn(`[Storage] Unsupported language: ${lang}`);
        return false;
      }
      return write(KEYS.LANGUAGE, lang);
    },

    getLabel() {
      return this.LABELS[this.get()] || 'English';
    }
  };

  // ─── Theme ────────────────────────────────────────────────────────────────────

  const Theme = {
    get() {
      return read(KEYS.THEME, 'dark');
    },

    set(theme) {
      return write(KEYS.THEME, theme === 'dark' ? 'dark' : 'light');
    },

    toggle() {
      const next = this.get() === 'dark' ? 'light' : 'dark';
      this.set(next);
      return next;
    },

    isDark() {
      return this.get() === 'dark';
    }
  };

  // ─── Sound / Mute ─────────────────────────────────────────────────────────────

  const Sound = {
    isMuted() {
      return read(KEYS.MUTE, false);
    },

    setMute(muted) {
      return write(KEYS.MUTE, Boolean(muted));
    },

    toggle() {
      const next = !this.isMuted();
      this.setMute(next);
      return next;
    }
  };

  // ─── Quiz Progress ────────────────────────────────────────────────────────────

  const QuizProgress = {
    /**
     * Save the current quiz state (for resume support).
     * @param {Object} state
     */
    save(state) {
      return write(KEYS.QUIZ_PROGRESS, {
        ...state,
        savedAt: new Date().toISOString()
      });
    },

    load() {
      return read(KEYS.QUIZ_PROGRESS, null);
    },

    clear() {
      remove(KEYS.QUIZ_PROGRESS);
    },

    exists() {
      return this.load() !== null;
    }
  };

  // ─── Leaderboard ──────────────────────────────────────────────────────────────

  const Leaderboard = {
    MAX_ENTRIES: 100,

    get() {
      return read(KEYS.LEADERBOARD, []);
    },

    /**
     * Add a new result entry and re-sort.
     * @param {{ name: string, topic: string, score: number, percentage: number, date: string, timeTaken: number }} entry
     */
    add(entry) {
      const entries = this.get();
      entries.push({
        id:         _uid(),
        name:       entry.name       || 'Anonymous',
        topic:      entry.topic      || 'Unknown',
        category:   entry.category   || '',
        score:      entry.score      || 0,
        percentage: entry.percentage || 0,
        difficulty: entry.difficulty || 'medium',
        timeTaken:  entry.timeTaken  || 0,
        date:       entry.date       || new Date().toISOString(),
        language:   entry.language   || 'en'
      });

      // Sort by percentage DESC, then by timeTaken ASC (faster = better tiebreak)
      entries.sort((a, b) =>
        b.percentage - a.percentage || a.timeTaken - b.timeTaken
      );

      // Cap at MAX_ENTRIES
      const trimmed = entries.slice(0, this.MAX_ENTRIES);
      write(KEYS.LEADERBOARD, trimmed);
      return trimmed;
    },

    /** Get top N entries, optionally filtered by topic */
    getTop(n = 10, topic = null) {
      let entries = this.get();
      if (topic) entries = entries.filter(e => e.topic === topic);
      return entries.slice(0, n);
    },

    /** Get rank of a specific entry by id */
    getRank(id) {
      const entries = this.get();
      const idx = entries.findIndex(e => e.id === id);
      return idx === -1 ? null : idx + 1;
    },

    clear() {
      remove(KEYS.LEADERBOARD);
    }
  };

  // ─── Achievements ─────────────────────────────────────────────────────────────

  const ACHIEVEMENT_DEFS = {
    first_quiz:    { id: 'first_quiz',    label: 'First Quiz',    icon: '🎯', desc: 'Complete your first quiz',          xp: 50  },
    perfect_score: { id: 'perfect_score', label: '100% Score',    icon: '💯', desc: 'Score 100% on any quiz',           xp: 200 },
    fast_learner:  { id: 'fast_learner',  label: 'Fast Learner',  icon: '⚡', desc: 'Finish a quiz under 2 minutes',    xp: 100 },
    quiz_master:   { id: 'quiz_master',   label: 'Quiz Master',   icon: '🏆', desc: 'Complete 10 quizzes',              xp: 300 },
    topic_expert:  { id: 'topic_expert',  label: 'Topic Expert',  icon: '🎓', desc: 'Score 90%+ on 3 topics',          xp: 250 },
    streak_3:      { id: 'streak_3',      label: 'On a Roll',     icon: '🔥', desc: '3-day quiz streak',               xp: 75  },
    streak_7:      { id: 'streak_7',      label: 'Unstoppable',   icon: '🌟', desc: '7-day quiz streak',               xp: 150 },
    multilingual:  { id: 'multilingual',  label: 'Multilingual',  icon: '🌐', desc: 'Take quizzes in 2+ languages',    xp: 100 },
    bookworm:      { id: 'bookworm',      label: 'Bookworm',      icon: '📚', desc: 'Bookmark 10 questions',           xp: 50  },
    grand_master:  { id: 'grand_master',  label: 'Grand Master',  icon: '👑', desc: 'Complete all categories',         xp: 1000 }
  };

  const Achievements = {
    definitions: ACHIEVEMENT_DEFS,

    get() {
      return read(KEYS.ACHIEVEMENTS, {});
    },

    /** Unlock an achievement if not already earned */
    unlock(id) {
      if (!ACHIEVEMENT_DEFS[id]) {
        console.warn(`[Storage] Unknown achievement: ${id}`);
        return false;
      }
      const earned = this.get();
      if (earned[id]) return false; // Already unlocked

      earned[id] = {
        unlockedAt: new Date().toISOString(),
        ...ACHIEVEMENT_DEFS[id]
      };
      write(KEYS.ACHIEVEMENTS, earned);

      // Award XP
      XP.add(ACHIEVEMENT_DEFS[id].xp);
      return true;
    },

    isUnlocked(id) {
      return Boolean(this.get()[id]);
    },

    getAll() {
      const earned = this.get();
      return Object.values(ACHIEVEMENT_DEFS).map(def => ({
        ...def,
        earned:     Boolean(earned[def.id]),
        unlockedAt: earned[def.id]?.unlockedAt || null
      }));
    },

    getEarned() {
      return this.getAll().filter(a => a.earned);
    },

    clear() {
      remove(KEYS.ACHIEVEMENTS);
    }
  };

  // ─── Certificates ─────────────────────────────────────────────────────────────

  const Certificates = {
    get() {
      return read(KEYS.CERTIFICATES, []);
    },

    /**
     * Save an earned certificate.
     * @param {Object} cert
     */
    add(cert) {
      const certs = this.get();
      // Prevent duplicate topic certificates
      const exists = certs.find(c => c.topic === cert.topic && c.level === cert.level);
      if (exists) {
        // Update if new score is higher
        if (cert.percentage > exists.percentage) {
          exists.percentage  = cert.percentage;
          exists.score       = cert.score;
          exists.grade       = cert.grade;
          exists.issuedAt    = cert.issuedAt;
          write(KEYS.CERTIFICATES, certs);
        }
        return exists;
      }

      const newCert = {
        id:          _uid(),
        certificateId: _certId(),
        level:       cert.level       || 1,
        topic:       cert.topic       || '',
        category:    cert.category    || '',
        userName:    cert.userName    || '',
        score:       cert.score       || 0,
        percentage:  cert.percentage  || 0,
        grade:       cert.grade       || 'Bronze',
        issuedAt:    cert.issuedAt    || new Date().toISOString(),
        language:    cert.language    || 'en'
      };
      certs.push(newCert);
      write(KEYS.CERTIFICATES, certs);
      return newCert;
    },

    getByTopic(topic) {
      return this.get().find(c => c.topic === topic) || null;
    },

    getByCategory(category) {
      return this.get().filter(c => c.category === category);
    },

    getByLevel(level) {
      return this.get().filter(c => c.level === level);
    },

    clear() {
      remove(KEYS.CERTIFICATES);
    }
  };

  // ─── Analytics ────────────────────────────────────────────────────────────────

  const Analytics = {
    _default() {
      return {
        totalAttempts:  0,
        totalCorrect:   0,
        totalWrong:     0,
        totalSkipped:   0,
        totalTimeTaken: 0,
        topicStats:     {},   // { [topic]: { attempts, correct, wrong, skipped, avgScore, bestScore } }
        categoryStats:  {},   // { [category]: { attempts, avgScore } }
        recentAttempts: [],   // last 20 attempts
        weeklyData:     [],   // last 7 days summary
        languageUsage:  { en: 0, hi: 0, te: 0 }
      };
    },

    get() {
      return read(KEYS.ANALYTICS, this._default());
    },

    /**
     * Record a completed quiz attempt.
     * @param {Object} result
     */
    record(result) {
      const data = this.get();

      // Global stats
      data.totalAttempts  += 1;
      data.totalCorrect   += result.correct   || 0;
      data.totalWrong     += result.wrong     || 0;
      data.totalSkipped   += result.skipped   || 0;
      data.totalTimeTaken += result.timeTaken || 0;

      // Language usage
      if (result.language && data.languageUsage[result.language] !== undefined) {
        data.languageUsage[result.language] += 1;
      }

      // Topic stats
      const t = result.topic;
      if (t) {
        if (!data.topicStats[t]) {
          data.topicStats[t] = { attempts: 0, correct: 0, wrong: 0, skipped: 0, avgScore: 0, bestScore: 0, totalScore: 0 };
        }
        const ts = data.topicStats[t];
        ts.attempts  += 1;
        ts.correct   += result.correct  || 0;
        ts.wrong     += result.wrong    || 0;
        ts.skipped   += result.skipped  || 0;
        ts.totalScore+= result.percentage || 0;
        ts.avgScore   = Math.round(ts.totalScore / ts.attempts);
        ts.bestScore  = Math.max(ts.bestScore, result.percentage || 0);
      }

      // Category stats
      const c = result.category;
      if (c) {
        if (!data.categoryStats[c]) {
          data.categoryStats[c] = { attempts: 0, totalScore: 0, avgScore: 0 };
        }
        const cs = data.categoryStats[c];
        cs.attempts   += 1;
        cs.totalScore += result.percentage || 0;
        cs.avgScore    = Math.round(cs.totalScore / cs.attempts);
      }

      // Recent attempts (keep last 20)
      data.recentAttempts.unshift({
        topic:      result.topic,
        category:   result.category,
        percentage: result.percentage,
        score:      result.score,
        date:       new Date().toISOString(),
        timeTaken:  result.timeTaken
      });
      data.recentAttempts = data.recentAttempts.slice(0, 20);

      // Weekly data
      _updateWeeklyData(data, result);

      return write(KEYS.ANALYTICS, data);
    },

    getTopicPerformance(topic) {
      const data = this.get();
      return data.topicStats[topic] || null;
    },

    getWeakTopics(threshold = 60) {
      const data = this.get();
      return Object.entries(data.topicStats)
        .filter(([, s]) => s.attempts > 0 && s.avgScore < threshold)
        .map(([topic, s]) => ({ topic, avgScore: s.avgScore, attempts: s.attempts }))
        .sort((a, b) => a.avgScore - b.avgScore);
    },

    getStrongTopics(threshold = 80) {
      const data = this.get();
      return Object.entries(data.topicStats)
        .filter(([, s]) => s.attempts > 0 && s.avgScore >= threshold)
        .map(([topic, s]) => ({ topic, avgScore: s.avgScore, attempts: s.attempts }))
        .sort((a, b) => b.avgScore - a.avgScore);
    },

    clear() {
      remove(KEYS.ANALYTICS);
    }
  };

  /** Helper: Update or add today's entry in weeklyData */
  function _updateWeeklyData(data, result) {
    const today = new Date().toISOString().split('T')[0];
    const entry = data.weeklyData.find(d => d.date === today);
    if (entry) {
      entry.attempts   += 1;
      entry.totalScore += result.percentage || 0;
      entry.avgScore    = Math.round(entry.totalScore / entry.attempts);
    } else {
      data.weeklyData.push({
        date:       today,
        attempts:   1,
        totalScore: result.percentage || 0,
        avgScore:   result.percentage || 0
      });
    }
    // Keep only last 7 days
    data.weeklyData = data.weeklyData
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);
  }

  // ─── Daily Streak ─────────────────────────────────────────────────────────────

  const DailyStreak = {
    get() {
      return read(KEYS.DAILY_STREAK, { count: 0, lastDate: null, longestStreak: 0 });
    },

    /**
     * Call once after completing a quiz. Updates streak automatically.
     * @returns {{ count: number, isNewRecord: boolean, extended: boolean }}
     */
    update() {
      const streak = this.get();
      const today  = new Date().toISOString().split('T')[0];
      const last   = streak.lastDate;

      if (last === today) {
        // Already played today — no change
        return { count: streak.count, isNewRecord: false, extended: false };
      }

      const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
      const extended  = last === yesterday;

      streak.count        = extended ? streak.count + 1 : 1;
      streak.lastDate     = today;
      streak.longestStreak = Math.max(streak.longestStreak, streak.count);

      write(KEYS.DAILY_STREAK, streak);
      return {
        count:       streak.count,
        isNewRecord: streak.count === streak.longestStreak && streak.count > 1,
        extended
      };
    },

    isTodayPlayed() {
      const streak = this.get();
      const today  = new Date().toISOString().split('T')[0];
      return streak.lastDate === today;
    },

    clear() {
      remove(KEYS.DAILY_STREAK);
    }
  };

  // ─── Bookmarks ────────────────────────────────────────────────────────────────

  const Bookmarks = {
    get() {
      return read(KEYS.BOOKMARKS, []);
    },

    /** @param {{ id: string, question: string, topic: string, answer: number[], explanation: string }} q */
    add(q) {
      const bm = this.get();
      if (!bm.find(b => b.id === q.id)) {
        bm.push({ ...q, savedAt: new Date().toISOString() });
        write(KEYS.BOOKMARKS, bm);
        return true;
      }
      return false;
    },

    remove(id) {
      const bm = this.get().filter(b => b.id !== id);
      write(KEYS.BOOKMARKS, bm);
    },

    toggle(q) {
      return this.isBookmarked(q.id) ? (this.remove(q.id), false) : (this.add(q), true);
    },

    isBookmarked(id) {
      return this.get().some(b => b.id === id);
    },

    getByTopic(topic) {
      return this.get().filter(b => b.topic === topic);
    },

    clear() {
      remove(KEYS.BOOKMARKS);
    }
  };

  // ─── XP & Levels ─────────────────────────────────────────────────────────────

  /** XP thresholds per level (index = level number) */
  const LEVEL_THRESHOLDS = [0, 100, 250, 500, 850, 1300, 1900, 2700, 3700, 5000, 7000];
  const LEVEL_TITLES     = [
    'Newcomer', 'Learner', 'Explorer', 'Challenger',
    'Scholar', 'Expert', 'Master', 'Champion', 'Legend', 'Guru', 'Grandmaster'
  ];

  const XP = {
    get() {
      return read(KEYS.XP, 0);
    },

    getLevel() {
      return read(KEYS.LEVEL, 1);
    },

    add(points) {
      const current  = this.get();
      const newTotal = current + points;
      write(KEYS.XP, newTotal);
      const newLevel = this._calcLevel(newTotal);
      const oldLevel = this.getLevel();
      if (newLevel > oldLevel) {
        write(KEYS.LEVEL, newLevel);
        return { levelUp: true, oldLevel, newLevel, xp: newTotal };
      }
      return { levelUp: false, xp: newTotal, level: newLevel };
    },

    _calcLevel(xp) {
      let level = 1;
      for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
        if (xp >= LEVEL_THRESHOLDS[i]) { level = i + 1; break; }
      }
      return Math.min(level, LEVEL_TITLES.length);
    },

    getProgressToNext() {
      const xp       = this.get();
      const level    = this.getLevel();
      const current  = LEVEL_THRESHOLDS[level - 1] || 0;
      const next     = LEVEL_THRESHOLDS[level]     || LEVEL_THRESHOLDS[LEVEL_THRESHOLDS.length - 1];
      const progress = Math.min(100, Math.round(((xp - current) / (next - current)) * 100));
      return {
        xp, level,
        title:       LEVEL_TITLES[level - 1] || 'Grandmaster',
        nextTitle:   LEVEL_TITLES[level]     || 'Grandmaster',
        current, next,
        progress
      };
    },

    getTitle(level) {
      return LEVEL_TITLES[(level || this.getLevel()) - 1] || 'Grandmaster';
    }
  };

  // ─── Daily Challenge ──────────────────────────────────────────────────────────

  const DailyChallenge = {
    get() {
      return read(KEYS.DAILY_CHALLENGE, null);
    },

    save(state) {
      return write(KEYS.DAILY_CHALLENGE, {
        ...state,
        date: new Date().toISOString().split('T')[0]
      });
    },

    isCompletedToday() {
      const dc    = this.get();
      const today = new Date().toISOString().split('T')[0];
      return dc && dc.date === today && dc.completed;
    },

    clear() {
      remove(KEYS.DAILY_CHALLENGE);
    }
  };

  // ─── Install Prompt ───────────────────────────────────────────────────────────

  const InstallPrompt = {
    isDismissed() {
      return read(KEYS.INSTALL_PROMPT, false);
    },

    dismiss() {
      return write(KEYS.INSTALL_PROMPT, true);
    }
  };

  // ─── Global Operations ────────────────────────────────────────────────────────

  /**
   * Export all stored data as a JSON blob (for backup).
   * @returns {string} JSON string
   */
  function exportAll() {
    const data = {};
    Object.entries(KEYS).forEach(([name, key]) => {
      data[name] = read(key);
    });
    return JSON.stringify({ exportedAt: new Date().toISOString(), version: '1.0.0', data }, null, 2);
  }

  /**
   * Import previously exported data.
   * @param {string} jsonStr
   * @returns {boolean}
   */
  function importAll(jsonStr) {
    try {
      const { data } = JSON.parse(jsonStr);
      Object.entries(KEYS).forEach(([name, key]) => {
        if (data[name] !== undefined) write(key, data[name]);
      });
      return true;
    } catch (e) {
      console.error('[Storage] Import failed:', e);
      return false;
    }
  }

  /**
   * Wipe ALL QuizCraft data from localStorage.
   */
  function clearAll() {
    Object.values(KEYS).forEach(key => localStorage.removeItem(key));
    console.log('[Storage] All QuizCraft data cleared');
  }

  /**
   * Get storage usage stats.
   * @returns {{ used: number, keys: number }}
   */
  function getUsage() {
    let bytes = 0;
    let keys  = 0;
    Object.values(KEYS).forEach(key => {
      const val = localStorage.getItem(key);
      if (val) { bytes += val.length * 2; keys++; }
    });
    return { usedBytes: bytes, usedKB: (bytes / 1024).toFixed(2), keys };
  }

  // ─── Private Utilities ────────────────────────────────────────────────────────

  /** Generate a short unique ID */
  function _uid() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
  }

  /** Generate a certificate ID like QC-2025-A3F9B */
  function _certId() {
    const year = new Date().getFullYear();
    const rand = Math.random().toString(36).substr(2, 5).toUpperCase();
    return `QC-${year}-${rand}`;
  }

  // ─── Public API ───────────────────────────────────────────────────────────────
  return {
    KEYS,
    UserProfile,
    Language,
    Theme,
    Sound,
    QuizProgress,
    Leaderboard,
    Achievements,
    Certificates,
    Analytics,
    DailyStreak,
    Bookmarks,
    XP,
    DailyChallenge,
    InstallPrompt,
    exportAll,
    importAll,
    clearAll,
    getUsage
  };

})();

// Make globally available
window.Storage = Storage;
