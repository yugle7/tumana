importScripts("data.js"); // отсюда puzzles: картинки задачек нужны без сети

const APP_PREFIX = "tumana_";
const VERSION = "1.0.0";
const CACHE_NAME = APP_PREFIX + VERSION;

const URLS = [
    "./",
    "style.css",
    "data.js",
    "qr.js",
    "game.js",
    "script.js",
    "sprite.svg",
    "icon.svg",
    "manifest.webmanifest",
    ...new Set(puzzles.flatMap(q => q.cards.map(card => `cards/${card}.jpg`)))
];

self.addEventListener("install", e => {
    self.skipWaiting();
    e.waitUntil(caches.open(CACHE_NAME).then(cache =>
        cache.addAll(URLS.map(url => new Request(url, {cache: "reload"})))
    ));
});

self.addEventListener("activate", e => {
    e.waitUntil((async () => {
        const names = await caches.keys();
        await Promise.all(names.filter(q => q.startsWith(APP_PREFIX) && q !== CACHE_NAME).map(q => caches.delete(q)));
        await self.clients.claim();
    })());
});

// Сначала сеть, без сети — кеш. Ходы игры (POST) идут мимо
self.addEventListener("fetch", e => {
    if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;

    e.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
            const response = await fetch(e.request, {cache: "no-cache"});
            if (response.ok) e.waitUntil(cache.put(e.request, response.clone()));
            return response;
        } catch {
            return await cache.match(e.request) || Response.error();
        }
    })());
});
