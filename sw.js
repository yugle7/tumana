importScripts("data.js"); // отсюда DECK

const APP_PREFIX = "tumana_";
const VERSION = "1.0.1"; // при выкладке сайта сюда подставляется номер коммита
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
    "players.webp",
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

// Всё открывается сразу из кеша. Свежий код при этом скачивается на следующий раз, а за картами в сеть больше не ходим.
// У себя на компьютере сначала сеть, чтобы правки были видны сразу. Ходы игры (POST) идут мимо
self.addEventListener("fetch", e => {
    const {method, url} = e.request;
    if (method !== "GET" || !url.startsWith(self.registration.scope)) return;

    e.respondWith((async () => {
        const isCard = /\/cards\/(small\/)?\d+\.jpg$/.test(url);
        const cache = await caches.open(isCard ? CARDS_NAME : CACHE_NAME);
        const saved = await cache.match(e.request);
        if (saved && isCard) return saved;

        const fresh = fetch(e.request, {cache: "no-cache"}).then(response => {
            if (response.ok) e.waitUntil(cache.put(e.request, response.clone())); // сохраняется, пока страница уже показывает
            return response;
        }).catch(() => saved || Response.error());

        if (!saved || VERSION === "dev") return fresh;
        e.waitUntil(fresh);
        return saved;
    })());
});
