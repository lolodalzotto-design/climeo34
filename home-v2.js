/* Climeo34 — interactions d'accueil V2 */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nav = document.getElementById('nav');
  var progress = document.getElementById('scroll-progress');

  function revealAll() {
    document.querySelectorAll('.fade-up, .fade-left, .fade-right, .scale-in, .v2-reveal').forEach(function (el) {
      el.classList.add('visible');
    });
  }

  function onScroll() {
    var y = window.scrollY || 0;
    if (nav) nav.classList.toggle('is-condensed', y > 18);
    if (progress) {
      var max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      progress.style.width = ((y / max) * 100).toFixed(2) + '%';
    }
  }

  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      onScroll();
      ticking = false;
    });
  }, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();

  function bindSlider(slider, before, handle) {
    if (!slider || !before || !handle) return;
    var img = before.querySelector('img');
    var dragging = false;

    function syncWidth() {
      var width = slider.offsetWidth;
      if (!width) return;
      var w = width + 'px';
      slider.style.setProperty('--hero-ba-width', w);
      if (img) img.style.width = w;
    }

    function setPos(clientX) {
      var rect = slider.getBoundingClientRect();
      var pct = Math.max(4, Math.min(96, ((clientX - rect.left) / rect.width) * 100));
      before.style.width = pct + '%';
      handle.style.left = pct + '%';
    }

    syncWidth();
    window.addEventListener('resize', syncWidth);
    window.addEventListener('pageshow', syncWidth);
    if (img) {
      if (img.complete) syncWidth();
      else img.addEventListener('load', syncWidth);
    }
    slider.addEventListener('mousedown', function (e) { dragging = true; setPos(e.clientX); e.preventDefault(); });
    document.addEventListener('mouseup', function () { dragging = false; });
    document.addEventListener('mousemove', function (e) { if (dragging) setPos(e.clientX); });
    slider.addEventListener('touchstart', function (e) { dragging = true; setPos(e.touches[0].clientX); }, { passive: true });
    document.addEventListener('touchend', function () { dragging = false; });
    document.addEventListener('touchmove', function (e) { if (dragging) setPos(e.touches[0].clientX); }, { passive: true });

    if (!reduce) {
      before.style.transition = 'width 1.05s cubic-bezier(.16,1,.3,1)';
      handle.style.transition = 'left 1.05s cubic-bezier(.16,1,.3,1)';
      requestAnimationFrame(function () {
        before.style.width = '68%';
        handle.style.left = '68%';
      });
      window.setTimeout(function () {
        before.style.width = '48%';
        handle.style.left = '48%';
      }, 1100);
      window.setTimeout(function () {
        before.style.transition = '';
        handle.style.transition = '';
      }, 2200);
    }
  }

  function revealHeroImage() {
    var wrap = document.getElementById('hero-image-wrap');
    if (!wrap) return;
    wrap.style.opacity = '1';
    wrap.style.animation = 'none';
  }

  revealHeroImage();
  window.addEventListener('pageshow', revealHeroImage);

  bindSlider(
    document.getElementById('hero-ba'),
    document.getElementById('hero-ba-before'),
    document.getElementById('hero-ba-handle')
  );

  function animateStat(el) {
    var raw = (el.getAttribute('data-count') || el.textContent || '').trim();
    var match = raw.match(/-?\d+(?:[.,]\d+)?/);
    if (!match) return;
    var target = parseFloat(match[0].replace(',', '.'));
    var prefix = raw.slice(0, match.index);
    var suffix = raw.slice(match.index + match[0].length);
    var decimals = (match[0].split(/[.,]/)[1] || '').length;
    var start = performance.now();
    var duration = 1100;
    function frame(now) {
      var t = Math.min(1, (now - start) / duration);
      var eased = 1 - Math.pow(1 - t, 3);
      var value = (target * eased).toFixed(decimals).replace('.', ',');
      el.textContent = prefix + value + suffix;
      if (t < 1) requestAnimationFrame(frame);
      else el.textContent = raw;
    }
    requestAnimationFrame(frame);
  }

  if (!reduce && 'IntersectionObserver' in window) {
    var statIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        animateStat(entry.target);
        statIo.unobserve(entry.target);
      });
    }, { threshold: 0.5 });
    document.querySelectorAll('.aa-stat-val').forEach(function (el) {
      el.setAttribute('data-count', el.textContent.trim());
      statIo.observe(el);
    });
  }

  if (reduce) {
    revealAll();
    root.classList.add('v2-ready');
    return;
  }

  root.classList.add('v2-motion');
  var targets = document.querySelectorAll('.fade-up, .fade-left, .fade-right, .scale-in, .v2-reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('visible');
        io.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    targets.forEach(function (el) { io.observe(el); });
  } else {
    revealAll();
  }

  window.setTimeout(revealAll, 1600);
  root.classList.add('v2-ready');
})();
