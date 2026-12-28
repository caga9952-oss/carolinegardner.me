/* Shared behaviour: mobile menu, lightbox, in-page rail highlighting. */
(function () {
  'use strict';

  /* ---- Mobile navigation ------------------------------------------------ */
  var toggle = document.querySelector('.nav__toggle');
  if (toggle) {
    var panels = [document.getElementById('nav-menu'), document.getElementById('nav-contact')];
    var sync = function () {
      var small = window.matchMedia('(max-width: 900px)').matches;
      var open = toggle.getAttribute('aria-expanded') === 'true';
      panels.forEach(function (p) { if (p) { p.hidden = small && !open; } });
    };
    toggle.addEventListener('click', function () {
      toggle.setAttribute('aria-expanded', toggle.getAttribute('aria-expanded') === 'true' ? 'false' : 'true');
      sync();
    });
    window.addEventListener('resize', sync);
    sync();
  }

  /* ---- Lightbox for enlargeable figures --------------------------------- */
  var zoomables = document.querySelectorAll('[data-zoom]');
  if (zoomables.length) {
    var box = document.createElement('div');
    box.className = 'lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', 'Enlarged figure');
    box.innerHTML =
      '<button type="button" class="lightbox__close">Close</button>' +
      '<img alt="">' +
      '<p class="lightbox__cap"></p>';
    document.body.appendChild(box);

    var img = box.querySelector('img');
    var cap = box.querySelector('.lightbox__cap');
    var closeBtn = box.querySelector('.lightbox__close');
    var lastFocus = null;

    var close = function () {
      box.classList.remove('is-open');
      img.removeAttribute('src');
      if (lastFocus) { lastFocus.focus(); }
    };

    var open = function (el) {
      lastFocus = el;
      img.src = el.getAttribute('data-zoom');
      img.alt = el.getAttribute('data-zoom-alt') || el.getAttribute('alt') || '';
      cap.textContent = el.getAttribute('data-zoom-cap') || '';
      box.classList.add('is-open');
      closeBtn.focus();
    };

    zoomables.forEach(function (el) {
      el.classList.add('zoom');
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.addEventListener('click', function () { open(el); });
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(el); }
      });
    });

    closeBtn.addEventListener('click', close);
    box.addEventListener('click', function (e) { if (e.target === box) { close(); } });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && box.classList.contains('is-open')) { close(); }
    });
  }

  /* ---- Rail: highlight the section being read --------------------------- */
  var railLinks = document.querySelectorAll('.rail a');
  if (railLinks.length && 'IntersectionObserver' in window) {
    var map = {};
    var targets = [];
    railLinks.forEach(function (a) {
      var id = a.getAttribute('href').slice(1);
      var el = document.getElementById(id);
      if (el) { map[id] = a; targets.push(el); }
    });
    var seen = {};
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) { seen[entry.target.id] = entry.isIntersecting; });
      var current = null;
      targets.forEach(function (t) { if (seen[t.id] && !current) { current = t.id; } });
      if (current) {
        railLinks.forEach(function (a) { a.classList.remove('is-active'); });
        if (map[current]) { map[current].classList.add('is-active'); }
      }
    }, { rootMargin: '-80px 0px -65% 0px', threshold: 0 });
    targets.forEach(function (t) { observer.observe(t); });
  }
})();
