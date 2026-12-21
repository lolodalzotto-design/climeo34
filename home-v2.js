/* Climeo34 — animations d'accueil V2
 * CSS + IntersectionObserver, sans dépendance.
 * Le contenu reste visible si le JS est lent ou absent.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nav = document.getElementById('nav');
  var progress = document.getElementById('scroll-progress');
  var heroMedia = document.getElementById('hero-image-wrap');
  var hero = document.getElementById('hero');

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
    if (!reduce && heroMedia && hero) {
      var rect = hero.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight) {
        var p = Math.max(0, Math.min(1, (window.innerHeight - rect.top) / (window.innerHeight + rect.height)));
        var shift = (p - 0.35) * (window.innerWidth < 901 ? 18 : 36);
        heroMedia.style.setProperty('--v2-parallax', shift.toFixed(2) + 'px');
      }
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
