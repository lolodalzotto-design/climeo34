/* Climeo34 — origine des leads pour les e-mails Web3Forms.
 * First-touch en sessionStorage (pas de cookie, indépendant du consentement GA4).
 * N'envoie aucune donnée vers Analytics.
 */
(function () {
  'use strict';

  if (window.__climeoLeadAttribution) return;
  window.__climeoLeadAttribution = true;

  var STORAGE_KEY = 'climeo34_lead_attribution';
  var PARAM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
  var memoryStore = null;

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
    return fields;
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

  function bindForms() {
    document.addEventListener('submit', function (event) {
      injectFormFields(event.target);
    }, true);
  }

  captureFirstTouch();
  wrapFetch();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindForms);
  else bindForms();

  window.climeoLeadAttribution = {
    capture: captureFirstTouch,
    fields: attributionFields,
    canal: function () { return resolveCanal(captureFirstTouch()); }
  };
})();
