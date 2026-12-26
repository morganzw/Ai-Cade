// Adds every app in games/ that is not in games.json yet: tidies its file name,
// takes its screenshot and puts it on a shelf. Also gives any app without a Home button
// one, including apps that were just updated. Safe to run again at any time.
//   node tools/add-app.mjs
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const NEW_SHELF = 'New arrivals';
const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const LIST = join(ROOT, 'games.json');

const slugify = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// One game per line, so the list is easy to edit by hand on a phone.
const format = shelves => '[\n' + shelves.map(s =>
  ` {"title": ${JSON.stringify(s.title)}, "games": [\n` +
  s.games.map(g => '  ' + JSON.stringify(g)).join(',\n') + '\n ]}').join(',\n') + '\n]\n';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

// Apps run in the browser while they are photographed, so hidden files such as .git are never served.
function serve() {
  const server = createServer((req, res) => {
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const file = resolve(ROOT, '.' + path);
      if (!file.startsWith(ROOT + sep) || /(^|[\\/])\./.test(path)) throw new Error('not served');
      const body = readFileSync(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}

async function launch() {
  const require = createRequire(import.meta.url);
  let playwright;
  for (const name of ['playwright-core', 'playwright']) {
    try { playwright = require(name); break; } catch { /* try the next one */ }
  }
  if (!playwright) throw new Error('Playwright is missing. Run: npm install --no-save playwright-core');
  const args = ['--enable-unsafe-swiftshader'];
  try {
    return await playwright.chromium.launch({ channel: 'chrome', args });
  } catch {
    return playwright.chromium.launch({ args });
  }
}

async function readDetails(page, html) {
  return page.evaluate(source => {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    return {
      name: (doc.querySelector('title')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      shelf: (doc.querySelector('meta[name="aicade:shelf"]')?.content ?? '').trim(),
    };
  }, html);
}

async function takeScreenshot(browser, origin, slug) {
  const context = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const page = await context.newPage();
  page.on('dialog', d => d.dismiss().catch(() => {}));
  await page.goto(`${origin}/games/${slug}.html`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForTimeout(3000);
  const big = await page.screenshot({ type: 'png', timeout: 60000 });
  await context.close();

  const shrink = await browser.newPage({ viewport: { width: 400, height: 300 } });
  await shrink.setContent('<style>body{margin:0}img{display:block;width:400px;height:300px}</style>' +
    `<img src="data:image/png;base64,${big.toString('base64')}">`);
  await shrink.locator('img').evaluate(img => img.decode());
  await shrink.screenshot({ path: join(ROOT, 't', `${slug}.jpg`), type: 'jpeg', quality: 80 });
  await shrink.close();
}

// The Home button is one shared file, home.js, that each app loads just before </body>.
function addHomeButtons() {
  if (!existsSync(join(ROOT, 'home.js'))) return;
  for (const name of readdirSync(join(ROOT, 'games')).filter(f => f.endsWith('.html') && !f.startsWith('.'))) {
    const file = join(ROOT, 'games', name);
    const html = readFileSync(file, 'utf8');
    if (/<script[^>]*\ssrc=["']?\.\.\/home\.js/i.test(html)) continue;
    const end = html.toLowerCase().lastIndexOf('</body>');
    const at = end < 0 ? html.length : end;
    const gap = at === 0 || html[at - 1] === '\n' ? '' : '\n';
    writeFileSync(file, `${html.slice(0, at)}${gap}<script src="../home.js"></script>\n${html.slice(at)}`);
    console.log(`Added the Home button to games/${name}.`);
  }
}

const shelves = JSON.parse(readFileSync(LIST, 'utf8'));
const listed = new Set(shelves.flatMap(s => s.games.flatMap(g => g.versions.map(v => v.file))));
const fresh = readdirSync(join(ROOT, 'games'))
  .filter(f => !f.startsWith('.') && /\.html?$/i.test(f) && !(f.endsWith('.html') && listed.has(f.slice(0, -5))))
  .sort();

if (!fresh.length) {
  console.log('Nothing to add: every app in games/ is already in games.json.');
  addHomeButtons();
  process.exit(0);
}

let failed = false;
const server = await serve();
const browser = await launch();
const origin = `http://127.0.0.1:${server.address().port}`;
const reader = await browser.newPage();

for (const original of fresh) {
  try {
    const slug = slugify(original.replace(/\.html?$/i, ''));
    if (!slug) throw new Error('the file name needs at least one letter or number');
    const target = `${slug}.html`;
    if (original !== target) {
      if (listed.has(slug) || existsSync(join(ROOT, 'games', target))) {
        throw new Error(`games/${target} already exists, so give this file a different name`);
      }
      renameSync(join(ROOT, 'games', original), join(ROOT, 'games', target));
    }

    const { name, shelf } = await readDetails(reader, readFileSync(join(ROOT, 'games', target), 'utf8'));
    if (!existsSync(join(ROOT, 't', `${slug}.jpg`))) await takeScreenshot(browser, origin, slug);

    const title = shelf || NEW_SHELF;
    let home = shelves.find(s => s.title.toLowerCase() === title.toLowerCase());
    if (!home) shelves.push(home = { title, games: [] });
    home.games.push({ name: name || slug, versions: [{ file: slug }] });
    listed.add(slug);
    writeFileSync(LIST, format(shelves));
    console.log(`Added "${name || slug}" to ${home.title} (games/${target}).`);
  } catch (error) {
    failed = true;
    console.error(`Could not add games/${original}: ${error.message}`);
  }
}

await browser.close();
server.close();
addHomeButtons(); // after the screenshots, so the button is not in them
if (failed) process.exitCode = 1;
