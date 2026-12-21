/* Climeo34 — comportements communs de la navbar unifiée */
(function () {
  "use strict";

  function closeMenus() {
    document.querySelectorAll(".nav-links.open, .navlinks.open").forEach(function (menu) {
      menu.classList.remove("open");
    });
    document.querySelectorAll(".nav-burger, .burger").forEach(function (btn) {
      if (btn.hasAttribute("aria-expanded")) btn.setAttribute("aria-expanded", "false");
    });
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeMenus();
  });

  document.querySelectorAll("#nav a, .service-switch a").forEach(function (link) {
    link.addEventListener("click", closeMenus);
  });
})();
