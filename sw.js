// Offline support for AI-CADE.
//
// There is no version number to bump and no file list to edit:
// - While online, pages, scripts and the game list always come from the server first,
//   so an updated game shows up the next time it is opened. The saved copy is only
//   used when the network fails or is slower than NETWORK_WAIT_MS.
// - Each time the home page opens, every game in the list is saved again, along with
//   its thumbnail and the scripts, styles and web fonts its HTML asks for.
//
// All paths are relative to this file, so it works under /Ai-Cade/ or anywhere else.

const CACHE = 'ai-cade-v1'; // Only change this if the way things are stored changes.
const NETWORK_WAIT_MS = 3000;
const HOME = new URL('./', self.location).href;
const FONT_CSS_HOST = 'fonts.googleapis.com';

const inSite = url => url.href.startsWith(HOME);
const openCache = () => caches.open(CACHE);

// One saved copy per file: ignore ?query and #hash, and treat index.html as the home page.
function keyFor(url) {
  const u = new URL(url);
  if (!inSite(u)) return u.href;
  u.search = u.hash = '';
  return u.href === HOME + 'index.html' ? HOME : u.href;
}

const saved = async url => (await openCache()).match(keyFor(url), { ignoreVary: true });

// Fetch a site file, checking with the server rather than trusting the browser's own cache.
async function fetchAndSave(request) {
  const url = request.url || request;
  const res = await fetch(request, { cache: 'no-cache' });
  if (res.status === 200) await (await openCache()).put(keyFor(url), res.clone());
  else if (res.status === 404 || res.status === 410) await (await openCache()).delete(keyFor(url));
  return res;
}

/* ---------- Answering requests ---------- */

async function networkFirst(event) {
  const network = fetchAndSave(event.request);
  event.waitUntil(network.catch(() => {})); // A slow reply still updates the saved copy.
  const copy = await saved(event.request.url);
  if (!copy) return network;
  const slow = new Promise(resolve => setTimeout(resolve, NETWORK_WAIT_MS));
  const res = await Promise.race([network, slow]).catch(() => null);
  return res && res.status < 500 ? res : copy;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (inSite(url)) {
    // Pictures come from the saved copy at once; opening the home page refreshes them.
    event.respondWith(request.destination === 'image'
      ? saved(url).then(copy => copy || fetchAndSave(request))
      : networkFirst(event));
  } else if (['script', 'style', 'font'].includes(request.destination)) {
    event.respondWith(saved(url).then(copy => copy || fetch(request)));
  }
});

/* ---------- Saving everything ---------- */

// Files on other sites (fonts, CDN scripts) have versioned addresses, so save them once.
async function saveExternal(url) {
  const copy = await saved(url);
  if (copy) return copy;
  const res = await fetch(url, { mode: 'cors', credentials: 'omit' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await (await openCache()).put(url, res.clone());
  return res;
}

// Google splits each font by alphabet. Save only the pieces the page's characters need.
async function saveFonts(cssUrl, html) {
  const css = await (await saveExternal(cssUrl)).text();
  const text = html.replace(/\\u\{?([0-9a-f]{4,6})\}?/gi, (_, hex) => {
    const code = parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
  const codes = [...new Set(text)].map(c => c.codePointAt(0));
  const files = new Set();
  for (const [face] of css.matchAll(/@font-face\s*{[^}]*}/g)) {
    const file = face.match(/url\(["']?([^"')]+)/)?.[1];
    const ranges = [...(face.match(/unicode-range:([^;}]*)/)?.[1] || 'U+0-10FFFF')
      .matchAll(/U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi)]
      .map(([, from, to]) => [parseInt(from, 16), parseInt(to || from, 16)]);
    if (file && codes.some(c => ranges.some(([from, to]) => c >= from && c <= to))) files.add(file);
  }
  await Promise.all([...files].map(saveExternal));
}

// The scripts and stylesheets a page's HTML asks for.
function assetsIn(html, pageUrl) {
  const urls = new Set();
  for (const [tag, name] of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const isLink = name.toLowerCase() === 'link';
    if (isLink && !/\brel=["']?stylesheet/i.test(tag)) continue;
    const ref = tag.match(isLink ? /\shref=["']?([^"'\s>]+)/i : /\ssrc=["']?([^"'\s>]+)/i)?.[1];
    if (ref && !/^data:|\$\{/.test(ref)) urls.add(new URL(ref.replace(/&amp;/g, '&'), pageUrl).href);
  }
  return [...urls];
}

async function saveSiteFile(url) {
  const res = await fetchAndSave(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

async function savePage(url, savedAssets) {
  const html = await (await saveSiteFile(url)).text();
  await Promise.all(assetsIn(html, url).map(asset => {
    const u = new URL(asset);
    // A missing font only changes the lettering, so it doesn't count as a failure.
    if (u.host === FONT_CSS_HOST) return saveFonts(asset, html).catch(() => {});
    if (!savedAssets.has(asset)) savedAssets.set(asset, inSite(u) ? saveSiteFile(asset) : saveExternal(asset));
    return savedAssets.get(asset);
  }));
  return html;
}

// Game file names come from games.json, or from the list inside index.html if there isn't one.
async function gameNames(homeHtml) {
  const res = await fetchAndSave(HOME + 'games.json');
  const names = res.ok
    ? (await res.json()).flatMap(shelf => shelf.games).flatMap(game => game.versions).map(v => v.file)
    : [...homeHtml.matchAll(/\['[^']*','\w+','([\w-]+)'\]/g)].map(m => m[1]);
  return [...new Set(names)];
}

async function saveAll() {
  const savedAssets = new Map();
  const home = await savePage(HOME, savedAssets);
  await Promise.allSettled(['manifest.webmanifest', 'icon.png'].map(f => saveSiteFile(HOME + f)));
  const names = await gameNames(home);
  const queue = [...names];
  let count = 0;
  // A few at a time, so a phone on a weak signal isn't swamped.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let name; (name = queue.shift());) {
      await saveSiteFile(`${HOME}t/${name}.jpg`).catch(() => {});
      try {
        await savePage(`${HOME}games/${name}.html`, savedAssets);
        count++;
      } catch (err) {
        console.warn('Could not save', name, err);
      }
    }
  }));
  return { saved: count, total: names.length };
}

let saving = null;
self.addEventListener('message', event => {
  if (event.data !== 'save-all') return;
  saving ||= saveAll().finally(() => { saving = null; });
  event.waitUntil(saving
    .catch(err => { console.warn('Saving for offline play failed', err); return { saved: 0, total: -1 }; })
    .then(result => event.source?.postMessage({ type: 'save-all-done', ...result })));
});

/* ---------- Setup ---------- */

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(saveSiteFile(HOME));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('ai-cade-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});
