/**
 * Vérifie la capture first-touch et l'injection Web3Forms
 * (formulaire classique + exit-popup), avec et sans UTM / referrer.
 * Sert le site statique lui-même. Les appels Web3Forms sont interceptés.
 */
import { chromium } from 'playwright-core';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    let file = path.join(ROOT, decodeURIComponent(url.pathname));
    if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
    if (!file.startsWith(ROOT)) {
      res.writeHead(403);
      res.end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, base: 'http://127.0.0.1:' + port });
    });
  });
}

function parseBody(post) {
  if (!post) return {};
  const trimmed = post.trim();
  if (trimmed.startsWith('{')) {
    try { return JSON.parse(trimmed); } catch (e) { return { _raw: post }; }
  }
  if (trimmed.includes('Content-Disposition: form-data')) {
    const out = {};
    const parts = post.split(/------[^\r\n]+/);
    for (const part of parts) {
      const name = /name="([^"]+)"/.exec(part);
      if (!name) continue;
      const value = part.split(/\r?\n\r?\n/).slice(1).join('\n\n').replace(/\r?\n--$/, '').trim();
      out[name[1]] = value;
    }
    return out;
  }
  try {
    return Object.fromEntries(new URLSearchParams(post));
  } catch (e) {
    return { _raw: post };
  }
}

async function arm(page, submissions) {
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    if (/web3forms\.com/.test(url)) {
      submissions.push({ url, body: parseBody(req.postData() || ''), raw: req.postData() || '' });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    }
    if (/script\.google\.com|google-analytics|googletagmanager|googleadservices|doubleclick|clarity\.ms|umami/.test(url)) {
      return route.fulfill({ status: 204, body: '' });
    }
    if (req.resourceType() === 'image' || req.resourceType() === 'media' || req.resourceType() === 'font') {
      return route.abort();
    }
    return route.continue();
  });
}

function assert(failures, condition, message) {
  if (!condition) failures.push(message);
}

function commonChecks(failures, body, expected) {
  assert(failures, body.nom === 'Test' || body.name === 'Test' || String(body.name || '').includes('Test'), 'champ nom/name manquant: ' + JSON.stringify(body));
  assert(failures, body.telephone === '0603257679' || String(body.message || '').includes('0603257679'), 'téléphone manquant');
  assert(failures, body.canal === expected.canal, 'canal ' + body.canal + ' != ' + expected.canal);
  assert(failures, body.page_formulaire === expected.page_formulaire, 'page_formulaire ' + body.page_formulaire);
  assert(failures, body.page_entree === expected.page_entree, 'page_entree ' + body.page_entree);
  assert(failures, body.referrer === expected.referrer, 'referrer ' + body.referrer);
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid']) {
    if (expected[key]) assert(failures, body[key] === expected[key], key + ' ' + body[key]);
    else assert(failures, body[key] == null || body[key] === '', key + ' ne doit pas être envoyé (' + body[key] + ')');
  }
}

async function submitHero(page) {
  await page.locator('#calc-open').click();
  await page.locator('#hero-capture-form input[name="telephone"]').fill('0603257679');
  await page.locator('#hero-capture-form input[name="ville"]').fill('Montpellier');
  await page.locator('#hero-capture-form input[name="nom"]').fill('Test');
  await page.locator('#hero-form-btn').click();
  await page.locator('#hero-form-success').waitFor({ state: 'visible', timeout: 8000 });
}

async function submitExit(page) {
  await page.evaluate(() => {
    document.dispatchEvent(new MouseEvent('mouseleave', { clientY: 0, bubbles: true }));
  });
  await page.locator('#exit-popup-overlay.open').waitFor({ timeout: 5000 });
  await page.locator('#exit-popup-form input[name="nom"]').fill('Test');
  await page.locator('#exit-popup-form input[name="telephone"]').fill('0603257679');
  await page.locator('#exit-popup-form input[name="ville"]').fill('Montpellier');
  await page.locator('#exit-popup-form button[type="submit"]').click();
  await page.locator('#exit-popup-success').waitFor({ state: 'visible', timeout: 5000 });
}

