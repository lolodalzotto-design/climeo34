/* Climeo34 — origine des leads pour les e-mails Web3Forms et les CTA.
 * First-touch en sessionStorage (pas de cookie, indépendant du consentement GA4).
 * N'envoie aucune donnée vers Analytics.
 * À l'envoi d'un formulaire, ou au clic tel:/WhatsApp : localité approximative
 * via GeoJS (repli ipapi.co). L'adresse IP n'est ni stockée ni transmise.
 * Les clics d'appel et WhatsApp envoient une notification Web3Forms en
 * arrière-plan, sans bloquer la navigation.
 */
(function () {
  'use strict';

  if (window.__climeoLeadAttribution) return;
  window.__climeoLeadAttribution = true;

  var STORAGE_KEY = 'climeo34_lead_attribution';
  var CTA_KEY = 'climeo34_cta_clique';
  var LOCALITE_KEY = 'climeo34_localite_estimee';
  var LOCALITE_UNKNOWN = 'inconnue';
  var LOCALITE_TIMEOUT_MS = 1500;
  var CLICK_LOCALITE_WAIT_MS = 1000;
  var GEOJS_URL = 'https://get.geojs.io/v1/ip/geo.json';
  var IPAPI_URL = 'https://ipapi.co/json/';
  var WEB3_URL = 'https://api.web3forms.com/submit';
  var WEB3_KEY = '618df005-2b3e-4ec4-a780-db2b01f6923a';
  var CLICK_STORE_PREFIX = 'climeo34_click_notify_';
  var FROM_NAME = 'Climeo34';
  var PARAM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  var FIELD_ORDER = ['canal', 'localite_estimee', 'page_formulaire', 'page_entree', 'referrer'].concat(PARAM_KEYS).concat(['cta_clique']);
  var WA_MARK_RE = /\s*\(Page\s*:\s*.+?\s*·\s*Source\s*:\s*.+?\)\s*$/;
  var WA_DEFAULT_TEXT = 'Bonjour, je vous contacte depuis le site Climeo34.';
  var memoryStore = null;
  var memoryCta = null;
  var memoryLocalite = null;
  var localitePromise = null;
  var nativeFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;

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

  function readLocalite() {
    if (memoryLocalite) return memoryLocalite;
    try {
      var raw = trim(sessionStorage.getItem(LOCALITE_KEY));
      if (raw) {
        memoryLocalite = raw;
        return raw;
      }
    } catch (e) {}
    return '';
  }

  function writeLocalite(value) {
    var safe = trim(value) || LOCALITE_UNKNOWN;
    memoryLocalite = safe;
    try {
      sessionStorage.setItem(LOCALITE_KEY, safe);
    } catch (e) {}
    return safe;
  }

  function formatLocalite(city, region, countryCode) {
    var ville = trim(city);
    var zone = trim(region);
    var pays = trim(countryCode).toUpperCase();
    if (!ville) return '';
    var parts = [];
    if (zone && zone.toLowerCase() !== ville.toLowerCase()) parts.push(zone);
    if (pays) parts.push(pays);
    return parts.length ? ville + ' (' + parts.join(', ') + ')' : ville;
  }

  function parseGeoPayload(data) {
    if (!data || typeof data !== 'object' || data.error) return '';
    return formatLocalite(
      data.city,
      data.region,
      data.country_code || data.country_code2 || ''
    );
  }

  function remainingMs(deadline) {
    return Math.max(0, deadline - Date.now());
  }

  function fetchGeoJson(url, timeoutMs) {
    return new Promise(function (resolve, reject) {
      if (!nativeFetch || timeoutMs < 50) {
        reject(new Error('geo-unavailable'));
        return;
      }
      var settled = false;
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        if (controller) {
          try { controller.abort(); } catch (e) {}
        }
        reject(new Error('geo-timeout'));
      }, timeoutMs);

      var opts = { method: 'GET', credentials: 'omit', cache: 'no-store' };
      if (controller) opts.signal = controller.signal;

      nativeFetch(url, opts).then(function (response) {
        if (!response || !response.ok) throw new Error('geo-http');
        return response.json();
      }).then(function (data) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(data);
      }).catch(function (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  function lookupLocalite() {
    var cached = readLocalite();
    if (cached) return Promise.resolve(cached);
    if (localitePromise) return localitePromise;

    var deadline = Date.now() + LOCALITE_TIMEOUT_MS;
    localitePromise = fetchGeoJson(GEOJS_URL, remainingMs(deadline)).then(function (data) {
      var formatted = parseGeoPayload(data);
      if (formatted) return formatted;
      throw new Error('geo-empty');
    }).catch(function () {
      return fetchGeoJson(IPAPI_URL, remainingMs(deadline)).then(function (data) {
        var formatted = parseGeoPayload(data);
        if (formatted) return formatted;
        throw new Error('geo-empty');
      });
    }).then(function (value) {
      localitePromise = null;
      return writeLocalite(value);
    }).catch(function () {
      localitePromise = null;
      return writeLocalite(LOCALITE_UNKNOWN);
    });

    return localitePromise;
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

  function fieldsWithLocalite(localite) {
    var fields = attributionFields();
    fields.localite_estimee = trim(localite) || readLocalite() || LOCALITE_UNKNOWN;
    return fields;
  }

  function readBodyValue(body, key) {
    if (!body) return '';
    try {
      if (typeof FormData !== 'undefined' && body instanceof FormData) return trim(body.get(key));
      if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return trim(body.get(key));
      if (typeof body === 'string') {
        var trimmed = body.replace(/^\s+/, '');
        if (trimmed.charAt(0) === '{') {
          var parsed = JSON.parse(body);
          return parsed && typeof parsed === 'object' ? trim(parsed[key]) : '';
        }
        return trim(new URLSearchParams(body).get(key));
      }
    } catch (e) {}
    return '';
  }

  function formSubjectFromBody(body) {
    var source = readBodyValue(body, 'source').toLowerCase();
    var subject = readBodyValue(body, 'subject');
    var message = readBodyValue(body, 'message');
    var fromName = readBodyValue(body, 'from_name');
    var pageField = readBodyValue(body, 'page');
    var path = currentFormPage();
    if (source === 'exit-popup') return 'Climeo34 / Formulaire / Popup sortie';
    if (/estimation|diagnostic/i.test(subject + ' ' + fromName) || /ESTIMATION RAPIDE/i.test(message)) {
      return 'Climeo34 / Formulaire / Diagnostic';
    }
    if (/installation/i.test(pageField + ' ' + path + ' ' + subject)) return 'Climeo34 / Formulaire / Installation';
    if (/depannage/i.test(path + ' ' + pageField + ' ' + subject)) return 'Climeo34 / Formulaire / Rappel';
    return 'Climeo34 / Formulaire / Devis';
  }

  function applyStandardIdentity(body) {
    if (!body) return body;
    var subject = formSubjectFromBody(body);
    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      body.set('subject', subject);
      body.set('from_name', FROM_NAME);
      return body;
    }
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) {
      body.set('subject', subject);
      body.set('from_name', FROM_NAME);
      return body;
    }
    if (typeof body === 'string') {
      var trimmed = body.replace(/^\s+/, '');
      if (trimmed.charAt(0) === '{') {
        try {
          var parsed = JSON.parse(body);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            parsed.subject = subject;
            parsed.from_name = FROM_NAME;
            return JSON.stringify(parsed);
          }
        } catch (e) {}
        return body;
      }
      if (body.indexOf('=') !== -1) {
        var params = new URLSearchParams(body);
        params.set('subject', subject);
        params.set('from_name', FROM_NAME);
        return params.toString();
      }
    }
    return body;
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

  function isManagedField(name) {
    return FIELD_ORDER.indexOf(name) !== -1;
  }

  function orderedManagedFields(fields) {
    var ordered = [];
    for (var i = 0; i < FIELD_ORDER.length; i++) {
      var key = FIELD_ORDER[i];
      if (fields[key] != null && fields[key] !== '') ordered.push([key, fields[key]]);
    }
    return ordered;
  }

  function assignMissing(target, fields) {
    Object.keys(fields).forEach(function (key) {
      if (target[key] == null || target[key] === '') target[key] = fields[key];
    });
    return target;
  }

  function injectFormData(body, fields) {
    var next = new FormData();
    body.forEach(function (value, key) {
      if (!isManagedField(key)) next.append(key, value);
    });
    orderedManagedFields(fields).forEach(function (pair) {
      next.append(pair[0], pair[1]);
    });
    body.forEach(function (value, key) {
      if (isManagedField(key) && (fields[key] == null || fields[key] === '') && trim(value) !== '') {
        next.append(key, value);
      }
    });
    return next;
  }

  function injectUrlSearchParams(body, fields) {
    var next = new URLSearchParams();
    body.forEach(function (value, key) {
      if (!isManagedField(key)) next.append(key, value);
    });
    orderedManagedFields(fields).forEach(function (pair) {
      next.append(pair[0], pair[1]);
    });
    body.forEach(function (value, key) {
      if (isManagedField(key) && (fields[key] == null || fields[key] === '') && trim(value) !== '') {
        next.append(key, value);
      }
    });
    return next;
  }

  function injectJsonBody(body, fields) {
    try {
      var parsed = JSON.parse(body);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return body;
      var next = {};
      Object.keys(parsed).forEach(function (key) {
        if (!isManagedField(key)) next[key] = parsed[key];
      });
      orderedManagedFields(fields).forEach(function (pair) {
        next[pair[0]] = pair[1];
      });
      Object.keys(parsed).forEach(function (key) {
        if (isManagedField(key) && (next[key] == null || next[key] === '') && parsed[key] != null && parsed[key] !== '') {
          next[key] = parsed[key];
        }
      });
      assignMissing(next, fields);
      return JSON.stringify(next);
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

  function sendInjected(originalFetch, context, input, init, fields) {
    var nextInit = init ? Object.assign({}, init) : {};

    if (nextInit.body != null) {
      nextInit.body = applyStandardIdentity(injectBody(nextInit.body, fields));
      return originalFetch.call(context, input, nextInit);
    }

    if (typeof Request !== 'undefined' && input instanceof Request) {
      return input.clone().text().then(function (text) {
        var injected = applyStandardIdentity(injectBody(text, fields));
        var rebuilt = new Request(input, { body: injected });
        return originalFetch.call(window, rebuilt, init);
      });
    }

    return originalFetch.call(context, input, init);
  }

  function wrapFetch() {
    if (typeof window.fetch !== 'function' || window.fetch.__climeoLeadWrapped) return;
    var originalFetch = window.fetch;
    var wrappedFetch = function (input, init) {
      var url = requestUrl(input);
      if (!isWeb3FormsUrl(url)) return originalFetch.apply(window, arguments);

      var context = this;
      return lookupLocalite().then(function (localite) {
        return sendInjected(originalFetch, context, input, init, fieldsWithLocalite(localite));
      }, function () {
        return sendInjected(originalFetch, context, input, init, fieldsWithLocalite(LOCALITE_UNKNOWN));
      });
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

  function injectFormFields(form, localite) {
    if (!isWeb3Form(form)) return;
    var fields = fieldsWithLocalite(localite);
    Object.keys(fields).forEach(function (key) {
      upsertHidden(form, key, fields[key]);
    });
    upsertHidden(form, 'subject', formSubjectFromBody(new FormData(form)));
    upsertHidden(form, 'from_name', FROM_NAME);
  }

  function parisNow() {
    try {
      return new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Europe/Paris',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }).format(new Date());
    } catch (e) {
      return new Date().toISOString();
    }
  }

  function isObviousBot() {
    try {
      return navigator.webdriver === true;
    } catch (e) {
      return false;
    }
  }

  function clickAlreadySent(kind) {
    try {
      return sessionStorage.getItem(CLICK_STORE_PREFIX + kind) === '1';
    } catch (e) {
      return false;
    }
  }

  function markClickSent(kind) {
    try {
      sessionStorage.setItem(CLICK_STORE_PREFIX + kind, '1');
    } catch (e) {}
  }

  function postClickNotification(payload) {
    var body = new URLSearchParams();
    Object.keys(payload).forEach(function (key) {
      if (payload[key] != null && payload[key] !== '') body.set(key, payload[key]);
    });
    var sent = false;
    if (typeof navigator.sendBeacon === 'function') {
      try {
        sent = navigator.sendBeacon(WEB3_URL, body);
      } catch (e) {
        sent = false;
      }
    }
    if (!sent && nativeFetch) {
      try {
        nativeFetch(WEB3_URL, {
          method: 'POST',
          body: body,
          keepalive: true,
          headers: { Accept: 'application/json' }
        }).catch(function () {});
      } catch (e2) {}
    }
  }

  function clickPayload(kind, el, localite) {
    var data = captureFirstTouch();
    var label = safeText(el) || (el && el.id) || (kind === 'phone' ? 'tel' : 'whatsapp');
    var payload = {
      access_key: WEB3_KEY,
      subject: kind === 'phone' ? 'Climeo34 / Appel téléphonique' : 'Climeo34 / WhatsApp',
      from_name: FROM_NAME,
      type: kind === 'phone' ? 'Appel téléphonique' : 'WhatsApp',
      canal: resolveCanal(data),
      page: currentFormPage(),
      page_entree: data.page_entree || currentEntryPage(),
      referrer: data.referrer || 'direct',
      cta_label: label,
      cta_clique: label,
      heure: parisNow(),
      localite_estimee: trim(localite) || LOCALITE_UNKNOWN
    };
    for (var i = 0; i < PARAM_KEYS.length; i++) {
      var key = PARAM_KEYS[i];
      if (trim(data[key])) payload[key] = data[key];
    }
    return payload;
  }

  function notifyContactClick(kind, el) {
    if (isObviousBot()) return;
    if (clickAlreadySent(kind)) return;
    markClickSent(kind);

    var cached = readLocalite();
    if (cached) {
      postClickNotification(clickPayload(kind, el, cached));
      return;
    }

    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      postClickNotification(clickPayload(kind, el, readLocalite() || LOCALITE_UNKNOWN));
    }, CLICK_LOCALITE_WAIT_MS);

    lookupLocalite().then(function (localite) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      postClickNotification(clickPayload(kind, el, localite));
    }, function () {
      if (done) return;
      done = true;
      clearTimeout(timer);
      postClickNotification(clickPayload(kind, el, LOCALITE_UNKNOWN));
    });
  }

  function resumeSubmit(form) {
    try {
      if (typeof form.requestSubmit === 'function') {
        form.requestSubmit();
        return;
      }
    } catch (e) {}
    try {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    } catch (e2) {
      try { form.submit(); } catch (e3) {}
    }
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
      var form = event.target;
      if (!isWeb3Form(form)) return;
      if (form.getAttribute('data-climeo-localite-ready') === '1') {
        form.removeAttribute('data-climeo-localite-ready');
        injectFormFields(form);
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
      lookupLocalite().then(function (localite) {
        injectFormFields(form, localite);
        form.setAttribute('data-climeo-localite-ready', '1');
        resumeSubmit(form);
      }, function () {
        injectFormFields(form, LOCALITE_UNKNOWN);
        form.setAttribute('data-climeo-localite-ready', '1');
        resumeSubmit(form);
      });
    }, true);
  }

  function bindCtas() {
    document.addEventListener('click', function (event) {
      var el = event.target && event.target.closest && event.target.closest('a,button');
      if (!el) return;
      var href = el.getAttribute('href') || '';
      if (el.tagName === 'A' && isWhatsAppHref(href)) decorateWhatsAppLink(el);
      if (isFormCta(el)) rememberCta(el);
      if (el.tagName === 'A' && /^tel:/i.test(href)) notifyContactClick('phone', el);
      else if (el.tagName === 'A' && isWhatsAppHref(href)) notifyContactClick('whatsapp', el);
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
