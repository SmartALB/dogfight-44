'use strict';

const CACHE_NAME = 'dogfight44-v162';
const ASSETS = [
  './',
  './index.html',
  './privacy.html',
  './wilhelm.mp3',
  './tire-screech.mp3',
  './audio/gear/unlock.mp3',
  './audio/gear/hydraulic.mp3',
  './audio/gear/electric.mp3',
  './audio/gear/pneumatic.mp3',
  './audio/gear/lock.mp3',
  './audio/gear/lock-short.mp3',
  './manifest.webmanifest',
  './three.min.js',
  './css/style.css',
  './css/hangar.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './js/i18n.js',
  './js/specs.js',
  './js/audio.js',
  './js/world.js',
  './js/graphics.js',
  './js/models.js',
  './js/aircraft.js',
  './js/combat.js',
  './js/llm_pilot.js',
  './js/maneuvers.js',
  './js/airfield_ai.js',
  './js/ai.js',
  './js/input.js',
  './js/flight-log.js',
  './js/logbook.js',
  './js/book-sync.js',
  './js/aces.js',
  './js/nostr-vendor.js',
  './js/heritage.js',
  './js/squadrons.js',
  './js/squad-panel.js',
  './js/friends-invite.js',
  './js/pilot-id.js',
  './js/nostr.js',
  './js/nostr-data.js',
  './js/arena-motion.js',
  './js/radio.js',
  './js/ready-room.js',
  './js/arena.js',
  './js/flight.js',
  './js/game.js',
  './js/hud.js',
  './js/killminer.js',
  './js/main.js'
];

// The itch.io archive does not include the Air Attack pages or their assets.
if (!/(^|\.)itch\.(io|zone)$/i.test(self.location.hostname)) {
  ASSETS.push(
    './air-attack/index.html',
    './de/air-attack/index.html',
    './air-attack/history.css',
    './air-attack/directory.js',
    './screenshots/duel-telemetry.webp'
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Network-first for same-origin requests so updates go live immediately,
// falling back to cache when offline.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || caches.match('./index.html')))
  );
});
