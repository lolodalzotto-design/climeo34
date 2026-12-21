/* Climeo34 — pages service V2 : le flux d'air est en CSS.
 * home-v2.js gère déjà header, progression et révélations.
 */
(function () {
  'use strict';
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.documentElement.classList.add('v2-reduced');
  }
})();
