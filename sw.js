importScripts("data.js"); // отсюда puzzles, FACES и DECK

const APP_PREFIX = "tumana_";
const VERSION = "1.0.0";
const CACHE_NAME = `${APP_PREFIX}${VERSION}_${DECK}`; // у новой колоды картинки другие, а имена те же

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
    ...[...Array(FACES)].map((_, i) => `players/${i + 1}.svg`),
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

// Сначала сеть, без сети — кеш. А картинки сразу из кеша, свежие скачиваются на следующий раз.
// Ходы игры (POST) идут мимо
self.addEventListener("fetch", e => {
    if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;

    e.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        const saved = await cache.match(e.request);
        const fresh = fetch(e.request, {cache: "no-cache"}).then(async response => {
            if (response.ok) await cache.put(e.request, response.clone());
            return response;
        }).catch(() => saved || Response.error());

        if (!saved || !/\/(cards|players)\//.test(e.request.url)) return fresh;
        e.waitUntil(fresh);
        return saved;
    })());
});
