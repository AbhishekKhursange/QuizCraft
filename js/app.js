/**
 * QuizCraft - app.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Master orchestrator and SPA router.
 *
 * Responsibilities:
 *   - Hash-based SPA routing (#home, #topics, #quiz, #results, etc.)
 *   - Page rendering & lifecycle management
 *   - Theme / Language initialisation
 *   - User profile setup flow
 *   - Sound Manager
 *   - PWA install prompt
 *   - Service Worker registration
 *   - Toast notifications
 *   - Global event delegation
 *   - Gamification UI (XP bar, level badge, streak)
 *   - Daily challenge
 *
 * Route map:
 *   #home          → Home / Landing page
 *   #topics        → Topic selection grid
 *   #profile-setup → Name/email capture
 *   #quiz          → Active quiz screen
 *   #results       → Post-quiz result page
 *   #review        → Question-by-question review
 *   #leaderboard   → Leaderboard
 *   #analytics     → Analytics dashboard
 *   #certificates  → Certificate gallery
 *   #bookmarks     → Bookmarked questions
 *   #interview     → Interview mode landing
 *   #interview-quiz→ Interview quiz session
 *   #achievements  → Badges & achievements
 *   #settings      → App settings
 *
 * Load order (index.html):
 *   storage.js → timer.js → quiz.js → analytics.js → certificates.js
 *   → leaderboard.js → bookmarks.js → interview-mode.js → app.js
 *
 * Depends on: ALL other JS modules
 */

'use strict';

// ─── Sound Manager ────────────────────────────────────────────────────────────
const SoundManager = (() => {
  const ctx     = window.AudioContext ? new AudioContext() : null;
  const SOUNDS  = {
    correct: { freq: 523.25, dur: 0.15, type: 'sine',   gain: 0.3  },
    wrong:   { freq: 220,    dur: 0.25, type: 'sawtooth',gain: 0.2  },
    warning: { freq: 440,    dur: 0.4,  type: 'sine',   gain: 0.25 },
    end:     { freq: 349.23, dur: 0.6,  type: 'sine',   gain: 0.35 },
    click:   { freq: 880,    dur: 0.05, type: 'sine',   gain: 0.15 },
    unlock:  { freq: 659.25, dur: 0.3,  type: 'sine',   gain: 0.3  }
  };

  function play(type) {
    if (Storage.Sound.isMuted() || !ctx) return;
    try {
      const cfg  = SOUNDS[type];
      if (!cfg) return;
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type      = cfg.type;
      osc.frequency.setValueAtTime(cfg.freq, ctx.currentTime);
      gain.gain.setValueAtTime(cfg.gain, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + cfg.dur);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + cfg.dur);

      // Chord for 'correct' & 'unlock'
      if (type === 'correct' || type === 'unlock') {
        const osc2 = ctx.createOscillator();
        const g2   = ctx.createGain();
        osc2.connect(g2); g2.connect(ctx.destination);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(cfg.freq * 1.25, ctx.currentTime);
        g2.gain.setValueAtTime(cfg.gain * 0.6, ctx.currentTime);
        g2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + cfg.dur);
        osc2.start(ctx.currentTime);
        osc2.stop(ctx.currentTime + cfg.dur);
      }
    } catch (e) { /* AudioContext suspended */ }
  }

  function resume() {
    if (ctx?.state === 'suspended') ctx.resume();
  }

  return { play, resume };
})();
window.SoundManager = SoundManager;

