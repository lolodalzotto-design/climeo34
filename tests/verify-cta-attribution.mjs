/**
 * Vérifie l'enrichissement WhatsApp, le champ cta_clique Web3Forms
 * et les paramètres GA4 phone_click / whatsapp_click.
 * Sans consentement cookies. Web3Forms est intercepté.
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
    server.listen(0, '127.0.0.1', () => resolve({ server, base: 'http://127.0.0.1:' + server.address().port }));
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
    for (const part of post.split(/------[^\r\n]+/)) {
      const name = /name="([^"]+)"/.exec(part);
      if (!name) continue;
      out[name[1]] = part.split(/\r?\n\r?\n/).slice(1).join('\n\n').replace(/\r?\n--$/, '').trim();
    }
    return out;
  }
  try { return Object.fromEntries(new URLSearchParams(post)); } catch (e) { return { _raw: post }; }
}

function waText(href) {
  try { return new URL(href, 'https://climeo34.fr').searchParams.get('text') || ''; } catch (e) { return ''; }
}

function countMarks(text) {
  return (text.match(/\(Page\s*:/g) || []).length;
}

async function arm(page, submissions) {
  await page.route('**/*', async (route) => {
    const req = route.request();
    const url = req.url();
    if (/web3forms\.com/.test(url)) {
      submissions.push({ url, body: parseBody(req.postData() || '') });
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
    }
    if (/get\.geojs\.io|ipapi\.co/.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ city: 'Montpellier', region: 'Occitanie', country_code: 'FR', ip: '203.0.113.10' }),
      });
    }
    if (/script\.google\.com|google-analytics|googletagmanager|googleadservices|doubleclick|clarity\.ms|umami|wa\.me|whatsapp\.com/.test(url)) {
      return route.fulfill({ status: 204, body: '' });
    }
    if (['image', 'media', 'font'].includes(req.resourceType())) return route.abort();
    return route.continue();
  });
}

function assert(failures, condition, message) {
  if (!condition) failures.push(message);
}

const { server, base } = await startServer();
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const report = [];
let failed = false;

async function waitForSubmission(page, submissions, count = 1) {
  const started = Date.now();
  while (submissions.length < count && Date.now() - started < 4000) {
    await page.waitForTimeout(50);
  }
}

async function runCase(name, fn, options = {}) {
  const failures = [];
  const submissions = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  if (options.human) {
    await page.addInitScript(() => {
      try {
        Object.defineProperty(Navigator.prototype, 'webdriver', { configurable: true, get: () => false });
      } catch (e) {}
      try {
        Object.defineProperty(navigator, 'webdriver', { configurable: true, get: () => false });
      } catch (e) {}
    });
  }
  await page.addInitScript(() => {
    window.__events = [];
    const wrap = () => {
      const dl = window.dataLayer;
      if (!dl || dl.push.__cta) return;
      const orig = dl.push.bind(dl);
      dl.push = function () {
        for (const item of arguments) {
          if (item && typeof item.length === 'number') window.__events.push(Array.from(item));
        }
        return orig.apply(dl, arguments);
      };
      dl.push.__cta = true;
    };
    wrap();
    document.addEventListener('DOMContentLoaded', wrap);
    document.addEventListener('click', (event) => {
      const el = event.target && event.target.closest && event.target.closest('a[href]');
      if (!el) return;
      const href = el.getAttribute('href') || '';
      if (/^(tel:|mailto:)/i.test(href) || /wa\.me|whatsapp\.com/i.test(href)) event.preventDefault();
    }, true);
  });
  await arm(page, submissions);
  if (options.slowGeo) {
    await page.route(/get\.geojs\.io|ipapi\.co/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({ city: 'Montpellier', region: 'Occitanie', country_code: 'FR' }),
      });
    });
  }
  try { await fn(page, submissions, failures); } catch (err) { failures.push('threw ' + err.message); }
  await context.close();
  const entry = { name, failures };
  report.push(entry);
  console.log(JSON.stringify(entry, null, 2));
  if (failures.length) failed = true;
}

