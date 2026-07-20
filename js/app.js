/**
 * QuizCraft - app.js  (Fixed v2)
 * ─────────────────────────────────────────────────────────────────────────────
 * SPA router + master orchestrator.
 * Fixes applied:
 *   1. Float animation jitter removed
 *   2. Start Quiz button works via event delegation (no inline onclick)
 *   3. Theme/Sound toggle uses data-action delegation (survives re-render)
 *   4. Navbar uses navbar-expand-xl + icon-only on medium screens
 */

'use strict';

// ─── Sound Manager ────────────────────────────────────────────────────────────
const SoundManager = (() => {
  let ctx = null;
  function _getCtx() {
    if (!ctx && window.AudioContext) {
      try { ctx = new AudioContext(); } catch(e) {}
    }
    return ctx;
  }
  const SOUNDS = {
    correct: { freq: 523.25, dur: 0.15, type: 'sine',    gain: 0.3  },
    wrong:   { freq: 220,    dur: 0.25, type: 'sawtooth', gain: 0.2  },
    warning: { freq: 440,    dur: 0.4,  type: 'sine',    gain: 0.25 },
    end:     { freq: 349.23, dur: 0.6,  type: 'sine',    gain: 0.35 },
    click:   { freq: 880,    dur: 0.05, type: 'sine',    gain: 0.15 },
    unlock:  { freq: 659.25, dur: 0.3,  type: 'sine',    gain: 0.3  }
  };
  function play(type) {
    if (Storage.Sound.isMuted()) return;
    const c = _getCtx(); if (!c) return;
    try {
      const cfg = SOUNDS[type]; if (!cfg) return;
      const osc = c.createOscillator(), gain = c.createGain();
      osc.connect(gain); gain.connect(c.destination);
      osc.type = cfg.type;
      osc.frequency.setValueAtTime(cfg.freq, c.currentTime);
      gain.gain.setValueAtTime(cfg.gain, c.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, c.currentTime + cfg.dur);
      osc.start(c.currentTime); osc.stop(c.currentTime + cfg.dur);
      if (type === 'correct' || type === 'unlock') {
        const o2 = c.createOscillator(), g2 = c.createGain();
        o2.connect(g2); g2.connect(c.destination);
        o2.type = 'sine';
        o2.frequency.setValueAtTime(cfg.freq * 1.25, c.currentTime);
        g2.gain.setValueAtTime(cfg.gain * 0.6, c.currentTime);
        g2.gain.exponentialRampToValueAtTime(0.001, c.currentTime + cfg.dur);
        o2.start(c.currentTime); o2.stop(c.currentTime + cfg.dur);
      }
    } catch(e) {}
  }
  function resume() { _getCtx()?.state === 'suspended' && _getCtx().resume(); }
  return { play, resume };
})();
window.SoundManager = SoundManager;