// ─── App ──────────────────────────────────────────────────────────────────────
const App = (() => {

  // ─── State ─────────────────────────────────────────────────────────────────
  let _currentRoute  = 'home';
  let _routeParams   = {};
  let _pendingTopic  = null;   // Topic chosen before profile setup
  let _lastResult    = null;   // Last quiz result (for result page)
  let _deferredPrompt = null;  // PWA install prompt

  // ─── i18n Labels ─────────────────────────────────────────────────────────────
  const I18N = {
    en: {
      startQuiz: 'Start Quiz', next: 'Next', prev: 'Previous',
      skip: 'Skip', markReview: 'Mark for Review', clearAnswer: 'Clear',
      submit: 'Submit Quiz', timeLeft: 'Time Left',
      correct: 'Correct', wrong: 'Wrong', skipped: 'Skipped',
      score: 'Score', percentage: 'Percentage', accuracy: 'Accuracy',
      timeTaken: 'Time Taken', viewReview: 'View Review', playAgain: 'Play Again',
      home: 'Home', topics: 'Topics', leaderboard: 'Leaderboard',
      analytics: 'Analytics', certificates: 'Certificates',
      bookmarks: 'Bookmarks', interview: 'Interview Prep', settings: 'Settings',
      easy: 'Easy', medium: 'Medium', hard: 'Hard',
      selectDifficulty: 'Select Difficulty', selectLanguage: 'Select Language',
      yourName: 'Your Name', yourEmail: 'Your Email (Optional)',
      searchTopics: 'Search topics...', allTopics: 'All Topics',
      noResults: 'No topics found', loading: 'Loading...',
      darkMode: 'Dark Mode', sound: 'Sound', language: 'Language',
      congratulations: 'Congratulations!', tryAgain: 'Try Again',
      newBadge: 'New Badge Unlocked!', levelUp: 'Level Up!',
      questions: 'Questions', minutes: 'min'
    },
    hi: {
      startQuiz: 'क्विज़ शुरू करें', next: 'अगला', prev: 'पिछला',
      skip: 'छोड़ें', markReview: 'समीक्षा के लिए चिह्नित करें', clearAnswer: 'हटाएं',
      submit: 'क्विज़ जमा करें', timeLeft: 'शेष समय',
      correct: 'सही', wrong: 'गलत', skipped: 'छोड़े',
      score: 'स्कोर', percentage: 'प्रतिशत', accuracy: 'सटीकता',
      timeTaken: 'लिया गया समय', viewReview: 'समीक्षा देखें', playAgain: 'फिर खेलें',
      home: 'होम', topics: 'विषय', leaderboard: 'लीडरबोर्ड',
      analytics: 'विश्लेषण', certificates: 'प्रमाणपत्र',
      bookmarks: 'बुकमार्क', interview: 'इंटरव्यू तैयारी', settings: 'सेटिंग्स',
      easy: 'आसान', medium: 'मध्यम', hard: 'कठिन',
      selectDifficulty: 'कठिनाई चुनें', selectLanguage: 'भाषा चुनें',
      yourName: 'आपका नाम', yourEmail: 'ईमेल (वैकल्पिक)',
      searchTopics: 'विषय खोजें...', allTopics: 'सभी विषय',
      noResults: 'कोई विषय नहीं मिला', loading: 'लोड हो रहा है...',
      darkMode: 'डार्क मोड', sound: 'ध्वनि', language: 'भाषा',
      congratulations: 'बधाई हो!', tryAgain: 'फिर कोशिश करें',
      newBadge: 'नया बैज मिला!', levelUp: 'लेवल अप!',
      questions: 'प्रश्न', minutes: 'मिनट'
    },
    te: {
      startQuiz: 'క్విజ్ ప్రారంభించండి', next: 'తదుపరి', prev: 'వెనుక',
      skip: 'దాటవేయి', markReview: 'సమీక్షకు గుర్తించండి', clearAnswer: 'తొలగించు',
      submit: 'క్విజ్ సమర్పించండి', timeLeft: 'మిగిలిన సమయం',
      correct: 'సరైన', wrong: 'తప్పు', skipped: 'దాటవేసిన',
      score: 'స్కోర్', percentage: 'శాతం', accuracy: 'ఖచ్చితత్వం',
      timeTaken: 'తీసుకున్న సమయం', viewReview: 'సమీక్ష చూడండి', playAgain: 'మళ్లీ ఆడండి',
      home: 'హోమ్', topics: 'అంశాలు', leaderboard: 'లీడర్‌బోర్డ్',
      analytics: 'విశ్లేషణ', certificates: 'సర్టిఫికేట్లు',
      bookmarks: 'బుక్‌మార్క్‌లు', interview: 'ఇంటర్వ్యూ సన్నాహం', settings: 'సెట్టింగ్‌లు',
      easy: 'సులభం', medium: 'మధ్యస్థం', hard: 'కష్టం',
      selectDifficulty: 'కష్టత ఎంచుకోండి', selectLanguage: 'భాష ఎంచుకోండి',
      yourName: 'మీ పేరు', yourEmail: 'ఇమెయిల్ (ఐచ్ఛికం)',
      searchTopics: 'అంశాలు శోధించండి...', allTopics: 'అన్ని అంశాలు',
      noResults: 'అంశాలు కనుగొనబడలేదు', loading: 'లోడ్ అవుతోంది...',
      darkMode: 'డార్క్ మోడ్', sound: 'శబ్దం', language: 'భాష',
      congratulations: 'అభినందనలు!', tryAgain: 'మళ్లీ ప్రయత్నించండి',
      newBadge: 'కొత్త బ్యాడ్జ్ అన్‌లాక్!', levelUp: 'లెవల్ అప్!',
      questions: 'ప్రశ్నలు', minutes: 'నిమి'
    }
  };

  function t(key) {
    const lang = Storage.Language.get();
    return I18N[lang]?.[key] || I18N.en[key] || key;
  }

  // ─── Init ──────────────────────────────────────────────────────────────────
  async function init() {
    // Apply theme & language immediately (prevents flash)
    _applyTheme(Storage.Theme.get());
    _applyLanguage(Storage.Language.get());

    // Load questions
    try {
      await QuizEngine.loadQuestions();
    } catch (err) {
      _showFatalError('Failed to load quiz questions. Please refresh.');
      return;
    }

    // Register service worker
    _registerSW();

    // PWA install prompt
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      _deferredPrompt = e;
      _showInstallButton();
    });

    // Route on hash change
    window.addEventListener('hashchange', _handleRoute);

    // Global click delegation
    document.addEventListener('click', _handleGlobalClick);

    // Keyboard navigation
    document.addEventListener('keydown', _handleKeydown);

    // Resume AudioContext on first interaction
    document.addEventListener('click', () => SoundManager.resume(), { once: true });

    // Render nav
    _renderNav();

    // Bind language select (delegated, called once)
    _bindNavLangSelect();

    // Initial route
    _handleRoute();

    // Init bookmark badge
    Bookmarks.initBadge();

    // Check daily streak notification
    _checkDailyStreak();

    console.log('[App] QuizCraft initialised ✓');
  }

  // ─── Router ────────────────────────────────────────────────────────────────
  function _handleRoute() {
    const hash   = window.location.hash.slice(1) || 'home';
    const [route, ...paramParts] = hash.split('?');
    _routeParams = Object.fromEntries(new URLSearchParams(paramParts.join('?')));
    _currentRoute = route;

    // Guard: profile required before quiz
    if ((route === 'quiz' || route === 'interview-quiz') && !Storage.UserProfile.exists()) {
      navigate('profile-setup');
      return;
    }

    _renderPage(route);
    _updateNavActive(route);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigate(route, params = {}) {
    const query = Object.keys(params).length
      ? '?' + new URLSearchParams(params).toString() : '';
    window.location.hash = route + query;
  }

  // ─── Page Renderer ─────────────────────────────────────────────────────────
  function _renderPage(route) {
    const main = document.getElementById('main-content');
    if (!main) return;

    // Fade out
    main.style.opacity = '0';
    main.style.transform = 'translateY(8px)';

    setTimeout(() => {
      main.innerHTML = '';

      switch (route) {
        case 'home':            _renderHome(main);          break;
        case 'topics':          _renderTopics(main);        break;
        case 'profile-setup':   _renderProfileSetup(main);  break;
        case 'quiz':            _renderQuiz(main);          break;
        case 'results':         _renderResults(main);       break;
        case 'review':          _renderReview(main);        break;
        case 'leaderboard':     _renderLeaderboard(main);   break;
        case 'analytics':       _renderAnalytics(main);     break;
        case 'certificates':    _renderCertificates(main);  break;
        case 'bookmarks':       _renderBookmarks(main);     break;
        case 'interview':       _renderInterview(main);     break;
        case 'interview-quiz':  _renderInterviewQuiz(main); break;
        case 'achievements':    _renderAchievements(main);  break;
        case 'settings':        _renderSettings(main);      break;
        default:                _renderHome(main);
      }

      // Fade in
      requestAnimationFrame(() => {
        main.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        main.style.opacity    = '1';
        main.style.transform  = 'translateY(0)';
      });
    }, 150);
  }

  // ─── HOME ──────────────────────────────────────────────────────────────────
  function _renderHome(main) {
    const profile  = Storage.UserProfile.get();
    const xp       = Storage.XP.getProgressToNext();
    const streak   = Storage.DailyStreak.get();
    const stats    = Storage.Analytics.get();
    const certs    = Storage.Certificates.get();
    const greeting = _getGreeting();
    const lang     = Storage.Language.get();

    main.innerHTML = `
      <!-- Hero -->
      <section class="qc-hero">
        <div class="qc-hero__bg"></div>
        <div class="container position-relative">
          <div class="row align-items-center min-vh-hero">
            <div class="col-lg-6 text-center text-lg-start">
              <div class="qc-hero__badge mb-3">🧠 Ultimate Quiz Platform</div>
              <h1 class="qc-hero__title">
                ${profile.name ? `${greeting}, <span class="qc-gradient-text">${profile.name}</span>!` : 'Master Any <span class="qc-gradient-text">Topic</span>'}
              </h1>
              <p class="qc-hero__subtitle">
                Test your knowledge across 22 topics in 3 languages.
                Earn certificates, climb the leaderboard, and track your growth.
              </p>
              <div class="d-flex gap-3 justify-content-center justify-content-lg-start flex-wrap mt-4">
                <button class="btn qc-btn-primary qc-btn-lg" onclick="App.navigate('topics')">
                  🚀 ${t('startQuiz')}
                </button>
                <button class="btn qc-btn-outline qc-btn-lg" onclick="App.navigate('interview')">
                  🎯 Interview Prep
                </button>
              </div>
              ${profile.name ? `
                <!-- XP Bar -->
                <div class="qc-xp-bar mt-4">
                  <div class="d-flex justify-content-between mb-1">
                    <span class="small text-muted">Level ${xp.level} — ${xp.title}</span>
                    <span class="small text-muted">${xp.xp} XP</span>
                  </div>
                  <div class="progress qc-xp-progress">
                    <div class="progress-bar qc-xp-fill" style="width:${xp.progress}%"></div>
                  </div>
                </div>` : ''}
            </div>
            <div class="col-lg-6 d-none d-lg-flex justify-content-center align-items-center">
              <div class="qc-hero__illustration">
                <div class="qc-float-card qc-float-card--1">☕ Java</div>
                <div class="qc-float-card qc-float-card--2">🗺️ Geography</div>
                <div class="qc-float-card qc-float-card--3">⚛️ React</div>
                <div class="qc-float-card qc-float-card--4">🧪 Science</div>
                <div class="qc-float-orb"></div>
                <div class="qc-hero__logo-wrap">
                  <span class="qc-hero__logo-icon">🧠</span>
                  <span class="qc-hero__logo-text">QuizCraft</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Stats -->
      <section class="py-5 bg-transparent">
        <div class="container">
          <div class="row g-4 text-center">
            ${_homeStatCard('22+', 'Topics Available', '📚')}
            ${_homeStatCard('3', 'Languages', '🌐')}
            ${_homeStatCard(stats.totalAttempts || '0', 'Quizzes Taken', '🎯')}
            ${_homeStatCard(certs.length || '0', 'Certificates Earned', '🏆')}
          </div>
        </div>
      </section>

      <!-- Daily Streak & Challenge -->
      <section class="py-3">
        <div class="container">
          <div class="row g-3">
            <div class="col-md-6">
              <div class="qc-card qc-card--streak">
                <div class="d-flex align-items-center gap-3 p-3">
                  <div style="font-size:2.5rem">🔥</div>
                  <div>
                    <div class="fw-bold text-light">Daily Streak</div>
                    <div class="text-warning fw-bold fs-4">${streak.count} day${streak.count !== 1 ? 's' : ''}</div>
                    <div class="text-muted small">Best: ${streak.longestStreak} days</div>
                  </div>
                  ${!Storage.DailyStreak.isTodayPlayed()
                    ? `<button class="btn btn-sm btn-warning ms-auto" onclick="App.navigate('topics')">Play Today!</button>`
                    : `<span class="badge bg-success ms-auto">Done today ✓</span>`}
                </div>
              </div>
            </div>
            <div class="col-md-6">
              <div class="qc-card">
                <div class="d-flex align-items-center gap-3 p-3">
                  <div style="font-size:2.5rem">⭐</div>
                  <div>
                    <div class="fw-bold text-light">XP Progress</div>
                    <div class="fw-bold fs-4" style="color:#6366f1">${xp.xp} XP</div>
                    <div class="text-muted small">${xp.progress}% to Level ${xp.level + 1}</div>
                  </div>
                  <button class="btn btn-sm btn-outline-primary ms-auto" onclick="App.navigate('achievements')">
                    Badges
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Features -->
      <section class="py-5">
        <div class="container">
          <h2 class="text-center text-light mb-2">Everything You Need</h2>
          <p class="text-center text-muted mb-5">One platform — all your quiz preparation needs</p>
          <div class="row g-4">
            ${_featureCard('🌐', '3 Languages', 'Quiz in English, Hindi, or Telugu. Switch anytime.')}
            ${_featureCard('🏆', 'Certificates', 'Earn Bronze, Silver & Gold certificates per topic.')}
            ${_featureCard('📊', 'Analytics', 'Track your performance with detailed charts.')}
            ${_featureCard('🎯', 'Interview Prep', 'Adaptive mixed-topic sessions with readiness score.')}
            ${_featureCard('🔖', 'Bookmarks', 'Save tricky questions for later review.')}
            ${_featureCard('📱', 'Works Offline', 'Install as an app — no internet needed.')}
          </div>
        </div>
      </section>

      <!-- PWA Install -->
      <div id="pwa-install-banner" class="qc-install-banner d-none">
        <span>📱 Install QuizCraft as an app for the best experience!</span>
        <button class="btn btn-sm btn-primary ms-3" id="pwa-install-btn">Install</button>
        <button class="btn btn-sm btn-link text-muted ms-1" id="pwa-dismiss-btn">✕</button>
      </div>`;

    // PWA banner
    if (_deferredPrompt && !Storage.InstallPrompt.isDismissed()) {
      document.getElementById('pwa-install-banner')?.classList.remove('d-none');
    }
    document.getElementById('pwa-install-btn')?.addEventListener('click', _triggerInstall);
    document.getElementById('pwa-dismiss-btn')?.addEventListener('click', () => {
      document.getElementById('pwa-install-banner')?.classList.add('d-none');
      Storage.InstallPrompt.dismiss();
    });
  }

  function _homeStatCard(value, label, icon) {
    return `
      <div class="col-6 col-md-3">
        <div class="qc-stat-card qc-stat-card--primary">
          <div class="fs-2 mb-1">${icon}</div>
          <div class="qc-stat-card__value">${value}</div>
          <div class="qc-stat-card__label">${label}</div>
        </div>
      </div>`;
  }

  function _featureCard(icon, title, desc) {
    return `
      <div class="col-md-4 col-sm-6">
        <div class="qc-card qc-card--feature h-100 p-4 text-center">
          <div class="fs-2 mb-2">${icon}</div>
          <h6 class="text-light mb-1">${title}</h6>
          <p class="text-muted small mb-0">${desc}</p>
        </div>
      </div>`;
  }

  // ─── TOPICS ────────────────────────────────────────────────────────────────
  function _renderTopics(main) {
    const lang       = Storage.Language.get();
    const categories = ['All Topics', ...QuizEngine.getCategories()];
    const topics     = QuizEngine.getTopics();
    const analytics  = Storage.Analytics.get();

    main.innerHTML = `
      <div class="container py-4">
        <!-- Header -->
        <div class="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-2">
          <div>
            <h4 class="text-light mb-1">Choose a Topic</h4>
            <p class="text-muted small mb-0">${topics.length} topics available</p>
          </div>
          <!-- Search -->
          <div class="qc-search-wrap">
            <input type="text" id="topic-search" class="form-control qc-search-input"
                   placeholder="${t('searchTopics')}" autocomplete="off">
            <span class="qc-search-icon">🔍</span>
          </div>
        </div>

        <!-- Category Filters -->
        <div class="qc-filter-tabs mb-4" id="category-tabs">
          ${categories.map((cat, i) => {
            const count = cat === 'All Topics' ? topics.length
              : topics.filter(t => t.category === cat).length;
            return `
              <button class="qc-filter-tab ${i === 0 ? 'qc-filter-tab--active' : ''}"
                      data-category="${cat === 'All Topics' ? '' : cat}">
                ${cat} <span class="badge bg-secondary ms-1">${count}</span>
              </button>`;
          }).join('')}
        </div>

        <!-- Difficulty & Sort Row -->
        <div class="d-flex gap-2 mb-4 flex-wrap">
          <select id="diff-filter" class="form-select form-select-sm w-auto bg-dark text-light border-secondary">
            <option value="">All Difficulties</option>
            <option value="Easy">Easy</option>
            <option value="Medium">Medium</option>
            <option value="Hard">Hard</option>
          </select>
          <select id="sort-filter" class="form-select form-select-sm w-auto bg-dark text-light border-secondary">
            <option value="default">Default Order</option>
            <option value="name">A–Z</option>
            <option value="popular">Most Attempted</option>
          </select>
          <span class="text-muted small align-self-center ms-auto" id="topic-count">${topics.length} topics</span>
        </div>

        <!-- Topic Grid -->
        <div class="row g-3" id="topic-grid">
          ${topics.map(topic => _topicCard(topic, analytics, lang)).join('')}
        </div>
      </div>`;

    _bindTopicFilters(topics, analytics, lang);
  }

  function _topicCard(topic, analytics, lang) {
    const stats      = analytics.topicStats?.[topic.name];
    const attempted  = stats?.attempts > 0;
    const avgScore   = stats?.avgScore || 0;
    const hasCert    = Storage.Certificates.get().some(c => c.topic === topic.name);
    const scoreColor = avgScore >= 80 ? '#22c55e' : avgScore >= 60 ? '#f59e0b' : '#ef4444';
    const diffColor  = { Easy: '#22c55e', Medium: '#f59e0b', Hard: '#ef4444' };

    return `
      <div class="col-xl-3 col-lg-4 col-md-6 topic-card-wrap"
           data-category="${topic.category}"
           data-difficulty="${topic.difficulty}"
           data-name="${topic.name.toLowerCase()}">
        <div class="qc-topic-card h-100" onclick="App._selectTopic('${topic.name}','${topic.category}','${topic.difficulty.toLowerCase()}')">
          ${hasCert ? '<div class="qc-topic-card__cert-badge">🏆</div>' : ''}

          <div class="qc-topic-card__icon">${topic.icon}</div>
          <div class="qc-topic-card__name">${topic.name}</div>
          <div class="qc-topic-card__category">${topic.category}</div>

          <div class="d-flex justify-content-between align-items-center mt-2 mb-2">
            <span class="badge" style="background:${diffColor[topic.difficulty]}22;color:${diffColor[topic.difficulty]}">
              ${topic.difficulty}
            </span>
            <span class="text-muted small">${topic.totalQuestions} Qs · ${topic.duration}${t('minutes')}</span>
          </div>

          ${attempted ? `
            <div class="mt-2">
              <div class="d-flex justify-content-between mb-1">
                <small class="text-muted">Best: ${stats.bestScore}%</small>
                <small style="color:${scoreColor}">${avgScore}% avg</small>
              </div>
              <div class="progress" style="height:4px">
                <div class="progress-bar" style="width:${avgScore}%;background:${scoreColor}"></div>
              </div>
            </div>` : '<div class="text-muted small mt-2">Not attempted yet</div>'}

          <button class="btn qc-btn-primary w-100 mt-3 btn-sm">
            ${t('startQuiz')} →
          </button>
        </div>
      </div>`;
  }

  function _bindTopicFilters(topics, analytics, lang) {
    const tabs      = document.getElementById('category-tabs');
    const searchEl  = document.getElementById('topic-search');
    const diffSel   = document.getElementById('diff-filter');
    const sortSel   = document.getElementById('sort-filter');
    const grid      = document.getElementById('topic-grid');
    const countEl   = document.getElementById('topic-count');

    function applyFilters() {
      const cat    = tabs?.querySelector('.qc-filter-tab--active')?.dataset.category || '';
      const search = searchEl?.value.toLowerCase() || '';
      const diff   = diffSel?.value || '';
      const sort   = sortSel?.value || 'default';

      let filtered = topics.filter(t =>
        (!cat    || t.category  === cat) &&
        (!search || t.name.toLowerCase().includes(search) || t.category.toLowerCase().includes(search)) &&
        (!diff   || t.difficulty === diff)
      );

      if (sort === 'name')    filtered.sort((a, b) => a.name.localeCompare(b.name));
      if (sort === 'popular') filtered.sort((a, b) => {
        const as = analytics.topicStats?.[a.name]?.attempts || 0;
        const bs = analytics.topicStats?.[b.name]?.attempts || 0;
        return bs - as;
      });

      grid.innerHTML = filtered.length
        ? filtered.map(topic => _topicCard(topic, analytics, lang)).join('')
        : `<div class="col-12 text-center py-5 text-muted">${t('noResults')}</div>`;

      if (countEl) countEl.textContent = `${filtered.length} topics`;
    }

    tabs?.addEventListener('click', e => {
      const btn = e.target.closest('.qc-filter-tab');
      if (!btn) return;
      tabs.querySelectorAll('.qc-filter-tab').forEach(b => b.classList.remove('qc-filter-tab--active'));
      btn.classList.add('qc-filter-tab--active');
      applyFilters();
    });

    searchEl?.addEventListener('input', applyFilters);
    diffSel?.addEventListener('change', applyFilters);
    sortSel?.addEventListener('change', applyFilters);
  }

  // Topic selection → difficulty modal → start quiz
  function _selectTopic(name, category, defaultDiff) {
    SoundManager.play('click');
    _pendingTopic = { name, category, difficulty: defaultDiff };

    if (!Storage.UserProfile.exists()) {
      navigate('profile-setup');
      return;
    }

    _showDifficultyModal(name, category);
  }

  function _showDifficultyModal(name, category) {
    const lang     = Storage.Language.get();
    const existing = document.getElementById('diffModal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id    = 'diffModal';
    modal.innerHTML = `
      <div class="modal fade" id="diffModalInner" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content qc-modal-content">
            <div class="modal-header border-0">
              <h5 class="modal-title text-light">
                ${_pendingTopic?.name || 'Quiz'} — ${t('selectDifficulty')}
              </h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <!-- Language Select -->
              <div class="mb-4">
                <label class="form-label text-muted small">${t('selectLanguage')}</label>
                <div class="d-flex gap-2">
                  ${[['en','🇬🇧 English'],['hi','🇮🇳 Hindi'],['te','🏳️ Telugu']].map(([code, label]) => `
                    <button class="btn qc-lang-btn flex-fill ${lang === code ? 'qc-lang-btn--active' : ''}"
                            data-lang="${code}">${label}</button>`).join('')}
                </div>
              </div>
              <!-- Difficulty -->
              <div class="mb-3">
                <label class="form-label text-muted small">${t('selectDifficulty')}</label>
                <div class="row g-2">
                  ${[
                    ['easy',   '😊', '2 pts / q', '30s / q',  '#22c55e'],
                    ['medium', '🤔', '3 pts / q', '45s / q',  '#f59e0b'],
                    ['hard',   '😤', '4 pts / q', '60s / q',  '#ef4444']
                  ].map(([diff, icon, pts, time, color]) => `
                    <div class="col-4">
                      <div class="qc-diff-card ${diff === (_pendingTopic?.difficulty || 'medium') ? 'qc-diff-card--active' : ''}"
                           data-diff="${diff}" style="--diff-color:${color}">
                        <div class="fs-3">${icon}</div>
                        <div class="fw-bold text-light">${t(diff)}</div>
                        <div class="text-muted small">${pts}</div>
                        <div class="text-muted small">${time}</div>
                      </div>
                    </div>`).join('')}
                </div>
              </div>
            </div>
            <div class="modal-footer border-0">
              <button class="btn qc-btn-primary w-100 py-2" id="start-quiz-confirm">
                🚀 ${t('startQuiz')}
              </button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(modal);

    const bsModal = new bootstrap.Modal(modal.querySelector('#diffModalInner'));
    bsModal.show();
    modal.querySelector('#diffModalInner').addEventListener('hidden.bs.modal', () => modal.remove());

    // Lang buttons
    modal.querySelectorAll('.qc-lang-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.qc-lang-btn').forEach(b => b.classList.remove('qc-lang-btn--active'));
        btn.classList.add('qc-lang-btn--active');
        Storage.Language.set(btn.dataset.lang);
      });
    });

    // Difficulty cards
    modal.querySelectorAll('.qc-diff-card').forEach(card => {
      card.addEventListener('click', () => {
        modal.querySelectorAll('.qc-diff-card').forEach(c => c.classList.remove('qc-diff-card--active'));
        card.classList.add('qc-diff-card--active');
        if (_pendingTopic) _pendingTopic.difficulty = card.dataset.diff;
      });
    });

    // Start
    modal.querySelector('#start-quiz-confirm').addEventListener('click', () => {
      bsModal.hide();
      setTimeout(() => navigate('quiz'), 300);
    });
  }

  // ─── PROFILE SETUP ─────────────────────────────────────────────────────────
  function _renderProfileSetup(main) {
    main.innerHTML = `
      <div class="container d-flex justify-content-center align-items-center" style="min-height:80vh">
        <div class="col-md-5 col-sm-8">
          <div class="qc-card p-4 text-center">
            <div style="font-size:3rem;margin-bottom:12px">🧠</div>
            <h4 class="text-light mb-1">Welcome to QuizCraft</h4>
            <p class="text-muted small mb-4">Tell us a bit about yourself to get started</p>

            <div class="mb-3 text-start">
              <label class="form-label text-muted small">${t('yourName')} *</label>
              <input type="text" id="profile-name" class="form-control qc-input"
                     placeholder="e.g. Abhishek" maxlength="50" autocomplete="name">
            </div>
            <div class="mb-4 text-start">
              <label class="form-label text-muted small">${t('yourEmail')}</label>
              <input type="email" id="profile-email" class="form-control qc-input"
                     placeholder="e.g. you@example.com" autocomplete="email">
            </div>

            <!-- Avatar picker -->
            <div class="mb-4">
              <label class="form-label text-muted small d-block mb-2">Pick an Avatar</label>
              <div class="d-flex gap-2 justify-content-center flex-wrap" id="avatar-grid">
                ${['🧠','👨‍💻','👩‍💻','🦊','🐉','🦅','🌟','⚡','🔥','🎯'].map((av, i) => `
                  <button class="qc-avatar-btn ${i === 0 ? 'qc-avatar-btn--active' : ''}"
                          data-avatar="${av}">${av}</button>`).join('')}
              </div>
            </div>

            <button class="btn qc-btn-primary w-100 py-2" id="save-profile-btn">
              Let's Go! 🚀
            </button>
          </div>
        </div>
      </div>`;

    // Avatar selection
    main.querySelectorAll('.qc-avatar-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        main.querySelectorAll('.qc-avatar-btn').forEach(b => b.classList.remove('qc-avatar-btn--active'));
        btn.classList.add('qc-avatar-btn--active');
      });
    });

    main.querySelector('#save-profile-btn').addEventListener('click', () => {
      const name   = main.querySelector('#profile-name').value.trim();
      const email  = main.querySelector('#profile-email').value.trim();
      const avatar = main.querySelector('.qc-avatar-btn--active')?.dataset.avatar || '🧠';

      if (!name) {
        main.querySelector('#profile-name').classList.add('is-invalid');
        return;
      }

      Storage.UserProfile.set({ name, email, avatar });
      showToast(`Welcome, ${name}! 🎉`);
      _renderNav(); // Refresh nav with avatar

      if (_pendingTopic) {
        navigate('topics');
        setTimeout(() => _selectTopic(_pendingTopic.name, _pendingTopic.category, _pendingTopic.difficulty), 400);
      } else {
        navigate('topics');
      }
    });
  }

  // ─── QUIZ ──────────────────────────────────────────────────────────────────
  function _renderQuiz(main) {
    if (!_pendingTopic) { navigate('topics'); return; }

    const { name: topic, category, difficulty } = _pendingTopic;
    const language = Storage.Language.get();

    // Clear any existing session
    QuizEngine.clearSession();

    let session;
    try {
      session = QuizEngine.startSession({
        topic, category, difficulty, language,
        mode: 'standard',
        onExpire: () => _handleQuizExpire(),
        onUpdate: (s) => _updateQuizUI(s)
      });
    } catch (err) {
      showToast('No questions found for this selection. Try a different language or difficulty.', 'warning');
      navigate('topics');
      return;
    }

    main.innerHTML = `
      <div class="container-fluid py-3">
        <div class="row g-3">
          <!-- Left: Question Panel -->
          <div class="col-lg-9">
            <!-- Quiz Header -->
            <div class="qc-quiz-header mb-3">
              <div class="d-flex align-items-center gap-2 flex-wrap">
                <span class="badge bg-primary">${topic}</span>
                <span class="badge" style="background:${difficulty === 'easy' ? '#22c55e22' : difficulty === 'hard' ? '#ef444422' : '#f59e0b22'};
                                           color:${difficulty === 'easy' ? '#22c55e' : difficulty === 'hard' ? '#ef4444' : '#f59e0b'}">
                  ${t(difficulty)}
                </span>
                <span class="text-muted small ms-auto" id="q-counter">Q 1 / ${session.totalQuestions}</span>
              </div>
              <!-- Progress bar -->
              <div class="progress mt-2 qc-quiz-progress">
                <div class="progress-bar qc-quiz-progress__bar" id="quiz-progress-bar"
                     style="width:${(1/session.totalQuestions)*100}%"></div>
              </div>
            </div>

            <!-- Question Card -->
            <div class="qc-card qc-question-card" id="question-card">
              <div class="qc-question-card__meta d-flex align-items-center gap-2 mb-3">
                <span class="qc-question-num" id="q-num">1</span>
                <span class="badge bg-secondary" id="q-type-badge">MCQ</span>
                <button class="btn btn-sm ms-auto qc-btn-bookmark" id="bookmark-btn" title="Bookmark">📄</button>
                <button class="btn btn-sm qc-btn-flag" id="review-btn" title="${t('markReview')}">🏳️</button>
              </div>

              <div class="qc-question-text" id="question-text"></div>

              <div class="qc-options mt-4" id="options-container"></div>

              <!-- Action row -->
              <div class="d-flex gap-2 mt-4 flex-wrap">
                <button class="btn btn-sm btn-outline-secondary" id="clear-btn">${t('clearAnswer')}</button>
                <button class="btn btn-sm btn-outline-warning" id="skip-btn">${t('skip')}</button>
                <button class="btn qc-btn-primary ms-auto" id="next-btn">${t('next')} →</button>
              </div>

              <!-- Live score indicator -->
              <div class="qc-live-score mt-3 text-end" id="live-score"></div>
            </div>

            <!-- Nav buttons -->
            <div class="d-flex justify-content-between mt-3">
              <button class="btn btn-outline-secondary" id="prev-btn">← ${t('prev')}</button>
              <button class="btn btn-danger" id="submit-btn">${t('submit')}</button>
            </div>
          </div>

          <!-- Right: Timer + Palette -->
          <div class="col-lg-3">
            <!-- Timer -->
            <div class="qc-card text-center mb-3">
              <div id="qc-timer" class="py-2"></div>
            </div>

            <!-- Summary -->
            <div class="qc-card mb-3">
              <div class="d-flex justify-content-around py-2 text-center" id="palette-summary"></div>
            </div>

            <!-- Palette -->
            <div class="qc-card">
              <div class="qc-card__header p-2">
                <small class="text-muted">Question Palette</small>
              </div>
              <div class="qc-palette p-2" id="question-palette"></div>
            </div>
          </div>
        </div>
      </div>`;

    // Render initial state
    _updateQuizUI(session);

    // Bind action buttons
    document.getElementById('next-btn')?.addEventListener('click', () => { QuizEngine.next(); SoundManager.play('click'); });
    document.getElementById('prev-btn')?.addEventListener('click', () => { QuizEngine.prev(); SoundManager.play('click'); });
    document.getElementById('skip-btn')?.addEventListener('click', () => QuizEngine.skipCurrent());
    document.getElementById('clear-btn')?.addEventListener('click', () => QuizEngine.clearCurrentAnswer());
    document.getElementById('submit-btn')?.addEventListener('click', _confirmSubmit);

    document.getElementById('review-btn')?.addEventListener('click', () => {
      const marked = QuizEngine.toggleMarkForReview();
      document.getElementById('review-btn').textContent = marked ? '🚩' : '🏳️';
    });

    document.getElementById('bookmark-btn')?.addEventListener('click', () => {
      const q = QuizEngine.getCurrentQuestion();
      if (q) Bookmarks.toggle(q, document.getElementById('bookmark-btn'));
    });
  }

  function _updateQuizUI(session) {
    if (!session) return;
    const q       = session.currentQuestion;
    const record  = session.currentAnswer;
    const summary = session.summary;

    if (!q) return;

    // Counter & progress
    const idx = session.currentIndex;
    const tot = session.totalQuestions;
    _setText('q-counter', `Q ${idx + 1} / ${tot}`);
    _setText('q-num',     `${idx + 1}`);
    const bar = document.getElementById('quiz-progress-bar');
    if (bar) bar.style.width = `${((idx + 1) / tot) * 100}%`;

    // Question text
    _setText('question-text', q.question);

    // Type badge
    const typeBadge = { single: 'MCQ', truefalse: 'T/F', multiple: 'Multi-Select' };
    _setText('q-type-badge', typeBadge[q.type] || 'MCQ');

    // Options
    const optContainer = document.getElementById('options-container');
    if (optContainer) {
      optContainer.innerHTML = q.options.map((opt, i) => {
        const isSelected = record.selected.includes(i);
        const label      = String.fromCharCode(65 + i);
        return `
          <div class="qc-option ${isSelected ? 'qc-option--selected' : ''}"
               data-index="${i}" onclick="App._selectOption(${i})">
            <span class="qc-option__label">${label}</span>
            <span class="qc-option__text">${opt}</span>
            ${q.type === 'multiple' && isSelected ? '<span class="qc-option__check">✓</span>' : ''}
          </div>`;
      }).join('');
    }

    // Mark-for-review button
    const reviewBtn = document.getElementById('review-btn');
    if (reviewBtn) reviewBtn.textContent = record.markedForReview ? '🚩' : '🏳️';

    // Bookmark button
    Bookmarks.syncButton(q.id, document.getElementById('bookmark-btn'));

    // Next → Submit on last question
    const nextBtn = document.getElementById('next-btn');
    if (nextBtn) {
      nextBtn.textContent = session.isLast ? t('submit') : `${t('next')} →`;
      if (session.isLast) {
        nextBtn.onclick = _confirmSubmit;
      } else {
        nextBtn.onclick = () => { QuizEngine.next(); SoundManager.play('click'); };
      }
    }

    // Prev disabled on first
    const prevBtn = document.getElementById('prev-btn');
    if (prevBtn) prevBtn.disabled = session.isFirst;

    // Palette
    _renderPalette(session.palette, session.summary);

    // Live score
    const ls  = session.liveScore;
    const lsEl = document.getElementById('live-score');
    if (lsEl) {
      lsEl.innerHTML = `<small class="text-muted">Live: <span class="text-success">+${ls.correct * 3}</span>`;
    }
  }

  function _renderPalette(palette, summary) {
    const container = document.getElementById('question-palette');
    if (!container) return;
    container.innerHTML = palette.map(p => `
      <button class="qc-palette-btn qc-palette-btn--${p.status} ${p.isCurrent ? 'qc-palette-btn--current' : ''}"
              onclick="QuizEngine.goTo(${p.index})" title="Q${p.index + 1}: ${p.status}">
        ${p.index + 1}
      </button>`).join('');

    const sumEl = document.getElementById('palette-summary');
    if (sumEl) {
      sumEl.innerHTML = `
        <div><div class="qc-palette-dot qc-palette-dot--answered"></div><small class="text-muted">${summary.answered}</small></div>
        <div><div class="qc-palette-dot qc-palette-dot--unanswered"></div><small class="text-muted">${summary.unanswered}</small></div>
        <div><div class="qc-palette-dot qc-palette-dot--skipped"></div><small class="text-muted">${summary.skipped}</small></div>
        <div><div class="qc-palette-dot qc-palette-dot--review"></div><small class="text-muted">${summary.markedReview}</small></div>`;
    }
  }

  function _selectOption(index) {
    QuizEngine.selectOption(index);
    SoundManager.play('click');
  }

  function _confirmSubmit() {
    const summary = QuizEngine.getPaletteSummary();
    const unanswered = summary.unanswered;
    if (unanswered > 0) {
      if (!confirm(`You have ${unanswered} unanswered question${unanswered > 1 ? 's' : ''}. Submit anyway?`)) return;
    }
    _finishQuiz();
  }

  function _handleQuizExpire() {
    showToast('⏰ Time is up! Submitting your quiz...', 'warning');
    setTimeout(_finishQuiz, 1000);
  }

  function _finishQuiz() {
    const result = QuizEngine.submitSession();
    if (!result) return;
    _lastResult = result;

    // Award certificates
    const awards = CertificateManager.processCertificates(result);

    // Show achievement toasts
    if (result.xpResult?.levelUp) {
      setTimeout(() => showToast(`🎉 ${t('levelUp')} You're now Level ${result.xpResult.newLevel}!`, 'success'), 800);
      SoundManager.play('unlock');
    }
    if (awards.l1) setTimeout(() => showToast(`🏆 Certificate earned: ${awards.l1.topic}!`, 'success'), 1200);
    if (awards.l2) setTimeout(() => showToast(`🎓 Category Certificate: ${awards.l2.category}!`, 'success'), 1800);
    if (awards.l3) setTimeout(() => showToast(`👑 GRAND MASTER achieved!`, 'success'), 2400);

    navigate('results');
  }

  // ─── RESULTS ───────────────────────────────────────────────────────────────
  function _renderResults(main) {
    const result = _lastResult || QuizEngine.getResult();
    if (!result) { navigate('home'); return; }

    const perfColor = result.percentage >= 80 ? '#22c55e'
                    : result.percentage >= 60 ? '#f59e0b' : '#ef4444';
    const grade     = result.grade;
    const profile   = Storage.UserProfile.get();

    main.innerHTML = `
      <div class="container py-4">
        <div class="row justify-content-center">
          <div class="col-lg-8">

            <!-- Score Hero Card -->
            <div class="qc-card text-center p-4 mb-4" style="border-color:${perfColor}44">
              <div style="font-size:3rem;margin-bottom:8px">
                ${result.percentage === 100 ? '🏆' : result.percentage >= 80 ? '🌟' : result.percentage >= 60 ? '👍' : '💪'}
              </div>
              <h4 class="text-light mb-1">
                ${result.percentage >= 80 ? t('congratulations') : result.percentage >= 60 ? 'Good Job!' : 'Keep Practicing!'}
              </h4>
              <p class="text-muted small">${result.topic} · ${t(result.difficulty)} · ${result.language.toUpperCase()}</p>

              <!-- Big score ring -->
              <div class="qc-score-ring mx-auto my-3" style="
                width:130px;height:130px;border-radius:50%;
                background:conic-gradient(${perfColor} 0deg, ${perfColor} ${result.percentage * 3.6}deg, rgba(255,255,255,0.08) ${result.percentage * 3.6}deg);
                display:flex;align-items:center;justify-content:center;">
                <div style="width:100px;height:100px;border-radius:50%;background:#0f0f1a;display:flex;flex-direction:column;align-items:center;justify-content:center;">
                  <span style="font-size:1.8rem;font-weight:700;color:${perfColor}">${result.percentage}%</span>
                  <span style="font-size:0.65rem;color:#94a3b8;letter-spacing:1px">SCORE</span>
                </div>
              </div>

              ${grade !== 'None' ? `
                <div class="badge fs-6 px-3 py-2 mb-2"
                     style="background:${CertificateManager.GRADES[grade]?.color}22;
                            color:${CertificateManager.GRADES[grade]?.color}">
                  ${CertificateManager.GRADES[grade]?.badge} ${grade} Certificate Earned!
                </div>` : ''}
            </div>

            <!-- Stats Grid -->
            <div class="row g-3 mb-4">
              ${_resultStat(result.correct,        t('correct'),   '#22c55e')}
              ${_resultStat(result.wrong,          t('wrong'),     '#ef4444')}
              ${_resultStat(result.skipped,        t('skipped'),   '#f59e0b')}
              ${_resultStat(result.accuracy + '%', t('accuracy'),  '#6366f1')}
              ${_resultStat(result.score + ' pts', t('score'),     '#06b6d4')}
              ${_resultStat(_fmtTime(result.timeTaken), t('timeTaken'), '#a855f7')}
            </div>

            <!-- XP Earned -->
            <div class="qc-card mb-4 p-3 d-flex align-items-center gap-3">
              <span style="font-size:2rem">⭐</span>
              <div>
                <div class="text-light fw-semibold">+${result.xpEarned} XP Earned</div>
                <div class="text-muted small">
                  ${result.xpResult?.levelUp
                    ? `🎉 Level Up! Now Level ${result.xpResult.newLevel}`
                    : `Level ${Storage.XP.getLevel()} · ${Storage.XP.getProgressToNext().progress}% to next`}
                </div>
              </div>
              ${result.streak ? `
                <div class="ms-auto text-center">
                  <div class="fw-bold" style="color:#f59e0b">🔥 ${result.streak.count}</div>
                  <div class="text-muted small">day streak</div>
                </div>` : ''}
            </div>

            <!-- Mini Leaderboard -->
            <div class="qc-card mb-4">
              <div class="qc-card__header">
                <span class="qc-card__icon">🏆</span>
                <h6 class="qc-card__title">Leaderboard – ${result.topic}</h6>
              </div>
              <div id="mini-lb"></div>
            </div>

            <!-- Action Buttons -->
            <div class="d-flex gap-2 flex-wrap justify-content-center mb-4">
              <button class="btn qc-btn-primary" onclick="App.navigate('review')">📋 ${t('viewReview')}</button>
              <button class="btn btn-outline-secondary" onclick="App._selectTopic('${result.topic}','${result.category}','${result.difficulty}')">🔄 ${t('tryAgain')}</button>
              ${result.certificate ? `<button class="btn btn-outline-warning" onclick="CertificateManager.previewCertificate('${result.certificate.id}')">🏆 View Certificate</button>` : ''}
              <button class="btn btn-outline-secondary" onclick="App.navigate('topics')">📚 More Topics</button>
            </div>

          </div>
        </div>
      </div>

      <!-- Certificate Preview Modal -->
      <div class="modal fade" id="certModal" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-centered">
          <div class="modal-content qc-modal-content">
            <div class="modal-header border-0">
              <h5 class="modal-title text-light">🏆 Certificate</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body" id="certModalBody"></div>
            <div class="modal-footer border-0">
              <button class="btn btn-primary" id="certDownloadBtn">⬇ Download PDF</button>
              <button class="btn btn-outline-secondary" id="certShareBtn">📤 Share</button>
            </div>
          </div>
        </div>
      </div>`;

    // Render mini leaderboard
    Leaderboard.renderMini('mini-lb', result.topic, profile.name);

    // Play sound
    SoundManager.play(result.percentage >= 60 ? 'correct' : 'wrong');
  }

  function _resultStat(value, label, color) {
    return `
      <div class="col-4 col-md-2">
        <div class="text-center qc-card p-2">
          <div class="fw-bold" style="color:${color};font-size:1.1rem">${value}</div>
          <div class="text-muted" style="font-size:0.7rem">${label}</div>
        </div>
      </div>`;
  }

  // ─── REVIEW ────────────────────────────────────────────────────────────────
  function _renderReview(main) {
    const reviewData = QuizEngine.getReviewData();
    if (!reviewData) { navigate('results'); return; }

    main.innerHTML = `
      <div class="container py-4">
        <div class="d-flex align-items-center justify-content-between mb-4">
          <h5 class="text-light mb-0">📋 Question Review</h5>
          <button class="btn btn-sm btn-outline-secondary" onclick="App.navigate('results')">← Back to Results</button>
        </div>
        <div id="review-list"></div>
      </div>`;

    const list = document.getElementById('review-list');
    list.innerHTML = reviewData.map((item, i) => {
      const isCorrect = item.isCorrect;
      const isSkipped = item.isSkipped;
      const borderColor = isSkipped ? '#f59e0b' : isCorrect ? '#22c55e' : '#ef4444';
      const statusIcon  = isSkipped ? '⏭️ Skipped' : isCorrect ? '✅ Correct' : '❌ Incorrect';

      return `
        <div class="qc-card mb-3" style="border-left:4px solid ${borderColor}">
          <div class="p-3">
            <div class="d-flex align-items-center gap-2 mb-2">
              <span class="qc-question-num">${i + 1}</span>
              <span class="badge" style="background:${borderColor}22;color:${borderColor}">${statusIcon}</span>
              <span class="text-muted small ms-auto">${_fmtTime(item.timeTaken)}</span>
            </div>

            <p class="text-light mb-3">${item.question}</p>

            <div class="d-flex flex-column gap-1 mb-3">
              ${item.options.map((opt, oi) => {
                const isUserPick    = item.userAnswer.includes(oi);
                const isCorrectOpt  = item.correctAnswer.includes(oi);
                let   bg = 'rgba(255,255,255,0.04)';
                let   color = '#94a3b8';
                let   icon = '';
                if (isCorrectOpt) { bg = 'rgba(34,197,94,0.12)'; color = '#22c55e'; icon = ' ✓'; }
                if (isUserPick && !isCorrectOpt) { bg = 'rgba(239,68,68,0.12)'; color = '#ef4444'; icon = ' ✗'; }
                return `
                  <div class="d-flex align-items-center gap-2 rounded p-2" style="background:${bg}">
                    <span class="qc-option__label" style="background:${bg};border-color:${color};color:${color}">
                      ${String.fromCharCode(65 + oi)}
                    </span>
                    <span style="color:${color}">${opt}${icon}</span>
                  </div>`;
              }).join('')}
            </div>

            <div class="qc-explanation">
              💡 ${item.explanation || 'No explanation available.'}
            </div>
          </div>
        </div>`;
    }).join('');
  }

  // ─── LEADERBOARD ───────────────────────────────────────────────────────────
  function _renderLeaderboard(main) {
    main.innerHTML = `<div class="container py-4"><div id="lb-container"></div></div>`;
    Leaderboard.render('lb-container');
  }

  // ─── ANALYTICS ─────────────────────────────────────────────────────────────
  function _renderAnalytics(main) {
    main.innerHTML = `<div class="container py-4"><div id="analytics-container"></div></div>`;
    Analytics.renderDashboard('analytics-container');
  }

  // ─── CERTIFICATES ──────────────────────────────────────────────────────────
  function _renderCertificates(main) {
    main.innerHTML = `
      <div class="container py-4">
        <h5 class="text-light mb-4">🏆 My Certificates</h5>
        <div id="cert-gallery"></div>
      </div>
      <div class="modal fade" id="certModal" tabindex="-1">
        <div class="modal-dialog modal-lg modal-dialog-centered">
          <div class="modal-content qc-modal-content">
            <div class="modal-header border-0">
              <h5 class="modal-title text-light">🏆 Certificate</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body" id="certModalBody"></div>
            <div class="modal-footer border-0">
              <button class="btn btn-primary" id="certDownloadBtn">⬇ Download PDF</button>
              <button class="btn btn-outline-secondary" id="certShareBtn">📤 Share</button>
            </div>
          </div>
        </div>
      </div>`;
    CertificateManager.renderCertificateGallery('cert-gallery');
  }

  // ─── BOOKMARKS ─────────────────────────────────────────────────────────────
  function _renderBookmarks(main) {
    main.innerHTML = `<div class="container py-4"><div id="bm-container"></div></div>`;
    Bookmarks.renderPage('bm-container');
  }

  // ─── INTERVIEW MODE ────────────────────────────────────────────────────────
  function _renderInterview(main) {
    main.innerHTML = `<div class="container py-4"><div id="interview-container"></div></div>`;
    InterviewMode.renderLanding('interview-container');
  }

  function _renderInterviewQuiz(main) {
    const language = Storage.Language.get();
    _pendingTopic  = { name: 'Interview Mode', category: 'Mixed', difficulty: 'medium' };
    QuizEngine.clearSession();

    let session;
    try {
      session = QuizEngine.startSession({
        topic: 'Interview Mode', category: 'Mixed', difficulty: 'medium',
        language, mode: 'interview',
        onExpire: () => _handleQuizExpire(),
        onUpdate: (s) => _updateQuizUI(s)
      });
    } catch (err) {
      showToast('Could not start interview session.', 'warning');
      navigate('interview');
      return;
    }

    // Reuse quiz renderer (same UI)
    _pendingTopic = { name: 'Interview Mode', category: 'Mixed', difficulty: 'medium' };
    _renderQuiz(main);
  }

  // ─── ACHIEVEMENTS ──────────────────────────────────────────────────────────
  function _renderAchievements(main) {
    const all    = Storage.Achievements.getAll();
    const xp     = Storage.XP.getProgressToNext();
    const earned = all.filter(a => a.earned);

    main.innerHTML = `
      <div class="container py-4">
        <div class="d-flex align-items-center justify-content-between mb-4">
          <h5 class="text-light mb-0">🏅 Achievements & Badges</h5>
          <span class="badge bg-primary">${earned.length}/${all.length} earned</span>
        </div>

        <!-- XP + Level -->
        <div class="qc-card p-4 mb-4">
          <div class="d-flex align-items-center gap-4 flex-wrap">
            <div class="qc-level-badge">
              <span style="font-size:2rem">⭐</span>
              <div>
                <div class="fw-bold text-light">Level ${xp.level}</div>
                <div class="text-muted small">${xp.title}</div>
              </div>
            </div>
            <div class="flex-grow-1">
              <div class="d-flex justify-content-between mb-1">
                <small class="text-muted">${xp.xp} XP</small>
                <small class="text-muted">${xp.next} XP for Level ${xp.level + 1}</small>
              </div>
              <div class="progress qc-xp-progress">
                <div class="progress-bar qc-xp-fill" style="width:${xp.progress}%"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- Badge Grid -->
        <div class="row g-3">
          ${all.map(badge => `
            <div class="col-6 col-md-4 col-lg-3">
              <div class="qc-badge-card ${badge.earned ? 'qc-badge-card--earned' : 'qc-badge-card--locked'}">
                <div class="qc-badge-card__icon">${badge.earned ? badge.icon : '🔒'}</div>
                <div class="qc-badge-card__label">${badge.label}</div>
                <div class="qc-badge-card__desc">${badge.desc}</div>
                <div class="qc-badge-card__xp">+${badge.xp} XP</div>
                ${badge.earned && badge.unlockedAt
                  ? `<div class="text-muted small mt-1">${_fmtDate(badge.unlockedAt)}</div>` : ''}
              </div>
            </div>`).join('')}
        </div>
      </div>`;
  }

  // ─── SETTINGS ──────────────────────────────────────────────────────────────
  function _renderSettings(main) {
    const profile  = Storage.UserProfile.get();
    const theme    = Storage.Theme.get();
    const lang     = Storage.Language.get();
    const muted    = Storage.Sound.isMuted();
    const usage    = Storage.getUsage();

    main.innerHTML = `
      <div class="container py-4">
        <div class="row justify-content-center">
          <div class="col-lg-6">
            <h5 class="text-light mb-4">⚙️ ${t('settings')}</h5>

            <!-- Profile -->
            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">👤</span><h6 class="qc-card__title">Profile</h6></div>
              <div class="p-3">
                <div class="mb-3">
                  <label class="form-label text-muted small">Name</label>
                  <input type="text" id="s-name" class="form-control qc-input" value="${profile.name || ''}">
                </div>
                <div class="mb-3">
                  <label class="form-label text-muted small">Email</label>
                  <input type="email" id="s-email" class="form-control qc-input" value="${profile.email || ''}">
                </div>
                <button class="btn btn-sm qc-btn-primary" id="s-save-profile">Save</button>
              </div>
            </div>

            <!-- Appearance -->
            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">🎨</span><h6 class="qc-card__title">Appearance</h6></div>
              <div class="p-3">
                <div class="d-flex justify-content-between align-items-center mb-3">
                  <span class="text-light">${t('darkMode')}</span>
                  <div class="form-check form-switch mb-0">
                    <input class="form-check-input" type="checkbox" id="theme-toggle" ${theme === 'dark' ? 'checked' : ''}>
                  </div>
                </div>
                <div class="d-flex justify-content-between align-items-center">
                  <span class="text-light">${t('sound')}</span>
                  <div class="form-check form-switch mb-0">
                    <input class="form-check-input" type="checkbox" id="sound-toggle" ${!muted ? 'checked' : ''}>
                  </div>
                </div>
              </div>
            </div>

            <!-- Language -->
            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">🌐</span><h6 class="qc-card__title">${t('language')}</h6></div>
              <div class="p-3 d-flex gap-2">
                ${[['en','🇬🇧 English'],['hi','🇮🇳 Hindi'],['te','🏳️ Telugu']].map(([code, label]) => `
                  <button class="btn flex-fill qc-lang-btn ${lang === code ? 'qc-lang-btn--active' : ''}"
                          data-lang="${code}" id="lang-${code}">${label}</button>`).join('')}
              </div>
            </div>

            <!-- Data -->
            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">💾</span><h6 class="qc-card__title">Data</h6></div>
              <div class="p-3">
                <p class="text-muted small mb-3">Storage used: ${usage.usedKB} KB (${usage.keys} keys)</p>
                <div class="d-flex gap-2 flex-wrap">
                  <button class="btn btn-sm btn-outline-info" id="s-export">📤 Export Data</button>
                  <button class="btn btn-sm btn-outline-danger" id="s-clear">🗑️ Clear All Data</button>
                </div>
              </div>
            </div>

            <!-- PWA -->
            ${_deferredPrompt ? `
              <div class="qc-card mb-3">
                <div class="p-3 d-flex align-items-center gap-3">
                  <span style="font-size:2rem">📱</span>
                  <div class="flex-grow-1">
                    <div class="text-light fw-semibold">Install App</div>
                    <div class="text-muted small">Use QuizCraft offline</div>
                  </div>
                  <button class="btn btn-sm qc-btn-primary" id="s-install">Install</button>
                </div>
              </div>` : ''}
          </div>
        </div>
      </div>`;

    // Bind settings events
    document.getElementById('s-save-profile')?.addEventListener('click', () => {
      const name  = document.getElementById('s-name').value.trim();
      const email = document.getElementById('s-email').value.trim();
      if (!name) return;
      Storage.UserProfile.set({ name, email });
      showToast('Profile saved!');
      _renderNav();
    });

    document.getElementById('theme-toggle')?.addEventListener('change', e => {
      const next = e.target.checked ? 'dark' : 'light';
      Storage.Theme.set(next);
      _applyTheme(next);
    });

    document.getElementById('sound-toggle')?.addEventListener('change', e => {
      Storage.Sound.setMute(!e.target.checked);
      if (!Storage.Sound.isMuted()) SoundManager.play('click');
    });

    document.querySelectorAll('.qc-lang-btn[data-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.qc-lang-btn[data-lang]').forEach(b => b.classList.remove('qc-lang-btn--active'));
        btn.classList.add('qc-lang-btn--active');
        Storage.Language.set(btn.dataset.lang);
        _applyLanguage(btn.dataset.lang);
        showToast('Language updated!');
      });
    });

    document.getElementById('s-export')?.addEventListener('click', () => {
      const data = Storage.exportAll();
      const blob = new Blob([data], { type: 'application/json' });
      const url  = URL.createObjectURL(blob);
      const a    = Object.assign(document.createElement('a'), { href: url, download: 'quizcraft-backup.json' });
      a.click();
      URL.revokeObjectURL(url);
    });

    document.getElementById('s-clear')?.addEventListener('click', () => {
      if (confirm('This will delete ALL your progress, scores, and certificates. Are you sure?')) {
        Storage.clearAll();
        showToast('All data cleared.', 'warning');
        setTimeout(() => navigate('home'), 500);
      }
    });

    document.getElementById('s-install')?.addEventListener('click', _triggerInstall);
  }

  // ─── Nav ───────────────────────────────────────────────────────────────────
  function _renderNav() {
    const nav = document.getElementById('main-nav');
    if (!nav) return;

    const profile  = Storage.UserProfile.get();
    const bmCount  = Storage.Bookmarks.get().length;
    const xp       = Storage.XP.getProgressToNext();

    nav.innerHTML = `
      <nav class="navbar navbar-expand-lg qc-navbar">
        <div class="container-fluid">
          <!-- Brand -->
          <a class="navbar-brand qc-navbar__brand" href="#home">
            <span class="qc-navbar__logo">🧠</span>
            <span class="qc-navbar__name">QuizCraft</span>
          </a>

          <!-- Mobile toggle -->
          <button class="navbar-toggler border-0" type="button" data-bs-toggle="collapse" data-bs-target="#navCollapse">
            <span class="navbar-toggler-icon"></span>
          </button>

          <div class="collapse navbar-collapse" id="navCollapse">
            <ul class="navbar-nav me-auto gap-1">
              ${_navLink('home',         '🏠',  t('home'))}
              ${_navLink('topics',       '📚',  t('topics'))}
              ${_navLink('leaderboard',  '🏆',  t('leaderboard'))}
              ${_navLink('analytics',    '📊',  t('analytics'))}
              ${_navLink('certificates', '🎓',  t('certificates'))}
              ${_navLink('interview',    '🎯',  t('interview'))}
              ${_navLink('bookmarks',    '🔖',  t('bookmarks'), bmCount)}
              ${_navLink('achievements', '🏅',  'Badges')}
            </ul>

            <div class="d-flex align-items-center gap-2 ms-auto">
              <!-- Theme toggle -->
              <button class="btn btn-sm qc-icon-btn" data-action="toggle-theme" title="Toggle theme">
                ${Storage.Theme.isDark() ? '☀️' : '🌙'}
              </button>

              <!-- Sound toggle -->
              <button class="btn btn-sm qc-icon-btn" data-action="toggle-sound" title="Toggle sound">
                ${Storage.Sound.isMuted() ? '🔇' : '🔊'}
              </button>

              <!-- Language selector -->
              <select class="form-select form-select-sm qc-lang-select" data-action="change-lang" id="nav-lang-sel">
                <option value="en" ${Storage.Language.get() === 'en' ? 'selected' : ''}>🇬🇧</option>
                <option value="hi" ${Storage.Language.get() === 'hi' ? 'selected' : ''}>🇮🇳</option>
                <option value="te" ${Storage.Language.get() === 'te' ? 'selected' : ''}>🏳️</option>
              </select>

              <!-- Profile avatar -->
              <button class="btn p-0 qc-nav-avatar" data-action="go-settings" title="${profile.name || 'Settings'}">
                ${profile.avatar || '🧠'}
                <span class="qc-nav-level">L${xp.level}</span>
              </button>
            </div>
          </div>
        </div>
      </nav>`;

    // Nav bindings handled by global delegation in _handleGlobalClick
  }

  function _navLink(route, icon, label, badge = 0) {
    return `
      <li class="nav-item">
        <a class="nav-link qc-nav-link" href="#${route}" data-route="${route}">
          ${icon} ${label}
          ${badge > 0 ? `<span class="badge bg-primary ms-1">${badge}</span>` : ''}
        </a>
      </li>`;
  }

  function _updateNavActive(route) {
    document.querySelectorAll('.qc-nav-link').forEach(el => {
      el.classList.toggle('qc-nav-link--active', el.dataset.route === route);
    });
  }

  // ─── Global Events ─────────────────────────────────────────────────────────
  function _handleGlobalClick(e) {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (!action) return;

    switch (action) {
      case 'toggle-theme': {
        const next = Storage.Theme.toggle();
        _applyTheme(next);
        _renderNav();
        break;
      }
      case 'toggle-sound': {
        Storage.Sound.toggle();
        if (!Storage.Sound.isMuted()) SoundManager.play('click');
        _renderNav();
        break;
      }
      case 'go-settings': {
        navigate('settings');
        break;
      }
    }
  }

  // Language select change (needs separate listener since it's a <select>)
  function _bindNavLangSelect() {
    document.addEventListener('change', e => {
      if (e.target.dataset.action === 'change-lang') {
        Storage.Language.set(e.target.value);
        _applyLanguage(e.target.value);
        _renderPage(_currentRoute);
      }
    });
  }

  function _handleKeydown(e) {
    if (_currentRoute !== 'quiz') return;
    const key = e.key;
    if (key === 'ArrowRight' || key === 'Enter') QuizEngine.next();
    if (key === 'ArrowLeft')                     QuizEngine.prev();
    if (key >= '1' && key <= '4') {
      QuizEngine.selectOption(parseInt(key) - 1);
    }
  }

  // ─── Theme & Language ──────────────────────────────────────────────────────
  function _applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.classList.toggle('light', theme !== 'dark');
    Storage.Theme.set(theme);
  }

  function _applyLanguage(lang) {
    document.documentElement.setAttribute('lang', lang);
    Storage.Language.set(lang);
  }

  // ─── PWA ───────────────────────────────────────────────────────────────────
  function _registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/service-worker.js')
        .then(reg => {
          console.log('[SW] Registered:', reg.scope);
          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            newWorker?.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                showToast('Update available! Refresh to get the latest version.', 'info');
              }
            });
          });
        })
        .catch(err => console.warn('[SW] Registration failed:', err));
    }
  }

  function _showInstallButton() {
    if (!Storage.InstallPrompt.isDismissed()) {
      const banner = document.getElementById('pwa-install-banner');
      if (banner) banner.classList.remove('d-none');
    }
  }

  async function _triggerInstall() {
    if (!_deferredPrompt) return;
    _deferredPrompt.prompt();
    const { outcome } = await _deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      showToast('QuizCraft installed! 🎉');
      _deferredPrompt = null;
    }
  }

  // ─── Toast ─────────────────────────────────────────────────────────────────
  function showToast(msg, type = 'success') {
    const colors = {
      success: { bg: '#1e1b4b', border: '#6366f1', icon: '✅' },
      warning: { bg: '#1c1400', border: '#f59e0b', icon: '⚠️' },
      info:    { bg: '#0a1628', border: '#06b6d4', icon: 'ℹ️' },
      danger:  { bg: '#1c0a0a', border: '#ef4444', icon: '❌' }
    };
    const cfg = colors[type] || colors.success;

    const toast = document.createElement('div');
    toast.className = 'qc-toast';
    toast.style.cssText = `
      position:fixed;bottom:24px;right:24px;z-index:9999;
      background:${cfg.bg};border:1px solid ${cfg.border};
      color:#f1f5f9;padding:12px 18px;border-radius:10px;
      font-size:14px;max-width:320px;display:flex;align-items:center;gap-8px;
      box-shadow:0 8px 32px rgba(0,0,0,0.4);
      animation:qc-toast-in 0.3s ease;
      gap:8px;
    `;
    toast.innerHTML = `${cfg.icon} ${msg}`;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.animation = 'qc-toast-out 0.3s ease forwards';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }

  // ─── Daily Streak Check ────────────────────────────────────────────────────
  function _checkDailyStreak() {
    const streak = Storage.DailyStreak.get();
    if (streak.count > 0 && !Storage.DailyStreak.isTodayPlayed()) {
      setTimeout(() => showToast(`🔥 Your ${streak.count}-day streak is at risk! Play today to keep it.`, 'warning'), 2000);
    }
  }

  // ─── Misc Helpers ─────────────────────────────────────────────────────────
  function _setText(id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  }

  function _fmtTime(seconds) {
    if (!seconds) return '—';
    const m = Math.floor(seconds / 60);
    const s = Math.round(seconds % 60);
    return `${m}m ${s}s`;
  }

  function _fmtDate(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function _getGreeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }

  function _showFatalError(msg) {
    document.body.innerHTML = `
      <div class="d-flex align-items-center justify-content-center min-vh-100 text-center p-4">
        <div>
          <div style="font-size:3rem">⚠️</div>
          <h4 class="text-danger mt-3">${msg}</h4>
          <button class="btn btn-primary mt-3" onclick="location.reload()">Reload</button>
        </div>
      </div>`;
  }

  // ─── Public API ────────────────────────────────────────────────────────────
  return { init, navigate, showToast, t, _selectTopic, _selectOption };

})();

// Set window.App AFTER the IIFE so ALL functions are included
window.App = App;

// ─── Boot ─────────────────────────────────────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => App.init());
