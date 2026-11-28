// The text of the service worker. Adapted from x-habit packages/app/build/service-worker-source.ts.
//
// - One cache for the app shell of one build. The build id is in the cache name.
// - Cache first: the device starts the app when the hub is off.
// - A page load of the app gets the cached index.html.
// - No skipWaiting on install. An open page keeps the files of its own build.
// - The new build waits until the user taps the update button. The page then sends "skip-waiting".
// - activate removes the caches of older builds.
//
// The items are not in this cache. They are in IndexedDB.

export const CACHE_PREFIX = 'x-starter-shell-'

export function serviceWorkerSource(buildId: string, files: string[]): string {
  return `// x-starter service worker. Build ${buildId}.
const PREFIX = ${JSON.stringify(CACHE_PREFIX)}
const CACHE = PREFIX + ${JSON.stringify(buildId)}
const FILES = ${JSON.stringify(files)}
const FILE_SET = new Set(FILES)
const PAGES = ["/", "/index.html"]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: "reload" })))),
  )
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const request = event.request
  if (request.method !== "GET") return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  const path = url.pathname
  if (request.mode === "navigate" && PAGES.includes(path)) {
    event.respondWith(caches.open(CACHE).then((cache) => cache.match("/index.html")).then((hit) => hit || fetch(request)))
    return
  }
  if (FILE_SET.has(path)) {
    event.respondWith(caches.open(CACHE).then((cache) => cache.match(path)).then((hit) => hit || fetch(request)))
  }
})

// The update button sends this after a tap. The page reloads when the new worker takes over.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "skip-waiting") self.skipWaiting()
})
`
}
