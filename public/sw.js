// Service worker for the installed app. It does one thing: when the server on this computer isn't running, the installed
// window shows a plain "not running" page (offline.html) instead of the browser's error.
//
// It deliberately stores NO pages, NO figures and NO responses. Everything the app shows comes straight from the server every
// time, so nothing of the business is kept in the browser, and signing out can't leave anyone's data behind. Only the offline
// page and its icon are kept.
const CACHE = "d2c-shell-v1";
const OFFLINE_URL = "/offline.html";
const KEEP = [OFFLINE_URL, "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(KEEP))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // A whole-page visit: the page itself, or, when the server is off, the "not running" page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(async () => {
        const page = await caches.match(OFFLINE_URL);
        return page ?? new Response("The D2C Command Center is not running on this computer.", { status: 503, headers: { "Content-Type": "text/plain" } });
      }),
    );
    return;
  }

  // The icon on that page, so it shows with the server off. Everything else (data, scripts, other images, downloads) goes to the network untouched.
  if (request.method === "GET" && KEEP.includes(new URL(request.url).pathname)) {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
  }
});
