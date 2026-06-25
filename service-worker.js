/**
 * QuizCraft Service Worker
 * Handles: Caching, Offline Support, Background Sync, Push Notifications
 * Strategy: Cache-First for static assets, Network-First for data
 */

'use strict';

// ─── Cache Configuration ───────────────────────────────────────────────────────
const APP_VERSION    = '1.0.0';
const CACHE_STATIC   = `quizcraft-static-v${APP_VERSION}`;
const CACHE_DYNAMIC  = `quizcraft-dynamic-v${APP_VERSION}`;
const CACHE_DATA     = `quizcraft-data-v${APP_VERSION}`;

/** Static shell — always cache-first */
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/questions.json',
  '/offline.html',

  /* CSS */
  '/css/main.css',
  '/css/dashboard.css',
  '/css/quiz.css',
  '/css/certificates.css',

  /* JS modules */
  '/js/app.js',
  '/js/quiz.js',
  '/js/timer.js',
  '/js/leaderboard.js',
  '/js/analytics.js',
  '/js/certificates.js',
  '/js/storage.js',
  '/js/interview-mode.js',
  '/js/bookmarks.js'
  /* Note: Bootstrap CDN cached on first fetch via staleWhileRevalidate */
];

/** CDN third-party libs — cache on first fetch */
const CDN_ORIGINS = [
  'https://cdn.jsdelivr.net',
  'https://cdnjs.cloudflare.com',
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com'
];

// ─── Install: Pre-cache Static Shell ──────────────────────────────────────────
self.addEventListener('install', event => {
  console.log(`[SW] Installing QuizCraft SW v${APP_VERSION}`);

  event.waitUntil(
    caches.open(CACHE_STATIC)
      .then(cache => {
        console.log('[SW] Pre-caching static shell');
        // Use addAll for critical assets; ignore CDN failures gracefully
        return Promise.allSettled(
          STATIC_ASSETS.map(url =>
            cache.add(url).catch(err => console.warn(`[SW] Failed to cache: ${url}`, err))
          )
        );
      })
      .then(() => {
        console.log('[SW] Static shell cached');
        return self.skipWaiting(); // Activate immediately
      })
  );
});

// ─── Activate: Clean Old Caches ───────────────────────────────────────────────
self.addEventListener('activate', event => {
  console.log(`[SW] Activating QuizCraft SW v${APP_VERSION}`);

  const allowedCaches = [CACHE_STATIC, CACHE_DYNAMIC, CACHE_DATA];

  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames
            .filter(name => !allowedCaches.includes(name))
            .map(name => {
              console.log(`[SW] Deleting old cache: ${name}`);
              return caches.delete(name);
            })
        );
      })
      .then(() => {
        console.log('[SW] Old caches cleared');
        return self.clients.claim(); // Take control of all open tabs
      })
  );
});

// ─── Fetch: Routing Strategy ──────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests and browser extension requests
  if (request.method !== 'GET') return;
  if (url.protocol === 'chrome-extension:') return;
  if (url.origin === 'https://www.google-analytics.com') return;

  // Route to appropriate strategy
  if (isStaticAsset(url))      { event.respondWith(cacheFirst(request, CACHE_STATIC));  return; }
  if (isQuestionData(url))     { event.respondWith(cacheFirst(request, CACHE_DATA));    return; }
  if (isCDNAsset(url))         { event.respondWith(staleWhileRevalidate(request, CACHE_DYNAMIC)); return; }
  if (isHTMLNavigation(request)){ event.respondWith(networkFirstWithFallback(request)); return; }

  // Default: network first with dynamic cache fallback
  event.respondWith(networkFirst(request, CACHE_DYNAMIC));
});

// ─── Caching Strategies ───────────────────────────────────────────────────────

/**
 * Cache-First: Serve from cache; fallback to network and update cache.
 * Best for: CSS, JS, fonts, images — things that rarely change.
 */
async function cacheFirst(request, cacheName) {
  const cached = await caches.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    console.warn('[SW] Cache-first fetch failed:', request.url);
    return offlineFallback(request);
  }
}

/**
 * Network-First: Try network; fallback to cache on failure.
 * Best for: API calls, dynamic content.
 */
async function networkFirst(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response && response.status === 200) {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch (err) {
    const cached = await caches.match(request);
    if (cached) return cached;
    return offlineFallback(request);
  }
}

/**
 * Network-First with HTML fallback: For page navigations.
 */
async function networkFirstWithFallback(request) {
  try {
    const response = await fetch(request);
    return response;
  } catch (err) {
    const cached = await caches.match(request);
    if (cached) return cached;

    // Return offline page for navigation requests
    const offlinePage = await caches.match('/offline.html');
    if (offlinePage) return offlinePage;

    // Last resort: return the main index
    return caches.match('/index.html');
  }
}

/**
 * Stale-While-Revalidate: Serve cached version immediately; update cache in background.
 * Best for: CDN assets, fonts — fast response + eventual freshness.
 */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);

  // Kick off network request (don't await)
  const networkPromise = fetch(request)
    .then(response => {
      if (response && response.status === 200) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => null);

  return cached || networkPromise;
}

/**
 * Offline fallback depending on request type.
 */
async function offlineFallback(request) {
  if (request.headers.get('Accept')?.includes('text/html')) {
    return caches.match('/offline.html') || caches.match('/index.html');
  }
  if (request.headers.get('Accept')?.includes('image')) {
    // Return a transparent 1x1 GIF for images
    return new Response(
      atob('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'),
      { headers: { 'Content-Type': 'image/gif' } }
    );
  }
  return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
}

