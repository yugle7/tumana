importScripts("data.js"); // отсюда DECK

const APP_PREFIX = "tumana_";
const VERSION = "1.0.2";
const CACHE_NAME = APP_PREFIX + VERSION;
const CARDS_NAME = `${APP_PREFIX}cards_${DECK}`; // карты отдельно: новая версия приложения их не стирает

const URLS = [
    "./",
    "style.css",
    "data.js",
    "decks.js",
    "qr.js",
    "game.js",
    "script.js",
    "sprite.svg",
    "icon.svg",
    "back.svg",
    "players.jpg",
    "manifest.webmanifest"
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
        await Promise.all(names.filter(q => q.startsWith(APP_PREFIX) && ![CACHE_NAME, CARDS_NAME].includes(q)).map(q => caches.delete(q)));
        await self.clients.claim();
    })());
});

// Сначала сеть, без сети — кеш. Сохранённая картинка сразу из кеша, в сеть за ней больше не ходим.
// Ходы игры (POST) идут мимо
self.addEventListener("fetch", e => {
    const {method, url} = e.request;
    if (method !== "GET" || !url.startsWith(self.registration.scope)) return;

    e.respondWith((async () => {
        const cache = await caches.open(/\/cards\/\d+\.jpg$/.test(url) ? CARDS_NAME : CACHE_NAME);
        const saved = await cache.match(e.request);
        if (saved && url.endsWith(".jpg")) return saved;

        try {
            const response = await fetch(e.request, {cache: "no-cache"});
            if (response.ok) e.waitUntil(cache.put(e.request, response.clone())); // сохраняется, пока страница уже показывает
            return response;
        } catch {
            return saved || Response.error();
        }
    })());
});
