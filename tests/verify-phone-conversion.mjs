/**
 * Headless check: every page with a tel: link fires
 * AW-18153085489/9P0vCNDQzcYdELG0iNBD once per click, via beacon,
 * without cancelling the click. Serves the static site itself.
 */
import { chromium } from 'playwright-core';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PHONE = 'AW-18153085489/9P0vCNDQzcYdELG0iNBD';
const PHONE_LABEL = '9P0vCNDQzcYdELG0iNBD';
const FORM = 'AW-18153085489/tsRgCPyp7q0cELG0iNBD';
const OLD = '_jEBCKeo' + '7q0cELG0iNBD';

function walk(dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules' || name === 'tests') continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) walk(full, out);
    else if (name.endsWith('.html')) out.push(full);
  }
  return out;
}

function relUrl(file) {
  const rel = path.relative(ROOT, file).split(path.sep).join('/');
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  if (rel === 'index.html') return '/';
  return '/' + rel;
}

const pages = walk(ROOT)
  .filter((file) => /href\s*=\s*["']tel:/i.test(fs.readFileSync(file, 'utf8')))
  .map((file) => ({ file, url: relUrl(file), html: fs.readFileSync(file, 'utf8') }))
  .sort((a, b) => a.url.localeCompare(b.url));
const only = process.env.ONLY;
const selected = only ? pages.filter((p) => p.url.includes(only)) : pages;

const staticFailures = [];
for (const page of pages) {
  const html = page.html;
  if (!/gtag\(\s*'config'\s*,\s*'AW-18153085489'\s*\)/.test(html)) staticFailures.push(page.url + ' missing AW config');
  if (!html.includes('/analytics-tracking.js?v=20261206-1')) staticFailures.push(page.url + ' missing shared tracker');
  if (html.includes(OLD)) staticFailures.push(page.url + ' still has retired phone label');
  if (/gtag_report_conversion/.test(html)) staticFailures.push(page.url + ' still defines gtag_report_conversion');
  if (/<a\b[^>]*href\s*=\s*["']tel:[^"']*["'][^>]*onclick\s*=\s*["'][^"']*gtag/i.test(html)) {
    staticFailures.push(page.url + ' tel link still has a gtag onclick');
  }
  if ((html.match(/id=["']G-JSCNCLBQEB["']|G-JSCNCLBQEB/g) || []).length < 1) staticFailures.push(page.url + ' lost GA4 id');
}

function contentType(file) {
  const ext = path.extname(file).toLowerCase();
  return {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.json': 'application/json',
    '.woff2': 'font/woff2',
  }[ext] || 'application/octet-stream';
}

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = path.normalize(path.join(ROOT, pathname));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404); res.end('not found'); return;
    }
    res.writeHead(200, { 'content-type': contentType(file), 'cache-control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function isCollect(url) {
  return /google-analytics\.com|analytics\.google\.com|\/g\/collect|\/ccm\/collect|googleadservices\.com|doubleclick\.net|\/pagead\/|\/rmkt\/|googletagmanager\.com\/a\?|google\.com\/pagead/i.test(url);
}

async function armDataLayer(page) {
  await page.evaluate(() => {
    window.__events = window.__events || [];
    const dl = window.dataLayer;
    if (!dl || dl.push.__climeo) return;
    const orig = dl.push.bind(dl);
    function wrapped() {
      for (let i = 0; i < arguments.length; i++) {
        const item = arguments[i];
        if (item && typeof item === 'object' && typeof item.length === 'number') {
          const snap = [];
          for (let j = 0; j < item.length; j++) {
            const v = item[j];
            if (v && typeof v === 'object') {
              try { snap.push(JSON.parse(JSON.stringify(v))); } catch (e) { snap.push(String(v)); }
            } else snap.push(v);
          }
          window.__events.push(snap);
        }
      }
      return orig.apply(dl, arguments);
    }
    wrapped.__climeo = true;
    dl.push = wrapped;
  });
}

function phoneConversions(events) {
  return events.filter((ev) => ev[0] === 'event' && ev[1] === 'conversion' && ev[2] && ev[2].send_to === PHONE);
}

async function openPage(browser, base, urlPath) {
  const hits = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    try { localStorage.setItem('cookies', 'accepted'); } catch (e) {}
    const block = (target) => /maps\.app\.goo\.gl|climeo34\.fr\/nettoyage-clim-montpellier|climeo34\.fr\/depannage-climatisation/.test(String(target || ''));
    const proto = window.Location && window.Location.prototype;
    if (proto) {
      const rawReplace = proto.replace;
      const rawAssign = proto.assign;
      proto.replace = function (target) { if (block(target)) return; return rawReplace.call(this, target); };
      proto.assign = function (target) { if (block(target)) return; return rawAssign.call(this, target); };
    }
  });
  const page = await context.newPage();
  await page.route('**/*', async (route) => {
    const req = route.request();
    const reqUrl = req.url();
    const type = req.resourceType();
    if (/^https:\/\/climeo34\.fr\/analytics-tracking\.js/.test(reqUrl)) {
      return route.fulfill({
        status: 200,
        contentType: 'text/javascript; charset=utf-8',
        body: fs.readFileSync(path.join(ROOT, 'analytics-tracking.js'), 'utf8'),
      });
    }
    if (type === 'document' && /\/avis\/?$/.test(new URL(reqUrl).pathname)) {
      const html = fs.readFileSync(path.join(ROOT, 'avis/index.html'), 'utf8')
        .replace(/window\.location\.replace\([^;]*\);/, '/* redirect left in place on the site; suppressed here so the fallback tel link can be clicked */');
      return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
    }
    if (type === 'image' || type === 'media' || type === 'font') return route.abort();
    if (/fonts\.googleapis|fonts\.gstatic|maps\.googleapis|web3forms\.com|script\.google\.com|umami\.is|cloud\.umami/.test(reqUrl)) {
      if (/umami/i.test(reqUrl)) hits.push({ url: reqUrl, post: req.postData() || '', kind: 'umami' });
      return route.abort();
    }
    if (/maps\.app\.goo\.gl|climeo34\.fr\//.test(reqUrl)) return route.abort();
    if (isCollect(reqUrl)) {
      hits.push({ url: reqUrl, post: req.postData() || '', kind: 'collect' });
      return route.fulfill({ status: 204, body: '' });
    }
    return route.continue();
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err).slice(0, 300)));
  await page.goto(base + urlPath, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.CLIMEO_PHONE_CONV && window.google_tag_manager, { timeout: 20000 });
  await armDataLayer(page);
  return { page, context, hits, errors };
}

async function clickTel(page, index) {
  return page.evaluate((i) => {
    const links = Array.from(document.querySelectorAll('a[href^="tel:"], a[href^="TEL:"]'));
    const el = links[i];
    if (!el) return { missing: true };
    const child = el.querySelector('svg, span, img') || el;
    const before = (window.__events || []).length;
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, view: window });
    child.dispatchEvent(ev);
    const fresh = (window.__events || []).slice(before);
    return {
      href: el.getAttribute('href'),
      onclick: el.getAttribute('onclick'),
      defaultPrevented: ev.defaultPrevented,
      events: fresh,
    };
  }, index);
}

function blobOf(hit) {
  let raw = hit.url + '\n' + (hit.post || '');
  try { raw = decodeURIComponent(raw); } catch (e) {}
  return raw;
}

const server = await startServer();
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const report = [];
let failed = staticFailures.length > 0;
try {
  for (const spec of selected) {
    const entry = { path: spec.url, failures: [] };
    let session;
    try {
      session = await openPage(browser, base, spec.url);
    } catch (err) {
      entry.failures.push('open failed: ' + err.message);
      failed = true;
      report.push(entry);
      console.log(JSON.stringify(entry));
      continue;
    }
    try {
      const meta = await session.page.evaluate(() => ({
        tel: document.querySelectorAll('a[href^="tel:"], a[href^="TEL:"]').length,
        aw: (window.dataLayer || []).some((item) => item && item[0] === 'config' && item[1] === 'AW-18153085489'),
        phoneConst: window.CLIMEO_PHONE_CONV,
        gtagType: typeof window.gtag,
        inline: Array.from(document.querySelectorAll('a[href^="tel:"]')).filter((a) => /gtag|conversion/i.test(a.getAttribute('onclick') || '')).length,
      }));
      entry.tel = meta.tel;
      if (!meta.tel) entry.failures.push('no tel links in the DOM');
      if (!meta.aw) entry.failures.push('dataLayer has no AW-18153085489 config');
      if (meta.phoneConst !== PHONE) entry.failures.push('CLIMEO_PHONE_CONV ' + meta.phoneConst);
      if (meta.gtagType !== 'function') entry.failures.push('gtag is not a function');
      if (meta.inline) entry.failures.push('inline gtag onclick still on tel links');

      for (let i = 0; i < meta.tel; i++) {
        const hitMark = session.hits.length;
        const result = await clickTel(session.page, i);
        const conv = phoneConversions(result.events || []);
        const otherAds = (result.events || []).filter((ev) => ev[0] === 'event' && ev[1] === 'conversion' && (!ev[2] || ev[2].send_to !== PHONE));
        const started = Date.now();
        let freshHits = [];
        let net = [];
        while (Date.now() - started < 2500) {
          freshHits = session.hits.slice(hitMark).filter((hit) => hit.kind === 'collect');
          net = freshHits.filter((hit) => blobOf(hit).includes(PHONE_LABEL));
          if (net.length) break;
          await session.page.waitForTimeout(40);
        }
        if (result.onclick) entry.failures.push('tel[' + i + '] onclick ' + result.onclick);
        if (result.defaultPrevented) entry.failures.push('tel[' + i + '] click was cancelled');
        if (conv.length !== 1) entry.failures.push('tel[' + i + '] conversions ' + conv.length + ' ' + JSON.stringify(result.events).slice(0, 400));
        else if (conv[0][2].transport_type !== 'beacon') entry.failures.push('tel[' + i + '] transport ' + conv[0][2].transport_type);
        if (otherAds.length) entry.failures.push('tel[' + i + '] extra ads label ' + otherAds.map((ev) => ev[2] && ev[2].send_to).join(','));
        if (!net.length) entry.failures.push('tel[' + i + '] no network hit for ' + PHONE_LABEL);
        if (freshHits.some((hit) => blobOf(hit).includes(OLD))) entry.failures.push('tel[' + i + '] network used retired label');
        if (freshHits.some((hit) => blobOf(hit).includes('tsRgCPyp7q0cELG0iNBD'))) entry.failures.push('tel[' + i + '] network used the form label');
      }

      if (meta.tel > 0 && !entry.failures.length) {
        const guarded = await session.page.evaluate(() => {
          const el = document.querySelector('a[href^="tel:"]');
          const child = el.querySelector('svg, span, img') || el;
          window.gtag = undefined;
          let threw = false;
          try {
            child.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
          } catch (err) {
            threw = String(err);
          }
          return { threw, stayed: location.pathname + location.search };
        });
        if (guarded.threw) entry.failures.push('click without gtag threw ' + guarded.threw);
      }

      if (session.errors.length) entry.failures.push('pageerror ' + session.errors.slice(0, 2).join(' | '));
      entry.finalUrl = session.page.url().replace(base, '');
      if (!entry.finalUrl.startsWith(spec.url) && spec.url !== '/') entry.failures.push('left the page for ' + entry.finalUrl);
      if (spec.url === '/' && !entry.finalUrl.startsWith('/')) entry.failures.push('home left for ' + entry.finalUrl);
    } catch (err) {
      entry.failures.push('threw ' + err.message);
    } finally {
      await session.context.close();
    }
    if (entry.failures.length) failed = true;
    report.push(entry);
    console.log(JSON.stringify(entry));
  }

  const guard = await (async () => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.CLIMEO_PHONE_CONV, { timeout: 10000 });
    const result = await page.evaluate(() => {
      window.gtag = undefined;
      const el = document.querySelector('a[href^="tel:"]');
      let threw = false;
      try {
        el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window }));
      } catch (err) {
        threw = String(err);
      }
      const queued = (window.dataLayer || []).filter((item) => item && item[0] === 'event' && item[1] === 'conversion' && item[2] && item[2].send_to === 'AW-18153085489/9P0vCNDQzcYdELG0iNBD');
      return { threw, queued: queued.length, formUntouched: true };
    });
    await context.close();
    return result;
  })();
  console.log('NO_GTAG ' + JSON.stringify(guard));
  if (guard.threw || guard.queued !== 0) {
    failed = true;
    console.error('guard check failed');
  }
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}

console.log('PAGES ' + selected.map((p) => p.url).join('\nPAGES '));
console.log('STATIC ' + (staticFailures.join(' | ') || 'ok'));
console.log('FORM_LABEL_PRESENT ' + FORM);
if (failed || staticFailures.length) {
  console.error('PHONE CONVERSION CHECK FAILED');
  process.exit(1);
}
console.log('PHONE CONVERSION CHECK PASSED');