// ─── App ──────────────────────────────────────────────────────────────────────
const App = (() => {

  let _currentRoute  = 'home';
  let _routeParams   = {};
  let _pendingTopic  = null;
  let _lastResult    = null;
  let _deferredPrompt = null;

  // ─── i18n ──────────────────────────────────────────────────────────────────
  const I18N = {
    en: {
      startQuiz:'Start Quiz',next:'Next',prev:'Previous',skip:'Skip',
      markReview:'Mark for Review',clearAnswer:'Clear',submit:'Submit Quiz',
      timeLeft:'Time Left',correct:'Correct',wrong:'Wrong',skipped:'Skipped',
      score:'Score',percentage:'Percentage',accuracy:'Accuracy',
      timeTaken:'Time Taken',viewReview:'View Review',playAgain:'Play Again',
      home:'Home',topics:'Topics',leaderboard:'Leaderboard',
      analytics:'Analytics',certificates:'Certificates',
      bookmarks:'Bookmarks',interview:'Interview Prep',settings:'Settings',
      easy:'Easy',medium:'Medium',hard:'Hard',
      selectDifficulty:'Select Difficulty',selectLanguage:'Select Language',
      yourName:'Your Name',yourEmail:'Your Email (Optional)',
      searchTopics:'Search topics...',allTopics:'All Topics',
      noResults:'No topics found',loading:'Loading...',
      darkMode:'Dark Mode',sound:'Sound',language:'Language',
      congratulations:'Congratulations!',tryAgain:'Try Again',
      newBadge:'New Badge Unlocked!',levelUp:'Level Up!',
      questions:'Questions',minutes:'min'
    },
    hi: {
      startQuiz:'क्विज़ शुरू करें',next:'अगला',prev:'पिछला',skip:'छोड़ें',
      markReview:'समीक्षा के लिए चिह्नित करें',clearAnswer:'हटाएं',
      submit:'क्विज़ जमा करें',timeLeft:'शेष समय',correct:'सही',wrong:'गलत',
      skipped:'छोड़े',score:'स्कोर',percentage:'प्रतिशत',accuracy:'सटीकता',
      timeTaken:'लिया गया समय',viewReview:'समीक्षा देखें',playAgain:'फिर खेलें',
      home:'होम',topics:'विषय',leaderboard:'लीडरबोर्ड',analytics:'विश्लेषण',
      certificates:'प्रमाणपत्र',bookmarks:'बुकमार्क',
      interview:'इंटरव्यू तैयारी',settings:'सेटिंग्स',
      easy:'आसान',medium:'मध्यम',hard:'कठिन',
      selectDifficulty:'कठिनाई चुनें',selectLanguage:'भाषा चुनें',
      yourName:'आपका नाम',yourEmail:'ईमेल (वैकल्पिक)',
      searchTopics:'विषय खोजें...',allTopics:'सभी विषय',
      noResults:'कोई विषय नहीं मिला',loading:'लोड हो रहा है...',
      darkMode:'डार्क मोड',sound:'ध्वनि',language:'भाषा',
      congratulations:'बधाई हो!',tryAgain:'फिर कोशिश करें',
      newBadge:'नया बैज मिला!',levelUp:'लेवल अप!',
      questions:'प्रश्न',minutes:'मिनट'
    },
    te: {
      startQuiz:'క్విజ్ ప్రారంభించండి',next:'తదుపరి',prev:'వెనుక',
      skip:'దాటవేయి',markReview:'సమీక్షకు గుర్తించండి',clearAnswer:'తొలగించు',
      submit:'క్విజ్ సమర్పించండి',timeLeft:'మిగిలిన సమయం',
      correct:'సరైన',wrong:'తప్పు',skipped:'దాటవేసిన',
      score:'స్కోర్',percentage:'శాతం',accuracy:'ఖచ్చితత్వం',
      timeTaken:'తీసుకున్న సమయం',viewReview:'సమీక్ష చూడండి',playAgain:'మళ్లీ ఆడండి',
      home:'హోమ్',topics:'అంశాలు',leaderboard:'లీడర్‌బోర్డ్',
      analytics:'విశ్లేషణ',certificates:'సర్టిఫికేట్లు',
      bookmarks:'బుక్‌మార్క్‌లు',interview:'ఇంటర్వ్యూ సన్నాహం',
      settings:'సెట్టింగ్‌లు',easy:'సులభం',medium:'మధ్యస్థం',hard:'కష్టం',
      selectDifficulty:'కష్టత ఎంచుకోండి',selectLanguage:'భాష ఎంచుకోండి',
      yourName:'మీ పేరు',yourEmail:'ఇమెయిల్ (ఐచ్ఛికం)',
      searchTopics:'అంశాలు శోధించండి...',allTopics:'అన్ని అంశాలు',
      noResults:'అంశాలు కనుగొనబడలేదు',loading:'లోడ్ అవుతోంది...',
      darkMode:'డార్క్ మోడ్',sound:'శబ్దం',language:'భాష',
      congratulations:'అభినందనలు!',tryAgain:'మళ్లీ ప్రయత్నించండి',
      newBadge:'కొత్త బ్యాడ్జ్ అన్‌లాక్!',levelUp:'లెవల్ అప్!',
      questions:'ప్రశ్నలు',minutes:'నిమి'
    }
  };
  function t(key) {
    const lang = Storage.Language.get();
    return I18N[lang]?.[key] || I18N.en[key] || key;
  }

  // ─── Init ──────────────────────────────────────────────────────────────────
  async function init() {
    _applyTheme(Storage.Theme.get());
    _applyLanguage(Storage.Language.get());

    try {
      await QuizEngine.loadQuestions();
    } catch(err) {
      _showFatalError('Failed to load questions.json. Make sure Live Server is running.');
      return;
    }

    _registerSW();

    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      _deferredPrompt = e;
    });

    window.addEventListener('hashchange', _handleRoute);

    // ── Single delegated listener for ALL clicks in the app ──
    document.addEventListener('click', _handleGlobalClick);

    // ── Language select change (delegated) ──
    document.addEventListener('change', e => {
      if (e.target.dataset.action === 'change-lang') {
        Storage.Language.set(e.target.value);
        _applyLanguage(e.target.value);
        _renderPage(_currentRoute);
      }
    });

    document.addEventListener('keydown', _handleKeydown);
    document.addEventListener('click', () => SoundManager.resume(), { once: true });

    _renderNav();
    _handleRoute();
    Bookmarks.initBadge();
    _checkDailyStreak();

    console.log('[App] QuizCraft initialised ✓');
  }

  // ─── Router ────────────────────────────────────────────────────────────────
  function _handleRoute() {
    const hash = window.location.hash.slice(1) || 'home';
    const [route, ...paramParts] = hash.split('?');
    _routeParams = Object.fromEntries(new URLSearchParams(paramParts.join('?')));
    _currentRoute = route;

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

    main.style.opacity = '0';
    main.style.transform = 'translateY(8px)';

    setTimeout(() => {
      main.innerHTML = '';
      switch (route) {
        case 'home':           _renderHome(main);          break;
        case 'topics':         _renderTopics(main);        break;
        case 'profile-setup':  _renderProfileSetup(main);  break;
        case 'quiz':           _renderQuiz(main);          break;
        case 'results':        _renderResults(main);       break;
        case 'review':         _renderReview(main);        break;
        case 'leaderboard':    _renderLeaderboard(main);   break;
        case 'analytics':      _renderAnalytics(main);     break;
        case 'certificates':   _renderCertificates(main);  break;
        case 'bookmarks':      _renderBookmarks(main);     break;
        case 'interview':      _renderInterview(main);     break;
        case 'interview-quiz': _renderInterviewQuiz(main); break;
        case 'achievements':   _renderAchievements(main);  break;
        case 'settings':       _renderSettings(main);      break;
        default:               _renderHome(main);
      }
      requestAnimationFrame(() => {
        main.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
        main.style.opacity    = '1';
        main.style.transform  = 'translateY(0)';
      });
    }, 150);
  }

  // ─── HOME ──────────────────────────────────────────────────────────────────
  function _renderHome(main) {
    const profile = Storage.UserProfile.get();
    const xp      = Storage.XP.getProgressToNext();
    const streak  = Storage.DailyStreak.get();
    const stats   = Storage.Analytics.get();
    const certs   = Storage.Certificates.get();
    const greeting = _getGreeting();

    main.innerHTML = `
      <section class="qc-hero">
        <div class="qc-hero__bg"></div>
        <div class="container position-relative">
          <div class="row align-items-center min-vh-hero">
            <div class="col-lg-6 text-center text-lg-start">
              <div class="qc-hero__badge mb-3">🧠 Ultimate Quiz Platform</div>
              <h1 class="qc-hero__title">
                ${profile.name
                  ? `${greeting}, <span class="qc-gradient-text">${profile.name}</span>!`
                  : 'Master Any <span class="qc-gradient-text">Topic</span>'}
              </h1>
              <p class="qc-hero__subtitle">
                Test your knowledge across 22 topics in 3 languages.
                Earn certificates, climb the leaderboard, and track your growth.
              </p>
              <div class="d-flex gap-3 justify-content-center justify-content-lg-start flex-wrap mt-4">
                <button class="btn qc-btn-primary qc-btn-lg" data-action="go-topics">
                  🚀 ${t('startQuiz')}
                </button>
                <button class="btn qc-btn-outline qc-btn-lg" data-action="go-interview">
                  🎯 Interview Prep
                </button>
              </div>
              ${profile.name ? `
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

      <section class="py-5">
        <div class="container">
          <div class="row g-4 text-center">
            ${_homeStatCard('22+','Topics Available','📚')}
            ${_homeStatCard('3','Languages','🌐')}
            ${_homeStatCard(stats.totalAttempts||'0','Quizzes Taken','🎯')}
            ${_homeStatCard(certs.length||'0','Certificates Earned','🏆')}
          </div>
        </div>
      </section>

      <section class="py-3">
        <div class="container">
          <div class="row g-3">
            <div class="col-md-6">
              <div class="qc-card qc-card--streak">
                <div class="d-flex align-items-center gap-3 p-3">
                  <div style="font-size:2.5rem">🔥</div>
                  <div>
                    <div class="fw-bold text-light">Daily Streak</div>
                    <div class="text-warning fw-bold fs-4">${streak.count} day${streak.count!==1?'s':''}</div>
                    <div class="text-muted small">Best: ${streak.longestStreak} days</div>
                  </div>
                  ${!Storage.DailyStreak.isTodayPlayed()
                    ? `<button class="btn btn-sm btn-warning ms-auto" data-action="go-topics">Play Today!</button>`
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
                    <div class="text-muted small">${xp.progress}% to Level ${xp.level+1}</div>
                  </div>
                  <button class="btn btn-sm btn-outline-primary ms-auto" data-action="go-achievements">Badges</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="py-5">
        <div class="container">
          <h2 class="text-center text-light mb-2">Everything You Need</h2>
          <p class="text-center text-muted mb-5">One platform — all your quiz preparation needs</p>
          <div class="row g-4">
            ${_featureCard('🌐','3 Languages','Quiz in English, Hindi, or Telugu. Switch anytime.')}
            ${_featureCard('🏆','Certificates','Earn Bronze, Silver & Gold certificates per topic.')}
            ${_featureCard('📊','Analytics','Track your performance with detailed charts.')}
            ${_featureCard('🎯','Interview Prep','Adaptive mixed-topic sessions with readiness score.')}
            ${_featureCard('🔖','Bookmarks','Save tricky questions for later review.')}
            ${_featureCard('📱','Works Offline','Install as an app — no internet needed.')}
          </div>
        </div>
      </section>`;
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
        <div class="d-flex align-items-center justify-content-between mb-4 flex-wrap gap-2">
          <div>
            <h4 class="text-light mb-1">Choose a Topic</h4>
            <p class="text-muted small mb-0">${topics.length} topics available</p>
          </div>
          <div class="qc-search-wrap">
            <input type="text" id="topic-search" class="form-control qc-search-input"
                   placeholder="${t('searchTopics')}" autocomplete="off">
            <span class="qc-search-icon">🔍</span>
          </div>
        </div>

        <div class="qc-filter-tabs mb-4" id="category-tabs">
          ${categories.map((cat, i) => {
            const count = cat === 'All Topics' ? topics.length
              : topics.filter(t => t.category === cat).length;
            return `
              <button class="qc-filter-tab ${i===0?'qc-filter-tab--active':''}"
                      data-category="${cat==='All Topics'?'':cat}">
                ${cat} <span class="badge bg-secondary ms-1">${count}</span>
              </button>`;
          }).join('')}
        </div>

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

        <div class="row g-3" id="topic-grid">
          ${topics.map(topic => _topicCard(topic, analytics)).join('')}
        </div>
      </div>`;

    _bindTopicFilters(topics, analytics, lang);
  }

  // FIX: topic card uses data-topic/data-category/data-diff instead of inline onclick
  function _topicCard(topic, analytics) {
    const stats     = analytics.topicStats?.[topic.name];
    const attempted = stats?.attempts > 0;
    const avgScore  = stats?.avgScore || 0;
    const hasCert   = Storage.Certificates.get().some(c => c.topic === topic.name);
    const scoreColor= avgScore>=80?'#22c55e':avgScore>=60?'#f59e0b':'#ef4444';
    const diffColor = { Easy:'#22c55e', Medium:'#f59e0b', Hard:'#ef4444' };

    // Escape topic name for safe use in onclick
    const safeName = topic.name.replace(/'/g, "\\'");
    const safeCat  = topic.category.replace(/'/g, "\\'");
    const safeDiff = topic.difficulty.toLowerCase();

    return `
      <div class="col-xl-3 col-lg-4 col-md-6 topic-card-wrap"
           data-category="${topic.category}"
           data-difficulty="${topic.difficulty}"
           data-name="${topic.name.toLowerCase()}">
        <div class="qc-topic-card h-100">
          ${hasCert?'<div class="qc-topic-card__cert-badge">🏆</div>':''}
          <div class="qc-topic-card__icon">${topic.icon}</div>
          <div class="qc-topic-card__name">${topic.name}</div>
          <div class="qc-topic-card__category">${topic.category}</div>
          <div class="d-flex justify-content-between align-items-center mt-2 mb-2">
            <span class="badge" style="background:${diffColor[topic.difficulty]}22;color:${diffColor[topic.difficulty]}">
              ${topic.difficulty}
            </span>
            <span class="text-muted small">${topic.totalQuestions} Qs · ${topic.duration}min</span>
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
          <button class="btn qc-btn-primary w-100 mt-3 btn-sm"
                  onclick="window._startQuiz('${safeName}','${safeCat}','${safeDiff}')">
            Start Quiz →
          </button>
        </div>
      </div>`
  }

  function _bindTopicFilters(topics, analytics, lang) {
    const tabs    = document.getElementById('category-tabs');
    const search  = document.getElementById('topic-search');
    const diffSel = document.getElementById('diff-filter');
    const sortSel = document.getElementById('sort-filter');
    const grid    = document.getElementById('topic-grid');
    const countEl = document.getElementById('topic-count');

    function apply() {
      const cat    = tabs?.querySelector('.qc-filter-tab--active')?.dataset.category||'';
      const q      = search?.value.toLowerCase()||'';
      const diff   = diffSel?.value||'';
      const sort   = sortSel?.value||'default';

      let filtered = topics.filter(t =>
        (!cat  || t.category===cat) &&
        (!q    || t.name.toLowerCase().includes(q)||t.category.toLowerCase().includes(q)) &&
        (!diff || t.difficulty===diff)
      );

      if (sort==='name')    filtered.sort((a,b)=>a.name.localeCompare(b.name));
      if (sort==='popular') filtered.sort((a,b)=>{
        const as=analytics.topicStats?.[a.name]?.attempts||0;
        const bs=analytics.topicStats?.[b.name]?.attempts||0;
        return bs-as;
      });

      grid.innerHTML = filtered.length
        ? filtered.map(t=>_topicCard(t,analytics)).join('')
        : `<div class="col-12 text-center py-5 text-muted">${t('noResults')}</div>`;
      if (countEl) countEl.textContent = `${filtered.length} topics`;
    }

    tabs?.addEventListener('click', e => {
      const btn = e.target.closest('.qc-filter-tab');
      if (!btn) return;
      tabs.querySelectorAll('.qc-filter-tab').forEach(b=>b.classList.remove('qc-filter-tab--active'));
      btn.classList.add('qc-filter-tab--active');
      apply();
    });
    search?.addEventListener('input', apply);
    diffSel?.addEventListener('change', apply);
    sortSel?.addEventListener('change', apply);
  }

  // ─── Select Topic (triggered by delegation) ────────────────────────────────
  function _selectTopic(name, category, difficulty) {
    console.log('[QuizCraft] Topic selected:', name, category, difficulty);
    if (!name) { console.warn('[QuizCraft] No topic name provided'); return; }

    SoundManager.play('click');
    _pendingTopic = { name, category, difficulty: difficulty || 'medium' };

    if (!Storage.UserProfile.exists()) {
      console.log('[QuizCraft] No profile — redirecting to setup');
      navigate('profile-setup');
      return;
    }
    console.log('[QuizCraft] Opening difficulty modal');
    _showDifficultyModal(name, category, difficulty || 'medium');
  }

  function _showDifficultyModal(name, category, defaultDiff) {
    const lang = Storage.Language.get();
    document.getElementById('diffModalWrap')?.remove();

    const wrap = document.createElement('div');
    wrap.id = 'diffModalWrap';
    wrap.innerHTML = `
      <div class="modal fade" id="diffModalInner" tabindex="-1">
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content qc-modal-content">
            <div class="modal-header border-0">
              <h5 class="modal-title text-light">${name} — ${t('selectDifficulty')}</h5>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
            </div>
            <div class="modal-body">
              <div class="mb-4">
                <label class="form-label text-muted small">${t('selectLanguage')}</label>
                <div class="d-flex gap-2">
                  ${[['en','🇬🇧 English'],['hi','🇮🇳 Hindi'],['te','🏳️ Telugu']].map(([code,label])=>`
                    <button class="btn qc-lang-btn flex-fill ${lang===code?'qc-lang-btn--active':''}"
                            data-lang="${code}">${label}</button>`).join('')}
                </div>
              </div>
              <div class="mb-3">
                <label class="form-label text-muted small">${t('selectDifficulty')}</label>
                <div class="row g-2">
                  ${[['easy','😊','2 pts/q','30s/q','#22c55e'],
                     ['medium','🤔','3 pts/q','45s/q','#f59e0b'],
                     ['hard','😤','4 pts/q','60s/q','#ef4444']].map(([diff,icon,pts,time,color])=>`
                    <div class="col-4">
                      <div class="qc-diff-card ${diff===(defaultDiff||'medium')?'qc-diff-card--active':''}"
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
    document.body.appendChild(wrap);

    const bsModal = new bootstrap.Modal(wrap.querySelector('#diffModalInner'));
    bsModal.show();
    wrap.querySelector('#diffModalInner').addEventListener('hidden.bs.modal', ()=>wrap.remove());

    // Lang buttons
    wrap.querySelectorAll('[data-lang]').forEach(btn => {
      btn.addEventListener('click', () => {
        wrap.querySelectorAll('[data-lang]').forEach(b=>b.classList.remove('qc-lang-btn--active'));
        btn.classList.add('qc-lang-btn--active');
        Storage.Language.set(btn.dataset.lang);
      });
    });

    // Difficulty cards
    wrap.querySelectorAll('.qc-diff-card').forEach(card => {
      card.addEventListener('click', () => {
        wrap.querySelectorAll('.qc-diff-card').forEach(c=>c.classList.remove('qc-diff-card--active'));
        card.classList.add('qc-diff-card--active');
        if (_pendingTopic) _pendingTopic.difficulty = card.dataset.diff;
      });
    });

    // Start
    wrap.querySelector('#start-quiz-confirm').addEventListener('click', () => {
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
            <div class="mb-4">
              <label class="form-label text-muted small d-block mb-2">Pick an Avatar</label>
              <div class="d-flex gap-2 justify-content-center flex-wrap" id="avatar-grid">
                ${['🧠','👨‍💻','👩‍💻','🦊','🐉','🦅','🌟','⚡','🔥','🎯'].map((av,i)=>`
                  <button class="qc-avatar-btn ${i===0?'qc-avatar-btn--active':''}"
                          data-avatar="${av}">${av}</button>`).join('')}
              </div>
            </div>
            <button class="btn qc-btn-primary w-100 py-2" id="save-profile-btn">
              Let's Go! 🚀
            </button>
          </div>
        </div>
      </div>`;

    main.querySelectorAll('.qc-avatar-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        main.querySelectorAll('.qc-avatar-btn').forEach(b=>b.classList.remove('qc-avatar-btn--active'));
        btn.classList.add('qc-avatar-btn--active');
      });
    });

    main.querySelector('#save-profile-btn').addEventListener('click', () => {
      const name  = main.querySelector('#profile-name').value.trim();
      const email = main.querySelector('#profile-email').value.trim();
      const avatar= main.querySelector('.qc-avatar-btn--active')?.dataset.avatar||'🧠';
      if (!name) { main.querySelector('#profile-name').classList.add('is-invalid'); return; }
      Storage.UserProfile.set({ name, email, avatar });
      showToast(`Welcome, ${name}! 🎉`);
      _renderNav();
      if (_pendingTopic) {
        navigate('topics');
        setTimeout(()=>_selectTopic(_pendingTopic.name,_pendingTopic.category,_pendingTopic.difficulty),400);
      } else {
        navigate('topics');
      }
    });
  }

  // ─── QUIZ ──────────────────────────────────────────────────────────────────
  function _renderQuiz(main) {
    // Use either internal _pendingTopic or window._pendingTopicData (set by global _startQuiz)
    if (!_pendingTopic && window._pendingTopicData) {
      _pendingTopic = window._pendingTopicData;
    }
    if (!_pendingTopic) { navigate('topics'); return; }

    const { name:topic, category, difficulty } = _pendingTopic;
    const language = Storage.Language.get();

    QuizEngine.clearSession();

    let session;
    try {
      session = QuizEngine.startSession({
        topic, category, difficulty, language,
        mode: 'standard',
        onExpire: () => _handleQuizExpire(),
        onUpdate: (s) => _updateQuizUI(s)
      });
    } catch(err) {
      showToast('No questions found for this selection. Try a different language or difficulty.','warning');
      navigate('topics');
      return;
    }

    main.innerHTML = `
      <div class="container-fluid py-3">
        <div class="row g-3">
          <div class="col-lg-9">
            <div class="qc-quiz-header mb-3">
              <div class="d-flex align-items-center gap-2 flex-wrap">
                <span class="badge bg-primary">${topic}</span>
                <span class="badge" style="
                  background:${difficulty==='easy'?'#22c55e22':difficulty==='hard'?'#ef444422':'#f59e0b22'};
                  color:${difficulty==='easy'?'#22c55e':difficulty==='hard'?'#ef4444':'#f59e0b'}">
                  ${t(difficulty)}
                </span>
                <span class="text-muted small ms-auto" id="q-counter">Q 1 / ${session.totalQuestions}</span>
              </div>
              <div class="progress mt-2 qc-quiz-progress">
                <div class="progress-bar qc-quiz-progress__bar" id="quiz-progress-bar"
                     style="width:${(1/session.totalQuestions)*100}%"></div>
              </div>
            </div>

            <div class="qc-card qc-question-card" id="question-card">
              <div class="qc-question-card__meta d-flex align-items-center gap-2 mb-3">
                <span class="qc-question-num" id="q-num">1</span>
                <span class="badge bg-secondary" id="q-type-badge">MCQ</span>
                <button class="btn btn-sm ms-auto qc-btn-bookmark" id="bookmark-btn" title="Bookmark">📄</button>
                <button class="btn btn-sm qc-btn-flag" id="review-btn" title="${t('markReview')}">🏳️</button>
              </div>
              <div class="qc-question-text" id="question-text"></div>
              <div class="qc-options mt-4" id="options-container"></div>
              <div class="d-flex gap-2 mt-4 flex-wrap">
                <button class="btn btn-sm btn-outline-secondary" id="clear-btn">${t('clearAnswer')}</button>
                <button class="btn btn-sm btn-outline-warning" id="skip-btn">${t('skip')}</button>
                <button class="btn qc-btn-primary ms-auto" id="next-btn">${t('next')} →</button>
              </div>
              <div class="qc-live-score mt-3 text-end" id="live-score"></div>
            </div>

            <div class="d-flex justify-content-between mt-3">
              <button class="btn btn-outline-secondary" id="prev-btn">← ${t('prev')}</button>
              <button class="btn btn-danger" id="submit-btn">${t('submit')}</button>
            </div>
          </div>

          <div class="col-lg-3">
            <div class="qc-card text-center mb-3">
              <div id="qc-timer" class="py-2"></div>
            </div>
            <div class="qc-card mb-3">
              <div class="d-flex justify-content-around py-2 text-center" id="palette-summary"></div>
            </div>
            <div class="qc-card">
              <div class="qc-card__header p-2">
                <small class="text-muted">Question Palette</small>
              </div>
              <div class="qc-palette p-2" id="question-palette"></div>
            </div>
          </div>
        </div>
      </div>`;

    _updateQuizUI(session);

    // Quiz button bindings (direct, not delegated — these are stable DOM elements)
    document.getElementById('next-btn')?.addEventListener('click', ()=>{QuizEngine.next();SoundManager.play('click');});
    document.getElementById('prev-btn')?.addEventListener('click', ()=>{QuizEngine.prev();SoundManager.play('click');});
    document.getElementById('skip-btn')?.addEventListener('click', ()=>QuizEngine.skipCurrent());
    document.getElementById('clear-btn')?.addEventListener('click', ()=>QuizEngine.clearCurrentAnswer());
    document.getElementById('submit-btn')?.addEventListener('click', _confirmSubmit);
    document.getElementById('review-btn')?.addEventListener('click', ()=>{
      const marked = QuizEngine.toggleMarkForReview();
      document.getElementById('review-btn').textContent = marked?'🚩':'🏳️';
    });
    document.getElementById('bookmark-btn')?.addEventListener('click', ()=>{
      const q = QuizEngine.getCurrentQuestion();
      if (q) Bookmarks.toggle(q, document.getElementById('bookmark-btn'));
    });

    // Options delegated on container
    document.getElementById('options-container')?.addEventListener('click', e=>{
      const opt = e.target.closest('.qc-option');
      if (opt) { QuizEngine.selectOption(parseInt(opt.dataset.index)); SoundManager.play('click'); }
    });

    // Palette delegated
    document.getElementById('question-palette')?.addEventListener('click', e=>{
      const btn = e.target.closest('.qc-palette-btn');
      if (btn) QuizEngine.goTo(parseInt(btn.dataset.index));
    });
  }

  function _updateQuizUI(session) {
    if (!session) return;
    const q      = session.currentQuestion;
    const record = session.currentAnswer;
    if (!q) return;

    const idx = session.currentIndex;
    const tot = session.totalQuestions;
    _setText('q-counter', `Q ${idx+1} / ${tot}`);
    _setText('q-num', `${idx+1}`);
    const bar = document.getElementById('quiz-progress-bar');
    if (bar) bar.style.width = `${((idx+1)/tot)*100}%`;

    _setText('question-text', q.question);
    const types = {single:'MCQ',truefalse:'T/F',multiple:'Multi-Select'};
    _setText('q-type-badge', types[q.type]||'MCQ');

    const optContainer = document.getElementById('options-container');
    if (optContainer) {
      optContainer.innerHTML = q.options.map((opt,i)=>{
        const isSelected = record.selected.includes(i);
        const label = String.fromCharCode(65+i);
        return `
          <div class="qc-option ${isSelected?'qc-option--selected':''}" data-index="${i}">
            <span class="qc-option__label">${label}</span>
            <span class="qc-option__text">${opt}</span>
            ${q.type==='multiple'&&isSelected?'<span class="qc-option__check">✓</span>':''}
          </div>`;
      }).join('');
    }

    const reviewBtn = document.getElementById('review-btn');
    if (reviewBtn) reviewBtn.textContent = record.markedForReview?'🚩':'🏳️';
    Bookmarks.syncButton(q.id, document.getElementById('bookmark-btn'));

    const nextBtn = document.getElementById('next-btn');
    if (nextBtn) {
      if (session.isLast) {
        nextBtn.textContent = t('submit');
        nextBtn.onclick = _confirmSubmit;
      } else {
        nextBtn.textContent = `${t('next')} →`;
        nextBtn.onclick = ()=>{QuizEngine.next();SoundManager.play('click');};
      }
    }

    const prevBtn = document.getElementById('prev-btn');
    if (prevBtn) prevBtn.disabled = session.isFirst;

    _renderPalette(session.palette, session.summary);

    const ls = session.liveScore;
    const lsEl = document.getElementById('live-score');
    if (lsEl) lsEl.innerHTML = `<small class="text-muted">Score: <span class="text-success">${ls.score}</span> pts</small>`;
  }

  function _renderPalette(palette, summary) {
    const container = document.getElementById('question-palette');
    if (!container) return;
    container.innerHTML = palette.map(p=>`
      <button class="qc-palette-btn qc-palette-btn--${p.status} ${p.isCurrent?'qc-palette-btn--current':''}"
              data-index="${p.index}" title="Q${p.index+1}: ${p.status}">
        ${p.index+1}
      </button>`).join('');

    const sumEl = document.getElementById('palette-summary');
    if (sumEl) sumEl.innerHTML = `
      <div><div class="qc-palette-dot qc-palette-dot--answered"></div><small class="text-muted">${summary.answered}</small></div>
      <div><div class="qc-palette-dot qc-palette-dot--unanswered"></div><small class="text-muted">${summary.unanswered}</small></div>
      <div><div class="qc-palette-dot qc-palette-dot--skipped"></div><small class="text-muted">${summary.skipped}</small></div>
      <div><div class="qc-palette-dot qc-palette-dot--review"></div><small class="text-muted">${summary.markedReview}</small></div>`;
  }

  function _confirmSubmit() {
    const summary = QuizEngine.getPaletteSummary();
    if (summary.unanswered>0) {
      if (!confirm(`You have ${summary.unanswered} unanswered question${summary.unanswered>1?'s':''}. Submit anyway?`)) return;
    }
    _finishQuiz();
  }

  function _handleQuizExpire() {
    showToast('⏰ Time is up! Submitting...','warning');
    setTimeout(_finishQuiz, 1000);
  }

  function _finishQuiz() {
    const result = QuizEngine.submitSession();
    if (!result) return;
    _lastResult = result;

    const awards = CertificateManager.processCertificates(result);

    if (result.xpResult?.levelUp) {
      setTimeout(()=>showToast(`🎉 ${t('levelUp')} Now Level ${result.xpResult.newLevel}!`,'success'),800);
      SoundManager.play('unlock');
    }
    if (awards.l1) setTimeout(()=>showToast(`🏆 Certificate: ${awards.l1.topic}!`,'success'),1200);
    if (awards.l2) setTimeout(()=>showToast(`🎓 Category Cert: ${awards.l2.category}!`,'success'),1800);
    if (awards.l3) setTimeout(()=>showToast(`👑 GRAND MASTER!`,'success'),2400);

    navigate('results');
  }

  // ─── RESULTS ───────────────────────────────────────────────────────────────
  function _renderResults(main) {
    const result = _lastResult || QuizEngine.getResult();
    if (!result) { navigate('home'); return; }

    const perfColor = result.percentage>=80?'#22c55e':result.percentage>=60?'#f59e0b':'#ef4444';
    const profile   = Storage.UserProfile.get();
    const xp        = Storage.XP.getProgressToNext();

    main.innerHTML = `
      <div class="container py-4">
        <div class="row justify-content-center">
          <div class="col-lg-8">
            <div class="qc-card text-center p-4 mb-4" style="border-color:${perfColor}44">
              <div style="font-size:3rem;margin-bottom:8px">
                ${result.percentage===100?'🏆':result.percentage>=80?'🌟':result.percentage>=60?'👍':'💪'}
              </div>
              <h4 class="text-light mb-1">
                ${result.percentage>=80?t('congratulations'):result.percentage>=60?'Good Job!':'Keep Practicing!'}
              </h4>
              <p class="text-muted small">${result.topic} · ${t(result.difficulty)} · ${result.language.toUpperCase()}</p>

              <div class="qc-score-ring mx-auto my-3" style="
                width:130px;height:130px;border-radius:50%;
                background:conic-gradient(${perfColor} 0deg,${perfColor} ${result.percentage*3.6}deg,rgba(255,255,255,0.08) ${result.percentage*3.6}deg);
                display:flex;align-items:center;justify-content:center;">
                <div style="width:100px;height:100px;border-radius:50%;background:#0f0f1a;display:flex;flex-direction:column;align-items:center;justify-content:center;">
                  <span style="font-size:1.8rem;font-weight:700;color:${perfColor}">${result.percentage}%</span>
                  <span style="font-size:0.65rem;color:#94a3b8;letter-spacing:1px">SCORE</span>
                </div>
              </div>

              ${result.grade!=='None'?`
                <div class="badge fs-6 px-3 py-2 mb-2"
                     style="background:${CertificateManager.GRADES[result.grade]?.color}22;
                            color:${CertificateManager.GRADES[result.grade]?.color}">
                  ${CertificateManager.GRADES[result.grade]?.badge} ${result.grade} Certificate Earned!
                </div>`:''}
            </div>

            <div class="row g-3 mb-4">
              ${_resultStat(result.correct,        t('correct'),   '#22c55e')}
              ${_resultStat(result.wrong,          t('wrong'),     '#ef4444')}
              ${_resultStat(result.skipped,        t('skipped'),   '#f59e0b')}
              ${_resultStat(result.accuracy+'%',   t('accuracy'),  '#6366f1')}
              ${_resultStat(result.score+' pts',   t('score'),     '#06b6d4')}
              ${_resultStat(_fmtTime(result.timeTaken),t('timeTaken'),'#a855f7')}
            </div>

            <div class="qc-card mb-4 p-3 d-flex align-items-center gap-3">
              <span style="font-size:2rem">⭐</span>
              <div>
                <div class="text-light fw-semibold">+${result.xpEarned} XP Earned</div>
                <div class="text-muted small">
                  ${result.xpResult?.levelUp
                    ? `🎉 Level Up! Now Level ${result.xpResult.newLevel}`
                    : `Level ${xp.level} · ${xp.progress}% to next`}
                </div>
              </div>
              ${result.streak?`
                <div class="ms-auto text-center">
                  <div class="fw-bold" style="color:#f59e0b">🔥 ${result.streak.count}</div>
                  <div class="text-muted small">day streak</div>
                </div>`:''}
            </div>

            <div class="qc-card mb-4">
              <div class="qc-card__header">
                <span class="qc-card__icon">🏆</span>
                <h6 class="qc-card__title">Leaderboard – ${result.topic}</h6>
              </div>
              <div id="mini-lb"></div>
            </div>

            <div class="d-flex gap-2 flex-wrap justify-content-center mb-4">
              <button class="btn qc-btn-primary" data-action="go-review">📋 ${t('viewReview')}</button>
              <button class="btn btn-outline-secondary" data-action="retry-quiz"
                      data-topic="${result.topic}" data-cat="${result.category}" data-diff="${result.difficulty}">
                🔄 ${t('tryAgain')}
              </button>
              ${result.certificate?`
                <button class="btn btn-outline-warning" data-action="preview-cert"
                        data-certid="${result.certificate.id}">🏆 View Certificate</button>`:''}
              <button class="btn btn-outline-secondary" data-action="go-topics">📚 More Topics</button>
            </div>
          </div>
        </div>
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

    Leaderboard.renderMini('mini-lb', result.topic, profile.name);
    SoundManager.play(result.percentage>=60?'correct':'wrong');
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
          <button class="btn btn-sm btn-outline-secondary" data-action="go-results">← Back to Results</button>
        </div>
        <div id="review-list"></div>
      </div>`;

    const list = document.getElementById('review-list');
    list.innerHTML = reviewData.map((item,i)=>{
      const borderColor = item.isSkipped?'#f59e0b':item.isCorrect?'#22c55e':'#ef4444';
      const statusIcon  = item.isSkipped?'⏭️ Skipped':item.isCorrect?'✅ Correct':'❌ Incorrect';
      return `
        <div class="qc-card mb-3" style="border-left:4px solid ${borderColor}">
          <div class="p-3">
            <div class="d-flex align-items-center gap-2 mb-2">
              <span class="qc-question-num">${i+1}</span>
              <span class="badge" style="background:${borderColor}22;color:${borderColor}">${statusIcon}</span>
              <span class="text-muted small ms-auto">${_fmtTime(item.timeTaken)}</span>
            </div>
            <p class="text-light mb-3">${item.question}</p>
            <div class="d-flex flex-column gap-1 mb-3">
              ${item.options.map((opt,oi)=>{
                const isUserPick   = item.userAnswer.includes(oi);
                const isCorrectOpt = item.correctAnswer.includes(oi);
                let bg='rgba(255,255,255,0.04)',color='#94a3b8',icon='';
                if (isCorrectOpt)           { bg='rgba(34,197,94,0.12)'; color='#22c55e'; icon=' ✓'; }
                if (isUserPick&&!isCorrectOpt){ bg='rgba(239,68,68,0.12)'; color='#ef4444'; icon=' ✗'; }
                return `
                  <div class="d-flex align-items-center gap-2 rounded p-2" style="background:${bg}">
                    <span class="qc-option__label" style="background:${bg};border-color:${color};color:${color}">
                      ${String.fromCharCode(65+oi)}
                    </span>
                    <span style="color:${color}">${opt}${icon}</span>
                  </div>`;
              }).join('')}
            </div>
            <div class="qc-explanation">💡 ${item.explanation||'No explanation available.'}</div>
          </div>
        </div>`;
    }).join('');
  }

  // ─── OTHER PAGES ───────────────────────────────────────────────────────────
  function _renderLeaderboard(main) {
    main.innerHTML = `<div class="container py-4"><div id="lb-container"></div></div>`;
    Leaderboard.render('lb-container');
  }

  function _renderAnalytics(main) {
    main.innerHTML = `<div class="container py-4"><div id="analytics-container"></div></div>`;
    Analytics.renderDashboard('analytics-container');
  }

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

  function _renderBookmarks(main) {
    main.innerHTML = `<div class="container py-4"><div id="bm-container"></div></div>`;
    Bookmarks.renderPage('bm-container');
  }

  function _renderInterview(main) {
    main.innerHTML = `<div class="container py-4"><div id="interview-container"></div></div>`;
    InterviewMode.renderLanding('interview-container');
  }

  function _renderInterviewQuiz(main) {
    _pendingTopic = { name:'Interview Mode', category:'Mixed', difficulty:'medium' };
    _renderQuiz(main);
  }

  function _renderAchievements(main) {
    const all    = Storage.Achievements.getAll();
    const xp     = Storage.XP.getProgressToNext();
    const earned = all.filter(a=>a.earned);

    main.innerHTML = `
      <div class="container py-4">
        <div class="d-flex align-items-center justify-content-between mb-4">
          <h5 class="text-light mb-0">🏅 Achievements & Badges</h5>
          <span class="badge bg-primary">${earned.length}/${all.length} earned</span>
        </div>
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
                <small class="text-muted">${xp.next} XP for Level ${xp.level+1}</small>
              </div>
              <div class="progress qc-xp-progress">
                <div class="progress-bar qc-xp-fill" style="width:${xp.progress}%"></div>
              </div>
            </div>
          </div>
        </div>
        <div class="row g-3">
          ${all.map(badge=>`
            <div class="col-6 col-md-4 col-lg-3">
              <div class="qc-badge-card ${badge.earned?'qc-badge-card--earned':'qc-badge-card--locked'}">
                <div class="qc-badge-card__icon">${badge.earned?badge.icon:'🔒'}</div>
                <div class="qc-badge-card__label">${badge.label}</div>
                <div class="qc-badge-card__desc">${badge.desc}</div>
                <div class="qc-badge-card__xp">+${badge.xp} XP</div>
                ${badge.earned&&badge.unlockedAt
                  ?`<div class="text-muted small mt-1">${_fmtDate(badge.unlockedAt)}</div>`:''}
              </div>
            </div>`).join('')}
        </div>
      </div>`;
  }

  function _renderSettings(main) {
    const profile = Storage.UserProfile.get();
    const theme   = Storage.Theme.get();
    const lang    = Storage.Language.get();
    const muted   = Storage.Sound.isMuted();
    const usage   = Storage.getUsage();

    main.innerHTML = `
      <div class="container py-4">
        <div class="row justify-content-center">
          <div class="col-lg-6">
            <h5 class="text-light mb-4">⚙️ ${t('settings')}</h5>

            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">👤</span><h6 class="qc-card__title">Profile</h6></div>
              <div class="p-3">
                <div class="mb-3">
                  <label class="form-label text-muted small">Name</label>
                  <input type="text" id="s-name" class="form-control qc-input" value="${profile.name||''}">
                </div>
                <div class="mb-3">
                  <label class="form-label text-muted small">Email</label>
                  <input type="email" id="s-email" class="form-control qc-input" value="${profile.email||''}">
                </div>
                <button class="btn btn-sm qc-btn-primary" id="s-save-profile">Save</button>
              </div>
            </div>

            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">🎨</span><h6 class="qc-card__title">Appearance</h6></div>
              <div class="p-3">
                <div class="d-flex justify-content-between align-items-center mb-3">
                  <span class="text-light">${t('darkMode')}</span>
                  <div class="form-check form-switch mb-0">
                    <input class="form-check-input" type="checkbox" id="theme-toggle" ${theme==='dark'?'checked':''}>
                  </div>
                </div>
                <div class="d-flex justify-content-between align-items-center">
                  <span class="text-light">${t('sound')}</span>
                  <div class="form-check form-switch mb-0">
                    <input class="form-check-input" type="checkbox" id="sound-toggle" ${!muted?'checked':''}>
                  </div>
                </div>
              </div>
            </div>

            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">🌐</span><h6 class="qc-card__title">${t('language')}</h6></div>
              <div class="p-3 d-flex gap-2">
                ${[['en','🇬🇧 English'],['hi','🇮🇳 Hindi'],['te','🏳️ Telugu']].map(([code,label])=>`
                  <button class="btn flex-fill qc-lang-btn ${lang===code?'qc-lang-btn--active':''}"
                          data-lang-set="${code}">${label}</button>`).join('')}
              </div>
            </div>

            <div class="qc-card mb-3">
              <div class="qc-card__header"><span class="qc-card__icon">💾</span><h6 class="qc-card__title">Data</h6></div>
              <div class="p-3">
                <p class="text-muted small mb-3">Storage: ${usage.usedKB} KB (${usage.keys} keys)</p>
                <div class="d-flex gap-2 flex-wrap">
                  <button class="btn btn-sm btn-outline-info" id="s-export">📤 Export</button>
                  <button class="btn btn-sm btn-outline-danger" id="s-clear">🗑️ Clear All</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>`;

    document.getElementById('s-save-profile')?.addEventListener('click',()=>{
      const name=document.getElementById('s-name').value.trim();
      const email=document.getElementById('s-email').value.trim();
      if (!name) return;
      Storage.UserProfile.set({name,email});
      showToast('Profile saved!');
      _renderNav();
    });
    document.getElementById('theme-toggle')?.addEventListener('change',e=>{
      _applyTheme(e.target.checked?'dark':'light');
      _renderNav();
    });
    document.getElementById('sound-toggle')?.addEventListener('change',e=>{
      Storage.Sound.setMute(!e.target.checked);
      if (!Storage.Sound.isMuted()) SoundManager.play('click');
    });
    main.querySelectorAll('[data-lang-set]').forEach(btn=>{
      btn.addEventListener('click',()=>{
        main.querySelectorAll('[data-lang-set]').forEach(b=>b.classList.remove('qc-lang-btn--active'));
        btn.classList.add('qc-lang-btn--active');
        Storage.Language.set(btn.dataset.langSet);
        _applyLanguage(btn.dataset.langSet);
        showToast('Language updated!');
      });
    });
    document.getElementById('s-export')?.addEventListener('click',()=>{
      const blob=new Blob([Storage.exportAll()],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=Object.assign(document.createElement('a'),{href:url,download:'quizcraft-backup.json'});
      a.click();
      URL.revokeObjectURL(url);
    });
    document.getElementById('s-clear')?.addEventListener('click',()=>{
      if (confirm('Delete ALL progress, scores and certificates?')) {
        Storage.clearAll();
        showToast('All data cleared.','warning');
        setTimeout(()=>navigate('home'),500);
      }
    });
  }

  // ─── NAVBAR ────────────────────────────────────────────────────────────────
  // FIX: navbar-expand-xl so items stay visible up to 1200px
  // FIX: data-action attributes so buttons survive re-renders
  function _renderNav() {
    const nav     = document.getElementById('main-nav');
    if (!nav) return;
    const profile = Storage.UserProfile.get();
    const xp      = Storage.XP.getProgressToNext();
    const bmCount = Storage.Bookmarks.get().length;

    nav.innerHTML = `
      <nav class="navbar navbar-expand-xl qc-navbar">
        <div class="container-fluid px-3">
          <a class="navbar-brand qc-navbar__brand" href="#home">
            <span class="qc-navbar__logo">🧠</span>
            <span class="qc-navbar__name">QuizCraft</span>
          </a>

          <button class="navbar-toggler border-0 text-light" type="button"
                  data-bs-toggle="collapse" data-bs-target="#navCollapse"
                  aria-controls="navCollapse" aria-expanded="false">
            ☰
          </button>

          <div class="collapse navbar-collapse" id="navCollapse">
            <ul class="navbar-nav me-auto gap-1 py-2 py-xl-0">
              ${_navLink('home','🏠','Home')}
              ${_navLink('topics','📚','Topics')}
              ${_navLink('leaderboard','🏆','Leaderboard')}
              ${_navLink('analytics','📊','Analytics')}
              ${_navLink('certificates','🎓','Certs')}
              ${_navLink('interview','🎯','Interview')}
              ${_navLink('bookmarks','🔖','Bookmarks',bmCount)}
              ${_navLink('achievements','🏅','Badges')}
            </ul>

            <div class="d-flex align-items-center gap-2 py-2 py-xl-0">
              <button class="btn btn-sm qc-icon-btn" data-action="toggle-theme" title="Toggle theme">
                ${Storage.Theme.isDark()?'☀️':'🌙'}
              </button>
              <button class="btn btn-sm qc-icon-btn" data-action="toggle-sound" title="Toggle sound">
                ${Storage.Sound.isMuted()?'🔇':'🔊'}
              </button>
              <select class="form-select form-select-sm qc-lang-select" data-action="change-lang">
                <option value="en" ${Storage.Language.get()==='en'?'selected':''}>🇬🇧</option>
                <option value="hi" ${Storage.Language.get()==='hi'?'selected':''}>🇮🇳</option>
                <option value="te" ${Storage.Language.get()==='te'?'selected':''}>🏳️</option>
              </select>
              <button class="btn p-0 qc-nav-avatar" data-action="go-settings"
                      title="${profile.name||'Settings'}">
                ${profile.avatar||'🧠'}
                <span class="qc-nav-level">L${xp.level}</span>
              </button>
            </div>
          </div>
        </div>
      </nav>`;
  }

  function _navLink(route, icon, label, badge=0) {
    return `
      <li class="nav-item">
        <a class="nav-link qc-nav-link" href="#${route}" data-route="${route}">
          ${icon} <span class="qc-nav-label">${label}</span>
          ${badge>0?`<span class="badge bg-primary ms-1">${badge}</span>`:''}
        </a>
      </li>`;
  }

  function _updateNavActive(route) {
    document.querySelectorAll('.qc-nav-link').forEach(el=>{
      el.classList.toggle('qc-nav-link--active', el.dataset.route===route);
    });
  }

  // ─── Global click delegation ────────────────────────────────────────────────
  function _handleGlobalClick(e) {
    const el     = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    console.log('[QuizCraft] Action:', action, el.dataset);

    switch(action) {
      case 'toggle-theme':
        Storage.Theme.toggle();
        _applyTheme(Storage.Theme.get());
        _renderNav();
        break;
      case 'toggle-sound':
        Storage.Sound.toggle();
        if (!Storage.Sound.isMuted()) SoundManager.play('click');
        _renderNav();
        break;
      case 'go-settings':   navigate('settings');     break;
      case 'go-topics':     navigate('topics');       break;
      case 'go-interview':  navigate('interview');    break;
      case 'go-review':     navigate('review');       break;
      case 'go-results':    navigate('results');      break;
      case 'go-achievements': navigate('achievements'); break;
      case 'select-topic': {
        const topic = el.dataset.topic;
        const cat   = el.dataset.cat;
        const diff  = el.dataset.diff;
        if (topic) _selectTopic(topic, cat, diff);
        break;
      }
      case 'retry-quiz': {
        _pendingTopic = {
          name: el.dataset.topic,
          category: el.dataset.cat,
          difficulty: el.dataset.diff
        };
        navigate('quiz');
        break;
      }
      case 'preview-cert': {
        const certId = el.dataset.certid;
        if (certId) CertificateManager.previewCertificate(certId);
        break;
      }
    }
  }

  // ─── Keyboard ──────────────────────────────────────────────────────────────
  function _handleKeydown(e) {
    if (_currentRoute !== 'quiz') return;
    if (e.key==='ArrowRight'||e.key==='Enter') QuizEngine.next();
    if (e.key==='ArrowLeft') QuizEngine.prev();
    if (e.key>='1'&&e.key<='4') QuizEngine.selectOption(parseInt(e.key)-1);
  }

  // ─── Theme & Language ──────────────────────────────────────────────────────
  function _applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme==='dark'?'dark':'light');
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
        .then(reg=>console.log('[SW] Registered:',reg.scope))
        .catch(err=>console.warn('[SW] Failed:',err));
    }
  }

  // ─── Toast ─────────────────────────────────────────────────────────────────
  function showToast(msg, type='success') {
    const colors = {
      success:{bg:'#1e1b4b',border:'#6366f1',icon:'✅'},
      warning:{bg:'#1c1400',border:'#f59e0b',icon:'⚠️'},
      info:   {bg:'#0a1628',border:'#06b6d4',icon:'ℹ️'},
      danger: {bg:'#1c0a0a',border:'#ef4444',icon:'❌'}
    };
    const cfg = colors[type]||colors.success;
    const toast = document.createElement('div');
    toast.style.cssText=`position:fixed;bottom:24px;right:24px;z-index:9999;background:${cfg.bg};border:1px solid ${cfg.border};color:#f1f5f9;padding:12px 18px;border-radius:10px;font-size:14px;max-width:320px;display:flex;align-items:center;gap:8px;box-shadow:0 8px 32px rgba(0,0,0,0.4);animation:qc-toast-in 0.3s ease;`;
    toast.innerHTML=`${cfg.icon} ${msg}`;
    document.body.appendChild(toast);
    setTimeout(()=>{
      toast.style.animation='qc-toast-out 0.3s ease forwards';
      setTimeout(()=>toast.remove(),300);
    },3500);
  }

  function _checkDailyStreak() {
    const streak=Storage.DailyStreak.get();
    if (streak.count>0&&!Storage.DailyStreak.isTodayPlayed()) {
      setTimeout(()=>showToast(`🔥 ${streak.count}-day streak at risk! Play today.`,'warning'),2000);
    }
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────
  function _setText(id,text){const el=document.getElementById(id);if(el)el.textContent=text;}
  function _fmtTime(s){if(!s)return'—';return`${Math.floor(s/60)}m ${Math.round(s%60)}s`;}
  function _fmtDate(iso){if(!iso)return'—';return new Date(iso).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});}
  function _getGreeting(){const h=new Date().getHours();return h<12?'Good morning':h<17?'Good afternoon':'Good evening';}
  function _showFatalError(msg){
    document.body.innerHTML=`<div class="d-flex align-items-center justify-content-center min-vh-100 text-center p-4"><div><div style="font-size:3rem">⚠️</div><h4 class="text-danger mt-3">${msg}</h4><button class="btn btn-primary mt-3" onclick="location.reload()">Reload</button></div></div>`;
  }

  // ─── Public API ────────────────────────────────────────────────────────────
  return { init, navigate, showToast, t };

})();

window.App = App;

// Global function called directly from topic card buttons
window._startQuiz = function(topicName, category, difficulty) {
  console.log('[QuizCraft] _startQuiz called:', topicName, category, difficulty);

  // Store pending topic
  window._pendingTopicData = { name: topicName, category: category, difficulty: difficulty || 'medium' };

  // Check profile
  const profile = Storage.UserProfile.get();
  if (!profile || !profile.name || profile.name.trim() === '') {
    console.log('[QuizCraft] No profile — going to setup');
    window.location.hash = 'profile-setup';
    return;
  }

  // Show difficulty modal directly
  _showQuizModal(topicName, category, difficulty || 'medium');
};

// Global modal function
window._showQuizModal = function(name, category, defaultDiff) {
  document.getElementById('_quizStartModal')?.remove();

  const lang = Storage.Language.get();
  let selLang = lang;
  let selDiff = defaultDiff || 'medium';

  const diffColors = { easy:'#22c55e', medium:'#f59e0b', hard:'#ef4444' };

  const wrap = document.createElement('div');
  wrap.id = '_quizStartModal';

  // Build HTML using concatenation to avoid template literal conflicts
  var html = '<div class="modal fade" id="_qsmInner" tabindex="-1">'
    + '<div class="modal-dialog modal-dialog-centered">'
    + '<div class="modal-content" style="background:#13131f;border:1px solid rgba(99,102,241,0.4);border-radius:16px;color:#f1f5f9">'
    + '<div class="modal-header border-0 pb-0">'
    + '<h5 class="modal-title">' + name + '</h5>'
    + '<button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>'
    + '</div>'
    + '<div class="modal-body">'
    + '<p class="text-muted small mb-3">Select language and difficulty</p>'
    + '<div class="mb-3"><div class="d-flex gap-2">'
    + '<button class="btn btn-sm flex-fill ' + (lang==='en'?'btn-primary':'btn-outline-secondary') + '" data-qsm-lang="en">\uD83C\uDDEC\uD83C\uDDE7 English</button>'
    + '<button class="btn btn-sm flex-fill ' + (lang==='hi'?'btn-primary':'btn-outline-secondary') + '" data-qsm-lang="hi">\uD83C\uDDEE\uD83C\uDDF3 Hindi</button>'
    + '<button class="btn btn-sm flex-fill ' + (lang==='te'?'btn-primary':'btn-outline-secondary') + '" data-qsm-lang="te">\uD83C\uDFF3\uFE0F Telugu</button>'
    + '</div></div>'
    + '<div class="row g-2 mb-3">'
    + ['easy','medium','hard'].map(function(d) {
        var icons = {easy:'😊', medium:'🤔', hard:'😤'};
        var labels = {easy:'Easy', medium:'Medium', hard:'Hard'};
        var c = diffColors[d];
        var active = d === defaultDiff;
        return '<div class="col-4">'
          + '<button class="btn w-100 py-3" data-qsm-diff="' + d + '"'
          + ' style="border:1px solid ' + c + '44;background:' + (active ? c+'33' : 'transparent') + ';color:' + c + '">'
          + '<div style="font-size:1.5rem">' + icons[d] + '</div>'
          + '<div style="font-size:0.8rem;font-weight:600">' + labels[d] + '</div>'
          + '</button></div>';
      }).join('')
    + '</div>'
    + '</div>'
    + '<div class="modal-footer border-0 pt-0">'
    + '<button class="btn btn-primary w-100 py-2" id="_qsmStart">\uD83D\uDE80 Start Quiz</button>'
    + '</div>'
    + '</div></div></div>';

  wrap.innerHTML = html;
  document.body.appendChild(wrap);

  var modalEl = wrap.querySelector('#_qsmInner');
  var bsModal = new bootstrap.Modal(modalEl);

  wrap.querySelectorAll('[data-qsm-lang]').forEach(function(btn) {
    btn.addEventListener('click', function() {
      selLang = btn.dataset.qsmLang;
      Storage.Language.set(selLang);
      wrap.querySelectorAll('[data-qsm-lang]').forEach(function(b) {
        b.className = 'btn btn-sm flex-fill ' + (b.dataset.qsmLang === selLang ? 'btn-primary' : 'btn-outline-secondary');
      });
    });
  });

  wrap.querySelectorAll('[data-qsm-diff]').forEach(function(btn) {
    btn.addEventListener('click', function() {
      selDiff = btn.dataset.qsmDiff;
      wrap.querySelectorAll('[data-qsm-diff]').forEach(function(b) {
        b.style.background = b.dataset.qsmDiff === selDiff
          ? diffColors[selDiff] + '33' : 'transparent';
      });
    });
  });

  wrap.querySelector('#_qsmStart').addEventListener('click', function() {
    bsModal.hide();
    window._pendingTopicData = { name: name, category: category, difficulty: selDiff };
    Storage.Language.set(selLang);
    setTimeout(function() { window.location.hash = 'quiz'; }, 300);
  });

  modalEl.addEventListener('hidden.bs.modal', function() { wrap.remove(); });
  bsModal.show();
};


window.addEventListener('DOMContentLoaded', () => App.init());
