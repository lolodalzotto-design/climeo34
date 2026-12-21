/* Climeo34 — interactions V2 pages villes, blog, confidentialité */
(function () {
  "use strict";

  var root = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var nav = document.getElementById("nav");

  function revealAll() {
    document.querySelectorAll(".v2-reveal, .reveal, .fade-up").forEach(function (el) {
      el.classList.add("visible");
      el.classList.add("in");
    });
  }

  function onScroll() {
    var y = window.scrollY || 0;
    if (nav) {
      nav.classList.toggle("is-condensed", y > 18);
      nav.classList.toggle("scrolled", y > 18);
    }
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    document.querySelectorAll(".nav-links.open, .navlinks.open").forEach(function (menu) {
      menu.classList.remove("open");
    });
  });

  function buildToc() {
    var article = document.querySelector("body.pages-v2 .article");
    if (!article || article.querySelector(".article-toc")) return;
    var headings = Array.prototype.slice.call(article.querySelectorAll("h2"));
    if (headings.length < 3) return;
    headings.forEach(function (heading, index) {
      if (!heading.id) heading.id = "section-" + (index + 1);
    });
    var navToc = document.createElement("nav");
    navToc.className = "article-toc";
    navToc.setAttribute("aria-label", "Sommaire");
    var title = document.createElement("strong");
    title.textContent = "Sommaire";
    var list = document.createElement("ol");
    headings.forEach(function (heading) {
      var item = document.createElement("li");
      var link = document.createElement("a");
      link.href = "#" + heading.id;
      link.textContent = heading.textContent.trim();
      item.appendChild(link);
      list.appendChild(item);
    });
    navToc.appendChild(title);
    navToc.appendChild(list);
    var lead = article.querySelector(".lead");
    var figure = article.querySelector("figure");
    if (document.body.classList.contains("blog-article-proto") && figure && figure.nextSibling) {
      article.insertBefore(navToc, figure.nextSibling);
    } else if (lead && lead.nextSibling) {
      article.insertBefore(navToc, lead.nextSibling);
    } else {
      article.insertBefore(navToc, article.firstChild);
    }
  }

  if (document.body.classList.contains("blog-article") || document.body.classList.contains("legal-page")) {
    buildToc();
  }

  if (reduce) {
    revealAll();
    root.classList.add("v2-ready");
    return;
  }

  root.classList.add("v2-motion");
  var targets = document.querySelectorAll(".v2-reveal, .prob-card, .price-card, .avis, .card, .featured, .guide");
  targets.forEach(function (el) { el.classList.add("v2-reveal"); });

  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("visible");
        entry.target.classList.add("in");
        io.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    targets.forEach(function (el) { io.observe(el); });
  } else {
    revealAll();
  }

  window.setTimeout(revealAll, 1800);
  root.classList.add("v2-ready");
})();