async function submitDiag(page) {
  await page.locator('#diag-fab').evaluate((el) => el.click());
  await page.locator('#diag-body .diag-opt', { hasText: 'Autre' }).click();
  await page.locator('#diag-body input').fill('Fuite inhabituelle');
  await page.locator('#diag-body .diag-submit-btn').click();
  await page.locator('#diag-body input[placeholder="Téléphone *"]').fill('0603257679');
  await page.locator('#diag-body input[placeholder="Nom *"]').fill('Test');
  await page.locator('#diag-body input[placeholder*="Ville"]').fill('Montpellier');
  await page.locator('#diag-body .diag-submit-btn').click();
  await page.locator('.diag-success').waitFor({ timeout: 8000 });
}

async function submitQuote(page) {
  const form = page.locator('#installation-quote-form');
  await form.locator('input[name="nom"]').fill('Test');
  await form.locator('input[name="telephone"]').fill('0603257679');
  await form.locator('input[name="ville"]').fill('Montpellier');
  await form.locator('select[name="projet"]').selectOption({ index: 1 });
  await form.locator('button[type="submit"]').click();
  await page.locator('#form-status.success').waitFor({ timeout: 8000 });
}

const { server, base } = await startServer();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const report = [];
let failed = false;

async function runCase(name, fn) {
  const failures = [];
  const submissions = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await arm(page, submissions);
  try {
    await fn(page, submissions, failures);
  } catch (err) {
    failures.push('threw ' + err.message);
  }
  await context.close();
  const entry = { name, failures, last: submissions[submissions.length - 1] ? submissions[submissions.length - 1].body : null };
  report.push(entry);
  console.log(JSON.stringify(entry, null, 2));
  if (failures.length) failed = true;
}

