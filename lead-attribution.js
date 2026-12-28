/* Climeo34 — origine des leads pour les e-mails Web3Forms et les CTA.
 * First-touch en sessionStorage (pas de cookie, indépendant du consentement GA4).
 * N'envoie aucune donnée vers Analytics et n'envoie pas d'e-mail sur un clic tel:.
 */
(function () {
  'use strict';

  if (window.__climeoLeadAttribution) return;
  window.__climeoLeadAttribution = true;

  var STORAGE_KEY = 'climeo34_lead_attribution';
  var CTA_KEY = 'climeo34_cta_clique';
  var PARAM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  var WA_MARK_RE = /\s*\(Page\s*:\s*.+?\s*·\s*Source\s*:\s*.+?\)\s*$/;
  var WA_DEFAULT_TEXT = 'Bonjour, je vous contacte depuis le site Climeo34.';
  var memoryStore = null;
  var memoryCta = null;

  function trim(value) {
    return String(value == null ? '' : value).replace(/^\s+|\s+$/g, '');
  }

  function hostnameOf(url) {
    try {
      return new URL(url, location.href).hostname.replace(/^www\./i, '').toLowerCase();
    } catch (e) {
      return '';
    }
  }

  function isInternalHost(host) {
    if (!host) return false;
    var current = String(location.hostname || '').replace(/^www\./i, '').toLowerCase();
    return host === current || host === 'climeo34.fr';
  }

  function isGoogleHost(host) {
    return /(^|\.)google\./i.test(host || '');
  }

  function currentEntryPage() {
    return (location.pathname || '/') + (location.search || '');
  }

  function currentFormPage() {
    return location.pathname || '/';
  }

  function readStored() {
    if (memoryStore) return memoryStore;
    try {
      var raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoryStore = parsed;
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function writeStored(data) {
    memoryStore = data;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function captureFirstTouch() {
    var existing = readStored();
    if (existing && existing.page_entree) return existing;

    var params = new URLSearchParams(location.search || '');
    var data = {
      page_entree: currentEntryPage(),
      referrer: 'direct'
    };

    var ref = trim(document.referrer);
    if (ref) {
      var host = hostnameOf(ref);
      if (host && !isInternalHost(host)) data.referrer = host;
    }

    for (var i = 0; i < PARAM_KEYS.length; i++) {
      var key = PARAM_KEYS[i];
      var value = trim(params.get(key));
      if (value) data[key] = value.slice(0, 180);
    }

    writeStored(data);
    return data;
  }

  function resolveCanal(data) {
    var campaign = trim(data.utm_campaign).toLowerCase();
    var medium = trim(data.utm_medium).toLowerCase();
    if (campaign === 'gbp') return 'Google Business Profile (gbp)';
    if (trim(data.gclid) || medium === 'cpc') return 'Google Ads';
    if (trim(data.fbclid)) return 'Meta Ads';
    var referrer = trim(data.referrer) || 'direct';
    if (isGoogleHost(referrer)) return 'Google (organique)';
    var hasCampaign = PARAM_KEYS.some(function (key) { return trim(data[key]); });
    if (referrer === 'direct' && !hasCampaign) return 'Direct';
    if (referrer !== 'direct') return referrer;
    if (trim(data.utm_source)) return trim(data.utm_source);
    return 'Direct';
  }

  function attributionFields() {
    var data = captureFirstTouch();
    var fields = {
      canal: resolveCanal(data),
      page_formulaire: currentFormPage(),
      page_entree: data.page_entree || currentEntryPage(),
      referrer: data.referrer || 'direct'
    };
    for (var i = 0; i < PARAM_KEYS.length; i++) {
      var key = PARAM_KEYS[i];
      if (trim(data[key])) fields[key] = data[key];
    }
    var cta = readCta();
    if (cta && trim(cta.label_complet)) fields.cta_clique = cta.label_complet;
    return fields;
  }

  function trackingFields() {
    var data = captureFirstTouch();
    return {
      lead_canal: resolveCanal(data),
      lead_page_entree: data.page_entree || currentEntryPage(),
      lead_referrer: data.referrer || 'direct',
      lead_page: currentFormPage()
    };
  }

  function isWeb3FormsUrl(url) {
    return String(url || '').indexOf('api.web3forms.com/submit') !== -1;
  }

  function assignMissing(target, fields) {
    Object.keys(fields).forEach(function (key) {
      if (target[key] == null || target[key] === '') target[key] = fields[key];
    });
    return target;
  }

  function injectFormData(body, fields) {
    var next = new FormData();
    body.forEach(function (value, key) { next.append(key, value); });
    Object.keys(fields).forEach(function (key) {
      if (!next.has(key) || trim(next.get(key)) === '') next.set(key, fields[key]);
    });
    return next;
  }

  function injectUrlSearchParams(body, fields) {
    var next = new URLSearchParams(body.toString());
    Object.keys(fields).forEach(function (key) {
      if (!trim(next.get(key))) next.set(key, fields[key]);
    });
    return next;
  }

  function injectJsonBody(body, fields) {
    try {
      var parsed = JSON.parse(body);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return body;
      assignMissing(parsed, fields);
      return JSON.stringify(parsed);
    } catch (e) {
      return body;
    }
  }

  function injectBody(body, fields) {
    if (!body) return body;
    if (typeof FormData !== 'undefined' && body instanceof FormData) return injectFormData(body, fields);
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return injectUrlSearchParams(body, fields);
    if (typeof body === 'string') {
      var trimmed = body.replace(/^\s+/, '');
      if (trimmed.charAt(0) === '{') return injectJsonBody(body, fields);
      if (body.indexOf('=') !== -1) return injectUrlSearchParams(new URLSearchParams(body), fields).toString();
    }
    return body;
  }

  function requestUrl(input) {
    if (typeof input === 'string') return input;
    if (input && typeof input.url === 'string') return input.url;
    return '';
  }

  function wrapFetch() {
    if (typeof window.fetch !== 'function' || window.fetch.__climeoLeadWrapped) return;
    var originalFetch = window.fetch;
    var wrappedFetch = function (input, init) {
      var url = requestUrl(input);
      if (!isWeb3FormsUrl(url)) return originalFetch.apply(window, arguments);

      var fields = attributionFields();
      var nextInit = init ? Object.assign({}, init) : {};

      if (nextInit.body != null) {
        nextInit.body = injectBody(nextInit.body, fields);
        return originalFetch.call(this, input, nextInit);
      }

      if (typeof Request !== 'undefined' && input instanceof Request) {
        return input.clone().text().then(function (text) {
          var injected = injectBody(text, fields);
          var rebuilt = new Request(input, { body: injected });
          return originalFetch.call(window, rebuilt, init);
        });
      }

      return originalFetch.apply(window, arguments);
    };
    wrappedFetch.__climeoLeadWrapped = true;
    window.fetch = wrappedFetch;
  }

  function isWeb3Form(form) {
    if (!form || form.tagName !== 'FORM') return false;
    var action = (form.getAttribute('action') || '').toLowerCase();
    return action.indexOf('web3forms.com') !== -1;
  }

  function upsertHidden(form, name, value) {
    var input = form.querySelector('input[type="hidden"][name="' + name + '"]');
    if (!input) {
      input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      form.appendChild(input);
    }
    input.value = value;
  }

  function injectFormFields(form) {
    if (!isWeb3Form(form)) return;
    var fields = attributionFields();
    Object.keys(fields).forEach(function (key) {
      upsertHidden(form, key, fields[key]);
    });
  }

  function safeText(el) {
    if (!el) return '';
    var text = (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
    return text.slice(0, 80);
  }

  function locationLabel(el) {
    if (!el) return 'page';
    if (el.closest('nav')) return 'navigation';
    if (el.closest('footer')) return 'footer';
    var cls = String(el.className || '').toLowerCase();
    if (/fab|float|sticky|mob-cta|contact-dock/.test(cls) || el.closest('.climeo-contact-dock, #mobile-cta-bar')) return 'floating';
    var hero = el.closest('[class*="hero"], header');
    if (hero) return 'hero';
    var section = el.closest('section');
    if (section) {
      if (section.id) return section.id.slice(0, 60);
      var heading = section.querySelector('h2,h3');
      if (heading) return safeText(heading).toLowerCase().replace(/[^a-z0-9à-ÿ]+/gi, '_').slice(0, 60);
    }
    return 'page';
  }

  function isWhatsAppHref(href) {
    return /(?:wa\.me|api\.whatsapp\.com|whatsapp\.com\/send)/i.test(href || '');
  }

  function whatsappMention() {
    var fields = attributionFields();
    return '(Page : ' + currentFormPage() + ' · Source : ' + fields.canal + ')';
  }

  function decorateWhatsAppLink(anchor) {
    if (!anchor || !anchor.getAttribute) return;
    var href = anchor.getAttribute('href') || '';
    if (!isWhatsAppHref(href)) return;
    try {
      var url = new URL(href, location.href);
      var original = trim(url.searchParams.get('text') || '').replace(WA_MARK_RE, '');
      if (!original) original = WA_DEFAULT_TEXT;
      url.searchParams.set('text', original + ' ' + whatsappMention());
      anchor.setAttribute('href', url.toString());
    } catch (e) {}
  }

  function decorateAllWhatsApp(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var links = scope.querySelectorAll('a[href*="wa.me"], a[href*="whatsapp.com"]');
    for (var i = 0; i < links.length; i++) decorateWhatsAppLink(links[i]);
  }

  function isFormCta(el) {
    if (!el) return false;
    if (el.closest && el.closest('form')) return false;
    if (el.matches && el.matches('[type="submit"], .diag-submit-btn, .diag-opt, .ep-close, #ep-close-btn, #ep-no-btn')) return false;
    var href = (el.getAttribute('href') || '').toLowerCase();
    if (/^tel:|^mailto:/.test(href) || isWhatsAppHref(href)) return false;
    if (el.id === 'calc-open' || el.id === 'diag-fab' || (el.closest && el.closest('#diag-fab, #calc-open'))) return true;
    if (/#(hero-form-wrap|hero-capture-form|hero-form-contact|installation-quote-form|form-status)/.test(href)) return true;
    var text = safeText(el).toLowerCase();
    var cls = String(el.className || '').toLowerCase();
    var id = String(el.id || '').toLowerCase();
    if (!/devis|rappel|estimation|diagnostic|calculateur|quote|rendez-vous|\brdv\b/.test(text + ' ' + href + ' ' + cls + ' ' + id)) return false;
    if (el.tagName === 'BUTTON') return true;
    if (el.tagName === 'A' && (/btn|cta|book|call|quote|devis/.test(cls) || href.charAt(0) === '#')) return true;
    return false;
  }

  function readCta() {
    if (memoryCta) return memoryCta;
    try {
      var raw = sessionStorage.getItem(CTA_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        memoryCta = parsed;
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function writeCta(data) {
    memoryCta = data;
    try {
      sessionStorage.setItem(CTA_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  function rememberCta(el) {
    var label = safeText(el) || el.id || 'CTA';
    var place = locationLabel(el);
    var page = currentFormPage();
    var complet = label + ' · ' + place + ' · ' + page;
    writeCta({
      label: label,
      location: place,
      page: page,
      label_complet: complet
    });
  }

  function bindForms() {
    document.addEventListener('submit', function (event) {
      injectFormFields(event.target);
    }, true);
  }

  function bindCtas() {
    document.addEventListener('click', function (event) {
      var el = event.target && event.target.closest && event.target.closest('a,button');
      if (!el) return;
      var href = el.getAttribute('href') || '';
      if (el.tagName === 'A' && isWhatsAppHref(href)) decorateWhatsAppLink(el);
      if (isFormCta(el)) rememberCta(el);
    }, true);

    decorateAllWhatsApp(document);
    if ('MutationObserver' in window) {
      new MutationObserver(function (mutations) {
        mutations.forEach(function (mutation) {
          for (var i = 0; i < mutation.addedNodes.length; i++) {
            var node = mutation.addedNodes[i];
            if (!node || node.nodeType !== 1) continue;
            if (node.matches && node.matches('a[href*="wa.me"], a[href*="whatsapp.com"]')) decorateWhatsAppLink(node);
            else decorateAllWhatsApp(node);
          }
        });
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  captureFirstTouch();
  wrapFetch();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      bindForms();
      bindCtas();
    });
  } else {
    bindForms();
    bindCtas();
  }

  window.climeoLeadAttribution = {
    capture: captureFirstTouch,
    fields: attributionFields,
    tracking: trackingFields,
    canal: function () { return resolveCanal(captureFirstTouch()); },
    cta: readCta,
    decorateWhatsApp: decorateWhatsAppLink
  };
})();