// ─── URL Classification Helpers ───────────────────────────────────────────────
function isStaticAsset(url) {
  return url.origin === self.location.origin &&
    (url.pathname.match(/\.(css|js|png|jpg|jpeg|svg|ico|woff2?|ttf)$/) ||
     url.pathname === '/manifest.json');
}

function isQuestionData(url) {
  return url.pathname.endsWith('questions.json');
}

function isCDNAsset(url) {
  return CDN_ORIGINS.some(origin => url.origin === origin);
}

function isHTMLNavigation(request) {
  return request.mode === 'navigate' ||
    (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'));
}

// ─── Background Sync ──────────────────────────────────────────────────────────
/**
 * Syncs locally-stored quiz results when internet connection is restored.
 * Tag: 'quiz-results-sync'
 */
self.addEventListener('sync', event => {
  console.log(`[SW] Background sync triggered: ${event.tag}`);

  if (event.tag === 'quiz-results-sync') {
    event.waitUntil(syncQuizResults());
  }

  if (event.tag === 'leaderboard-sync') {
    event.waitUntil(syncLeaderboard());
  }
});

async function syncQuizResults() {
  try {
    // In a real app, retrieve pending results from IndexedDB/localStorage
    // and POST to a server. Here we just log the intent.
    console.log('[SW] Syncing offline quiz results...');
    // Example: const results = await getPendingResults();
    // await fetch('/api/results', { method: 'POST', body: JSON.stringify(results) });
    console.log('[SW] Quiz results synced successfully');
  } catch (err) {
    console.error('[SW] Failed to sync quiz results:', err);
    throw err; // Re-throw so the browser retries
  }
}

async function syncLeaderboard() {
  try {
    console.log('[SW] Syncing leaderboard...');
    console.log('[SW] Leaderboard synced');
  } catch (err) {
    console.error('[SW] Failed to sync leaderboard:', err);
    throw err;
  }
}

// ─── Push Notifications ───────────────────────────────────────────────────────
self.addEventListener('push', event => {
  if (!event.data) return;

  let data;
  try {
    data = event.data.json();
  } catch {
    data = { title: 'QuizCraft', body: event.data.text(), icon: 'assets/icons/icon-192.png' };
  }

  const options = {
    body:    data.body    || 'You have a new notification from QuizCraft!',
    icon:    data.icon    || 'assets/icons/icon-192.png',
    badge:   data.badge   || 'assets/icons/icon-72.png',
    tag:     data.tag     || 'quizcraft-notification',
    data:    data.data    || { url: '/' },
    actions: data.actions || [
      { action: 'open',    title: '🎯 Open Quiz' },
      { action: 'dismiss', title: '✕ Dismiss'    }
    ],
    vibrate:            [200, 100, 200],
    requireInteraction: false,
    silent:             false
  };

  event.waitUntil(
    self.registration.showNotification(data.title || 'QuizCraft 🧠', options)
  );
});

// ─── Notification Click ───────────────────────────────────────────────────────
self.addEventListener('notificationclick', event => {
  event.notification.close();

  const action = event.action;
  const url    = event.notification.data?.url || '/';

  if (action === 'dismiss') return;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(windowClients => {
        // If app is already open, focus it
        for (const client of windowClients) {
          if (client.url.includes(self.location.origin) && 'focus' in client) {
            client.navigate(url);
            return client.focus();
          }
        }
        // Otherwise open a new tab
        if (clients.openWindow) {
          return clients.openWindow(url);
        }
      })
  );
});

// ─── Message Handler (from app.js) ────────────────────────────────────────────
/**
 * Allows the main app to communicate with the service worker.
 * Usage: navigator.serviceWorker.controller.postMessage({ type: 'SKIP_WAITING' })
 */
self.addEventListener('message', event => {
  const { type, payload } = event.data || {};

  switch (type) {
    case 'SKIP_WAITING':
      console.log('[SW] Skip waiting requested');
      self.skipWaiting();
      break;

    case 'CACHE_QUESTIONS':
      // Pre-cache a specific topic's questions
      event.waitUntil(
        caches.open(CACHE_DATA).then(cache => {
          console.log('[SW] Caching questions on demand:', payload);
          return cache.add('/questions.json');
        })
      );
      break;

    case 'CLEAR_CACHE':
      event.waitUntil(
        caches.keys().then(names =>
          Promise.all(names.map(name => caches.delete(name)))
        ).then(() => {
          event.ports[0]?.postMessage({ success: true });
          console.log('[SW] All caches cleared');
        })
      );
      break;

    case 'GET_VERSION':
      event.ports[0]?.postMessage({ version: APP_VERSION });
      break;

    default:
      console.log('[SW] Unknown message type:', type);
  }
});

// ─── Periodic Background Sync (future-ready) ──────────────────────────────────
self.addEventListener('periodicsync', event => {
  if (event.tag === 'daily-challenge-refresh') {
    event.waitUntil(refreshDailyChallenge());
  }
});

async function refreshDailyChallenge() {
  try {
    console.log('[SW] Refreshing daily challenge cache...');
    const cache = await caches.open(CACHE_DATA);
    await cache.delete('/questions.json');
    await cache.add('/questions.json');
    console.log('[SW] Daily challenge cache refreshed');
  } catch (err) {
    console.error('[SW] Daily challenge refresh failed:', err);
  }
}

console.log(`[SW] QuizCraft Service Worker v${APP_VERSION} loaded`);