try {
  await runCase('hero gbp first-touch after internal navigation', async (page, submissions, failures) => {
    await page.goto(base + '/blog/odeur-clim-herault.html?utm_source=google&utm_medium=organic&utm_campaign=gbp', { waitUntil: 'domcontentloaded' });
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await submitHero(page);
    const body = submissions[0] && submissions[0].body;
    assert(failures, submissions.length === 1, 'hero submissions ' + submissions.length);
    commonChecks(failures, body || {}, {
      canal: 'Google Business Profile (gbp)',
      page_formulaire: '/',
      page_entree: '/blog/odeur-clim-herault.html?utm_source=google&utm_medium=organic&utm_campaign=gbp',
      referrer: 'direct',
      utm_source: 'google',
      utm_medium: 'organic',
      utm_campaign: 'gbp',
    });
    const stored = await page.evaluate(() => sessionStorage.getItem('climeo34_lead_attribution'));
    assert(failures, stored && stored.includes('utm_campaign'), 'sessionStorage first-touch missing');
  });

  await runCase('exit-popup google ads gclid', async (page, submissions, failures) => {
    await page.goto(base + '/?gclid=TESTGCLID&utm_medium=cpc&utm_source=google', { waitUntil: 'domcontentloaded' });
    await submitExit(page);
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && body.source === 'exit-popup', 'source exit-popup écrasé');
    commonChecks(failures, body || {}, {
      canal: 'Google Ads',
      page_formulaire: '/',
      page_entree: '/?gclid=TESTGCLID&utm_medium=cpc&utm_source=google',
      referrer: 'direct',
      gclid: 'TESTGCLID',
      utm_medium: 'cpc',
      utm_source: 'google',
    });
  });

  await runCase('hero meta ads fbclid', async (page, submissions, failures) => {
    await page.goto(base + '/?fbclid=TESTFBCLID', { waitUntil: 'domcontentloaded' });
    await submitHero(page);
    commonChecks(failures, (submissions[0] && submissions[0].body) || {}, {
      canal: 'Meta Ads',
      page_formulaire: '/',
      page_entree: '/?fbclid=TESTFBCLID',
      referrer: 'direct',
      fbclid: 'TESTFBCLID',
    });
  });

  await runCase('hero google organic referrer', async (page, submissions, failures) => {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded', referer: 'https://www.google.com/' });
    await submitHero(page);
    commonChecks(failures, (submissions[0] && submissions[0].body) || {}, {
      canal: 'Google (organique)',
      page_formulaire: '/',
      page_entree: '/',
      referrer: 'google.com',
    });
  });

  await runCase('hero direct visit', async (page, submissions, failures) => {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await submitHero(page);
    commonChecks(failures, (submissions[0] && submissions[0].body) || {}, {
      canal: 'Direct',
      page_formulaire: '/',
      page_entree: '/',
      referrer: 'direct',
    });
  });

  await runCase('exit-popup direct visit', async (page, submissions, failures) => {
    await page.goto(base + '/depannage-climatisation-montpellier/', { waitUntil: 'domcontentloaded' });
    await submitExit(page);
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && body.source === 'exit-popup', 'source exit-popup');
    commonChecks(failures, body || {}, {
      canal: 'Direct',
      page_formulaire: '/depannage-climatisation-montpellier/',
      page_entree: '/depannage-climatisation-montpellier/',
      referrer: 'direct',
    });
  });

  await runCase('installation quote keeps page field', async (page, submissions, failures) => {
    await page.goto(base + '/installation-climatisation-montpellier/?utm_source=newsletter&utm_campaign=printemps', { waitUntil: 'domcontentloaded' });
    await submitQuote(page);
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && body.page === 'installation-climatisation-montpellier', 'champ page existant cassé');
    commonChecks(failures, body || {}, {
      canal: 'newsletter',
      page_formulaire: '/installation-climatisation-montpellier/',
      page_entree: '/installation-climatisation-montpellier/?utm_source=newsletter&utm_campaign=printemps',
      referrer: 'direct',
      utm_source: 'newsletter',
      utm_campaign: 'printemps',
    });
  });

  await runCase('diagnostic quiz without cookies', async (page, submissions, failures) => {
    await page.goto(base + '/?utm_source=bing&utm_medium=organic', {
      waitUntil: 'domcontentloaded',
      referer: 'https://www.bing.com/',
    });
    await submitDiag(page);
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && String(body.subject || '').includes('Estimation'), 'sujet diagnostic');
    assert(failures, body && body.canal === 'bing.com', 'canal referrer bing: ' + (body && body.canal));
    assert(failures, body && body.page_formulaire === '/', 'page_formulaire diag');
    assert(failures, body && body.page_entree === '/?utm_source=bing&utm_medium=organic', 'page_entree diag');
    assert(failures, body && body.referrer === 'bing.com', 'referrer diag');
    assert(failures, body && body.utm_source === 'bing', 'utm_source diag');
    assert(failures, body && !body.gclid && !body.fbclid, 'champs pub vides diag');
  });

  await runCase('first-touch is not overwritten by later utm', async (page, submissions, failures) => {
    await page.goto(base + '/?utm_campaign=gbp', { waitUntil: 'domcontentloaded' });
    await page.goto(base + '/?utm_campaign=other&gclid=LATER', { waitUntil: 'domcontentloaded' });
    await submitHero(page);
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && body.utm_campaign === 'gbp', 'first-touch écrasé: ' + JSON.stringify(body));
    assert(failures, body && !body.gclid, 'gclid ultérieur ne doit pas écraser le first-touch');
    assert(failures, body && body.canal === 'Google Business Profile (gbp)', 'canal first-touch');
  });
} finally {
  await browser.close();
  server.close();
}

if (failed) {
  console.error('LEAD ATTRIBUTION CHECK FAILED');
  process.exit(1);
}
console.log('LEAD ATTRIBUTION CHECK PASSED');
