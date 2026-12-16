// Only cache the public app shell and bundled map data, never login or user requests.
const VERSION = "gzmetro-shell-v2.9.1-2";
const root = self.registration.scope;
const assets = new Map([
    ["", 'id="metro-map"'], ["app.js", "function updateOverview"], ["style.css", ".station-marker"],
    ["data/lines.json", "stationIds"], ["data/stations.json", "lineIds"], ["data/layouts.json", "pathsByLine"],
    ["manifest.webmanifest", "start_url"], ["icon-192.png", null], ["icon-512.png", null]
].map(([file, marker]) => [new URL(file, root).href, marker]));

async function prepare() {
    const entries = await Promise.all([...assets].map(async ([url, marker]) => {
        const response = await fetch(url, {cache:"no-store", redirect:"error"});
        if (!response.ok || response.redirected || (marker
            ? !(await response.clone().text()).includes(marker)
            : !response.headers.get("content-type")?.startsWith("image/png"))) {
            throw new Error("无法缓存地图资源");
        }
        return [url, response];
    }));
    const cache = await caches.open(VERSION);
    await Promise.all(entries.map(([url, response]) => cache.put(url, response)));
}
self.addEventListener("install", event => event.waitUntil(prepare()));
self.addEventListener("activate", event => event.waitUntil((async () => {
    for (const key of await caches.keys()) {
        if (key.startsWith("gzmetro-shell-") && key !== VERSION) await caches.delete(key);
    }
    await self.clients.claim();
})()));

self.addEventListener("fetch", event => {
    const req = event.request;
    if (req.method !== "GET") return;
    const url = new URL(req.url);
    url.hash = "";
    const key = url.href === new URL("index.html", root).href ? root : url.href;
    if (!assets.has(key)) return;
    event.respondWith(fetch(req).catch(async error => {
        const cached = await (await caches.open(VERSION)).match(key);
        if (!cached) throw error;
        return cached;
    }));
});
