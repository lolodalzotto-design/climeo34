/* Climeo34 — bandeau de consentement RGPD / ePrivacy + Google Consent Mode v2.
   Le défaut « denied » (url_passthrough, ads_data_redaction) reste dans le <head>,
   avant le chargement de gtag. Ce fichier n'affiche que le choix et met à jour le consentement. */
(function () {
  'use strict';

  if (window.__climeoConsentInit) return;
  window.__climeoConsentInit = true;

  var STORAGE_KEY = 'cookies';
  var GA4_ID = 'G-JSCNCLBQEB';
  var CLARITY_ID = 'zwj259hrs9';
  var CONSENT_WAIT_MS = 650;
  var bootedAt = Date.now();
  /* Déjà accordé avant le config gtag : le page_view automatique part en granted. */
  var ga4GrantedPageViewSent = readChoice() === 'accepted';
  var GRANTED = {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'granted',
    analytics_storage: 'granted'
  };
  var DENIED = {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied'
  };

  function readChoice() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  }

  function writeChoice(value) {
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch (e) {}
  }

  function updateConsent(state) {
    if (typeof window.gtag !== 'function') return;
    window.gtag('consent', 'update', state);
  }

  /* Microsoft Clarity : uniquement après accord cookies (localStorage ou clic Accepter).
     Le snippet officiel n'est injecté qu'une fois, même si le script est réexécuté. */
  function loadClarity() {
    if (window.__climeoClarityLoaded) return;
    if (document.querySelector && document.querySelector('script[src*="clarity.ms/tag/' + CLARITY_ID + '"]')) {
      window.__climeoClarityLoaded = true;
      return;
    }
    window.__climeoClarityLoaded = true;
    (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "zwj259hrs9");
  }

  function loadClarityIfAccepted() {
    if (readChoice() === 'accepted') loadClarity();
  }

  /* Le page_view initial part souvent en denied (G100). Après un accord,
     GA4 n'en renvoie pas un autre tout seul : on en émet un, vers GA4 seulement.
     Pas de second envoi si la visite était déjà en mode accordé. */
  function sendGrantedPageView() {
    if (ga4GrantedPageViewSent) return;
    if (typeof window.gtag !== 'function') return;
    ga4GrantedPageViewSent = true;
    window.gtag('event', 'page_view', {
      send_to: GA4_ID,
      page_title: document.title,
      page_location: window.location.href,
      page_path: window.location.pathname + window.location.search
    });
  }

  function injectStyles() {
    if (document.getElementById('climeo-consent-styles')) return;
    var style = document.createElement('style');
    style.id = 'climeo-consent-styles';
    style.textContent = [
      '#cookie-banner.climeo-consent{',
      'position:fixed!important;left:50%!important;right:auto!important;top:auto!important;',
      'bottom:calc(16px + env(safe-area-inset-bottom))!important;',
      'transform:translateX(-50%)!important;',
      'width:min(440px,calc(100vw - 24px))!important;max-width:440px!important;margin:0!important;',
      'z-index:10000!important;display:flex!important;flex-direction:column!important;flex-wrap:nowrap!important;',
      'align-items:stretch!important;gap:14px!important;box-sizing:border-box!important;',
      'min-height:0!important;max-height:none!important;height:auto!important;',
      'padding:16px 16px 14px!important;',
      'background:#fff!important;color:#0B1C3F!important;',
      'border:1px solid rgba(0,30,90,.10)!important;border-radius:20px!important;',
      'box-shadow:0 18px 44px rgba(0,30,90,.16),0 4px 14px rgba(0,30,90,.08)!important;',
      'font-family:inherit!important;pointer-events:auto!important;overflow:visible!important;',
      'animation:climeoConsentIn 360ms cubic-bezier(.16,1,.3,1) both!important;',
      '}',
      '@keyframes climeoConsentIn{',
      'from{opacity:0;transform:translateX(-50%) translateY(18px);}',
      'to{opacity:1;transform:translateX(-50%) translateY(0);}',
      '}',
      '#cookie-banner.climeo-consent[hidden]{display:none!important;animation:none!important;}',
      '#cookie-banner.climeo-consent .cookie-head{',
      'display:flex!important;align-items:flex-start!important;gap:12px!important;margin:0!important;',
      '}',
      '#cookie-banner.climeo-consent .cookie-icon{',
      'flex:0 0 auto!important;width:40px!important;height:40px!important;border-radius:12px!important;',
      'display:flex!important;align-items:center!important;justify-content:center!important;',
      'background:#E0F3FF!important;color:#001E5A!important;',
      '}',
      '#cookie-banner.climeo-consent .cookie-icon svg{width:22px!important;height:22px!important;display:block!important;}',
      '#cookie-banner.climeo-consent .cookie-copy{flex:1 1 auto!important;min-width:0!important;}',
      '#cookie-banner.climeo-consent .cookie-title{',
      'margin:0 0 4px!important;padding:0!important;',
      'font-family:inherit!important;font-size:16px!important;line-height:1.3!important;',
      'font-weight:700!important;color:#001E5A!important;letter-spacing:0!important;',
      '}',
      '#cookie-banner.climeo-consent .cookie-copy .cookie-text + .cookie-text{margin-top:6px!important;}',
      '#cookie-banner.climeo-consent .cookie-text,',
      '#cookie-banner.climeo-consent p{',
      'flex:none!important;min-width:0!important;margin:0!important;padding:0!important;',
      'display:block!important;align-items:unset!important;gap:0!important;',
      'font-size:14px!important;line-height:1.45!important;font-weight:400!important;color:#3D5270!important;',
      'white-space:normal!important;text-align:left!important;',
      '}',
      '#cookie-banner.climeo-consent a{',
      'flex:none!important;color:#001E5A!important;font-size:14px!important;font-weight:600!important;',
      'text-decoration:underline!important;text-underline-offset:2px!important;',
      '}',
      '#cookie-banner.climeo-consent .cookie-btns{',
      'display:flex!important;flex:none!important;flex-wrap:nowrap!important;gap:8px!important;',
      'margin:0!important;width:100%!important;',
      '}',
      '#cookie-banner.climeo-consent .btn-cookie-ok,',
      '#cookie-banner.climeo-consent .btn-cookie-no{',
      'appearance:none!important;-webkit-appearance:none!important;box-sizing:border-box!important;',
      'flex:1 1 0!important;height:46px!important;min-height:46px!important;',
      'width:auto!important;min-width:0!important;padding:0 12px!important;margin:0!important;',
      'border-radius:12px!important;',
      'font-family:inherit!important;font-size:15px!important;font-weight:700!important;line-height:1!important;',
      'letter-spacing:0!important;cursor:pointer!important;white-space:nowrap!important;',
      'display:inline-flex!important;align-items:center!important;justify-content:center!important;',
      'transition:background-color .18s ease,border-color .18s ease,color .18s ease,filter .18s ease!important;',
      '}',
      '#cookie-banner.climeo-consent .btn-cookie-ok{',
      'background:#001E5A!important;color:#fff!important;border:1.5px solid #001E5A!important;',
      '}',
      '#cookie-banner.climeo-consent .btn-cookie-no{',
      'background:#fff!important;color:#001E5A!important;border:1.5px solid #001E5A!important;',
      '}',
      '#cookie-banner.climeo-consent .btn-cookie-ok:hover{background:#000D33!important;border-color:#000D33!important;}',
      '#cookie-banner.climeo-consent .btn-cookie-no:hover{background:#E0F3FF!important;}',
      '#cookie-banner.climeo-consent .btn-cookie-ok:focus-visible,',
      '#cookie-banner.climeo-consent .btn-cookie-no:focus-visible,',
      '#cookie-banner.climeo-consent a:focus-visible,',
      'a.cookie-settings-link:focus-visible{outline:2px solid #176F9E!important;outline-offset:2px!important;}',
      'html.consent-open{scroll-padding-bottom:var(--consent-h,180px);}',
      'html.consent-open body{padding-bottom:calc(var(--consent-h,180px) + 8px)!important;}',
      'html.consent-open #mobile-cta-bar,',
      'html.consent-open #climeo-contact-dock,',
      'html.consent-open .climeo-contact-dock{',
      'bottom:calc(12px + var(--consent-h,180px))!important;',
      '}',
      'a.cookie-settings-link{cursor:pointer;}',
      '@media (max-width:480px){',
      '#cookie-banner.climeo-consent{',
      'width:calc(100vw - 24px)!important;padding:14px 14px 12px!important;gap:12px!important;',
      'bottom:calc(12px + env(safe-area-inset-bottom))!important;border-radius:18px!important;',
      '}',
      '#cookie-banner.climeo-consent .cookie-title{font-size:16px!important;}',
      '#cookie-banner.climeo-consent .cookie-text,',
      '#cookie-banner.climeo-consent p,',
      '#cookie-banner.climeo-consent a{font-size:13.5px!important;line-height:1.4!important;}',
      '#cookie-banner.climeo-consent .btn-cookie-ok,#cookie-banner.climeo-consent .btn-cookie-no{',
      'height:46px!important;min-height:46px!important;font-size:15px!important;}',
      '}',
      '@media (prefers-reduced-motion:reduce){',
      '#cookie-banner.climeo-consent{animation:none!important;opacity:1!important;',
      'transform:translateX(-50%)!important;}',
      '#cookie-banner.climeo-consent .btn-cookie-ok,',
      '#cookie-banner.climeo-consent .btn-cookie-no{transition:none!important;}',
      '}'
    ].join('');
    document.head.appendChild(style);
  }

  function privacyHref() {
    if (document.getElementById('confidentialite')) return '#confidentialite';
    return '/confidentialite/';
  }

  function onPrivacyClick(event) {
    var block = document.getElementById('confidentialite');
    if (!block || typeof window.openMentions !== 'function') return;
    event.preventDefault();
    window.openMentions();
    window.setTimeout(function () {
      try { block.scrollIntoView({ block: 'center' }); } catch (e) {}
    }, 40);
  }

  function syncOffset() {
    var banner = document.getElementById('cookie-banner');
    var root = document.documentElement;
    if (!banner || banner.hasAttribute('hidden')) {
      root.classList.remove('consent-open');
      root.style.removeProperty('--consent-h');
      return;
    }
    var rect = banner.getBoundingClientRect();
    var occupied = Math.max(0, Math.ceil(window.innerHeight - rect.top));
    root.style.setProperty('--consent-h', occupied + 'px');
    root.classList.add('consent-open');
  }

  function hideBanner() {
    var banner = document.getElementById('cookie-banner');
    if (banner) banner.setAttribute('hidden', '');
    syncOffset();
  }

  function showBanner() {
    var banner = ensureBanner();
    banner.removeAttribute('hidden');
    syncOffset();
    window.requestAnimationFrame(syncOffset);
  }

  function choose(value) {
    var alreadyGranted = ga4GrantedPageViewSent;
    writeChoice(value);
    updateConsent(value === 'accepted' ? GRANTED : DENIED);
    if (value === 'accepted') loadClarity();
    if (value === 'accepted' && !alreadyGranted) {
      /* Si gtag n'a pas encore envoyé le hit, le consent update dans la file
         fait partir le page_view automatique en granted. On n'en ajoute un
         que lorsque ce premier hit est déjà parti en denied. */
      var stillPending = !window.google_tag_manager || (Date.now() - bootedAt) <= CONSENT_WAIT_MS;
      if (stillPending) ga4GrantedPageViewSent = true;
      else sendGrantedPageView();
    }
    hideBanner();
  }

  function ensureBanner() {
    var existing = document.getElementById('cookie-banner');
    if (existing && existing.classList.contains('climeo-consent')) return existing;
    if (existing) existing.parentNode.removeChild(existing);

    var banner = document.createElement('div');
    banner.id = 'cookie-banner';
    banner.className = 'climeo-consent';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-modal', 'false');
    banner.setAttribute('aria-labelledby', 'cookie-title');
    banner.setAttribute('aria-describedby', 'cookie-text');
    banner.innerHTML = [
      '<div class="cookie-head">',
      '<span class="cookie-icon" aria-hidden="true">',
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">',
      '<path d="M12 3.2c.4 1.7-.2 3.1-1.5 4.1"/>',
      '<circle cx="12" cy="13" r="8"/>',
      '<circle cx="9.2" cy="11.2" r=".9" fill="currentColor" stroke="none"/>',
      '<circle cx="13.6" cy="10.4" r=".8" fill="currentColor" stroke="none"/>',
      '<circle cx="11.4" cy="15.2" r=".9" fill="currentColor" stroke="none"/>',
      '<circle cx="15.1" cy="14.3" r=".7" fill="currentColor" stroke="none"/>',
      '</svg></span>',
      '<div class="cookie-copy">',
      '<p class="cookie-title" id="cookie-title">Un petit cookie ?</p>',
      '<p class="cookie-text" id="cookie-text">Ces cookies de mesure d’audience et de publicité nous aident à comprendre comment le site est utilisé, à l’améliorer et à mieux vous servir.</p>',
      '<p class="cookie-text"><a class="cookie-policy" href="', privacyHref(), '">Politique de confidentialité</a></p>',
      '</div></div>',
      '<div class="cookie-btns">',
      '<button type="button" class="btn-cookie-no" id="cookie-refuse">Refuser</button>',
      '<button type="button" class="btn-cookie-ok" id="cookie-accept">Accepter</button>',
      '</div>'
    ].join('');
    document.body.appendChild(banner);

    var policy = banner.querySelector('.cookie-policy');
    if (policy) policy.addEventListener('click', onPrivacyClick);
    banner.querySelector('#cookie-accept').addEventListener('click', function () { choose('accepted'); });
    banner.querySelector('#cookie-refuse').addEventListener('click', function () { choose('refused'); });
    return banner;
  }

  function addReopenLink() {
    if (document.getElementById('cookie-settings')) return;
    var link = document.createElement('a');
    link.id = 'cookie-settings';
    link.className = 'cookie-settings-link';
    link.href = '#cookies';
    link.textContent = 'Cookies';
    link.addEventListener('click', function (event) {
      event.preventDefault();
      showBanner();
    });

    var nav = document.querySelector('footer .footer-nav, footer nav');
    if (nav) {
      nav.appendChild(link);
      return;
    }
    var footer = document.querySelector('footer');
    if (footer) {
      var slot = footer.querySelector('.footer-copy, .footerline p, .footer-link, p');
      if (slot) {
        slot.appendChild(document.createTextNode(' · '));
        slot.appendChild(link);
      } else {
        footer.appendChild(link);
      }
      return;
    }
    var fallback = document.createElement('p');
    fallback.style.cssText = 'margin:12px;font-size:13px;';
    fallback.appendChild(link);
    document.body.appendChild(fallback);
  }

  function openPrivacyFromHash() {
    if (location.hash !== '#confidentialite') return;
    if (typeof window.openMentions !== 'function') return;
    window.openMentions();
    var block = document.getElementById('confidentialite');
    if (!block) return;
    window.setTimeout(function () {
      try { block.scrollIntoView({ block: 'center' }); } catch (e) {}
    }, 40);
  }

  function init() {
    injectStyles();
    document.querySelectorAll('#cookie-banner').forEach(function (node) {
      if (!node.classList.contains('climeo-consent') && node.parentNode) node.parentNode.removeChild(node);
    });
    addReopenLink();
    var choice = readChoice();
    if (choice === 'accepted' || choice === 'refused') {
      hideBanner();
    } else {
      showBanner();
    }
    openPrivacyFromHash();
    window.addEventListener('resize', syncOffset);
  }

  loadClarityIfAccepted();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