try {
  await runCase('whatsapp without initial text, repeated clicks, google organic', async (page, submissions, failures) => {
    await page.goto(base + '/nettoyage-clim-la-grande-motte/', {
      waitUntil: 'domcontentloaded',
      referer: 'https://www.google.com/',
    });
    const link = page.locator('a[href*="wa.me"]').first();
    await link.evaluate((el) => el.click());
    const href1 = await link.getAttribute('href');
    const text1 = waText(href1);
    assert(failures, /Bonjour, je vous contacte depuis le site Climeo34/.test(text1), 'formule naturelle manquante: ' + text1);
    assert(failures, text1.includes('(Page : /nettoyage-clim-la-grande-motte/ · Source : Google (organique))'), 'mention WA: ' + text1);
    await link.evaluate((el) => el.click());
    const text2 = waText(await link.getAttribute('href'));
    assert(failures, countMarks(text2) === 1, 'mention dupliquée: ' + text2);
    assert(failures, submissions.length === 0, 'clic WhatsApp a envoyé Web3Forms');
  });

  await runCase('whatsapp keeps existing text', async (page, submissions, failures) => {
    await page.goto(base + '/?utm_campaign=gbp', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      const a = document.querySelector('a[href*="wa.me"]');
      a.setAttribute('href', 'https://wa.me/33603257679?text=' + encodeURIComponent('Bonjour, devis 2 splits à Lattes'));
    });
    const link = page.locator('a[href*="wa.me"]').first();
    await link.evaluate((el) => el.click());
    const text = waText(await link.getAttribute('href'));
    assert(failures, text.startsWith('Bonjour, devis 2 splits à Lattes'), 'texte initial perdu: ' + text);
    assert(failures, text.includes('(Page : / · Source : Google Business Profile (gbp))'), 'mention gbp: ' + text);
    await link.evaluate((el) => el.click());
    const again = waText(await link.getAttribute('href'));
    assert(failures, countMarks(again) === 1, 'mention dupliquée avec texte initial: ' + again);
    assert(failures, again.startsWith('Bonjour, devis 2 splits à Lattes'), 'texte initial perdu au 2e clic');
  });

  await runCase('cta click then hero submit includes cta_clique', async (page, submissions, failures) => {
    await page.goto(base + '/?gclid=TESTGCLID&utm_medium=cpc', { waitUntil: 'domcontentloaded' });
    await page.locator('#calc-open').click();
    const stored = await page.evaluate(() => sessionStorage.getItem('climeo34_cta_clique'));
    assert(failures, stored && stored.includes('Recevoir ce tarif'), 'cta sessionStorage: ' + stored);
    await page.locator('#hero-capture-form input[name="telephone"]').fill('0603257679');
    await page.locator('#hero-capture-form input[name="ville"]').fill('Montpellier');
    await page.locator('#hero-capture-form input[name="nom"]').fill('Test');
    await page.locator('#hero-form-btn').click();
    await page.locator('#hero-form-success').waitFor({ state: 'visible', timeout: 8000 });
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && body.canal === 'Google Ads', 'canal ads');
    assert(failures, body && /Recevoir ce tarif/.test(body.cta_clique || ''), 'cta_clique: ' + JSON.stringify(body));
    assert(failures, body && body.nom === 'Test' && body.telephone === '0603257679', 'champs existants');
  });

  await runCase('form submit without cta omits cta_clique', async (page, submissions, failures) => {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.getElementById('hero-form-contact').classList.add('open'));
    await page.locator('#hero-capture-form input[name="telephone"]').fill('0603257679');
    await page.locator('#hero-capture-form input[name="ville"]').fill('Montpellier');
    await page.locator('#hero-capture-form input[name="nom"]').fill('Test');
    await page.locator('#hero-form-btn').click();
    await page.locator('#hero-form-success').waitFor({ state: 'visible', timeout: 8000 });
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && !body.cta_clique, 'cta_clique ne doit pas être envoyé: ' + JSON.stringify(body));
    assert(failures, body && body.canal === 'Direct', 'canal direct');
  });

  await runCase('devis gratuit cta on installation page', async (page, submissions, failures) => {
    await page.goto(base + '/installation-climatisation-montpellier/?fbclid=TESTFB', { waitUntil: 'domcontentloaded' });
    await page.locator('a.btn-call[href="#hero-form-wrap"]').click();
    const form = page.locator('#installation-quote-form');
    await form.locator('input[name="nom"]').fill('Test');
    await form.locator('input[name="telephone"]').fill('0603257679');
    await form.locator('input[name="ville"]').fill('Montpellier');
    await form.locator('select[name="projet"]').selectOption({ index: 1 });
    await form.locator('button[type="submit"]').click();
    await page.locator('#form-status.success').waitFor({ timeout: 8000 });
    const body = submissions[0] && submissions[0].body;
    assert(failures, body && body.canal === 'Meta Ads', 'canal meta');
    assert(failures, body && body.cta_clique === 'Demander un devis · contact · /installation-climatisation-montpellier/', 'cta devis: ' + (body && body.cta_clique));
    assert(failures, body && body.page === 'installation-climatisation-montpellier', 'champ page conservé');
  });

  await runCase('phone and whatsapp GA4 events without cookie consent', async (page, submissions, failures) => {
    await page.goto(base + '/?utm_campaign=gbp', { waitUntil: 'domcontentloaded' });
    await page.locator('a[href^="tel:"]').first().evaluate((el) => el.click());
    await page.locator('a[href*="wa.me"]').first().evaluate((el) => el.click());
    await page.waitForTimeout(200);
    const events = await page.evaluate(() => window.__events || []);
    const phone = events.filter((ev) => ev[0] === 'event' && ev[1] === 'phone_click');
    const wa = events.filter((ev) => ev[0] === 'event' && ev[1] === 'whatsapp_click');
    assert(failures, phone.length >= 1, 'phone_click manquant ' + JSON.stringify(events).slice(0, 400));
    assert(failures, wa.length >= 1, 'whatsapp_click manquant');
    const p = phone[0] && phone[0][2];
    const w = wa[0] && wa[0][2];
    assert(failures, p && p.lead_canal === 'Google Business Profile (gbp)', 'phone lead_canal ' + JSON.stringify(p));
    assert(failures, p && p.lead_page_entree === '/?utm_campaign=gbp', 'phone lead_page_entree');
    assert(failures, p && p.lead_referrer === 'direct', 'phone lead_referrer');
    assert(failures, p && p.cta_label, 'phone cta_label');
    assert(failures, w && w.lead_canal === 'Google Business Profile (gbp)', 'wa lead_canal ' + JSON.stringify(w));
    assert(failures, w && w.cta_label, 'wa cta_label');
    const conv = events.filter((ev) => ev[0] === 'event' && ev[1] === 'conversion');
    assert(failures, conv.some((ev) => ev[2] && ev[2].send_to === 'AW-18153085489/9P0vCNDQzcYdELG0iNBD'), 'conversion tel conservée');
    assert(failures, conv.some((ev) => ev[2] && ev[2].send_to === 'AW-18153085489/CAnFCL70vr4dELG0iNBD'), 'conversion WA conservée');
    assert(failures, submissions.length === 0, 'clic tel/WA a envoyé un e-mail Web3Forms');
  });

  await runCase('phone click sends one beacon without blocking', async (page, submissions, failures) => {
    await page.goto(base + '/?utm_campaign=gbp', { waitUntil: 'domcontentloaded' });
    const started = Date.now();
    await page.locator('a[href^="tel:"]').first().evaluate((el) => el.click());
    const clickMs = Date.now() - started;
    await waitForSubmission(page, submissions, 1);
    const body = submissions[0] && submissions[0].body;
    assert(failures, clickMs < 400, 'clic tel bloqué: ' + clickMs + 'ms');
    assert(failures, submissions.length === 1, 'notifications tel: ' + submissions.length);
    assert(failures, body && body.subject === 'Climeo34 / Appel téléphonique', 'sujet appel: ' + (body && body.subject));
    assert(failures, body && body.from_name === 'Climeo34', 'from_name appel');
    assert(failures, body && body.type === 'Appel téléphonique', 'type appel');
    assert(failures, body && body.canal === 'Google Business Profile (gbp)', 'canal appel');
    assert(failures, body && body.page === '/', 'page appel');
    assert(failures, body && body.page_entree === '/?utm_campaign=gbp', 'page_entree appel');
    assert(failures, body && body.cta_label, 'cta_label appel');
    assert(failures, body && body.cta_clique, 'cta_clique appel');
    assert(failures, body && body.heure, 'heure appel');
    assert(failures, body && body.localite_estimee === 'Montpellier (Occitanie, FR)', 'localite appel: ' + (body && body.localite_estimee));
    assert(failures, body && !body.nom && !body.telephone, 'nom/téléphone ne doivent pas être inventés');
    await page.locator('a[href^="tel:"]').nth(1).evaluate((el) => el.click());
    await page.waitForTimeout(400);
    assert(failures, submissions.length === 1, 'dédoublonnage tel cassé: ' + submissions.length);
  }, { human: true });

  await runCase('whatsapp click sends one beacon and keeps GA4 event', async (page, submissions, failures) => {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('a[href*="wa.me"]').first().evaluate((el) => el.click());
    await waitForSubmission(page, submissions, 1);
    const body = submissions[0] && submissions[0].body;
    assert(failures, submissions.length === 1, 'notifications WA: ' + submissions.length);
    assert(failures, body && body.subject === 'Climeo34 / WhatsApp', 'sujet WA: ' + (body && body.subject));
    assert(failures, body && body.type === 'WhatsApp', 'type WA');
    assert(failures, body && body.from_name === 'Climeo34', 'from_name WA');
    const events = await page.evaluate(() => window.__events || []);
    assert(failures, events.some((ev) => ev[0] === 'event' && ev[1] === 'whatsapp_click'), 'whatsapp_click conservé');
    await page.locator('a[href*="wa.me"]').nth(1).evaluate((el) => el.click());
    await page.waitForTimeout(400);
    assert(failures, submissions.length === 1, 'dédoublonnage WA cassé: ' + submissions.length);
  }, { human: true });

  await runCase('slow geo still notifies with inconnue and does not block click', async (page, submissions, failures) => {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    const started = Date.now();
    await page.locator('a[href^="tel:"]').first().evaluate((el) => el.click());
    const clickMs = Date.now() - started;
    await waitForSubmission(page, submissions, 1);
    const elapsed = Date.now() - started;
    const body = submissions[0] && submissions[0].body;
    assert(failures, clickMs < 400, 'clic tel bloqué pendant la géoloc: ' + clickMs + 'ms');
    assert(failures, submissions.length === 1, 'notification timeout manquante');
    assert(failures, body && body.localite_estimee === 'inconnue', 'localite timeout: ' + (body && body.localite_estimee));
    assert(failures, elapsed < 2500, 'notification trop lente: ' + elapsed + 'ms');
  }, { human: true, slowGeo: true });

  await runCase('webdriver bots skip click notifications', async (page, submissions, failures) => {
    await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await page.locator('a[href^="tel:"]').first().evaluate((el) => el.click());
    await page.locator('a[href*="wa.me"]').first().evaluate((el) => el.click());
    await page.waitForTimeout(500);
    assert(failures, submissions.length === 0, 'bot webdriver a envoyé une notification');
  });
} finally {
  await browser.close();
  server.close();
}

if (failed) {
  console.error('CTA ATTRIBUTION CHECK FAILED');
  process.exit(1);
}
console.log('CTA ATTRIBUTION CHECK PASSED');
