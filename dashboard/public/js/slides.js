// 4-slide GSAP deck: arrows / space / click to move, 1-4 or #n to jump, N for speaker notes, F for fullscreen.
(function () {
  'use strict';
  var stage = document.getElementById('stage');
  var slides = Array.prototype.slice.call(stage.querySelectorAll('.slide'));
  var dotsEl = document.getElementById('dots');
  var barFill = document.querySelector('#bar i');
  var notes = document.getElementById('notes');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var current = -1, tl = null, trans = null, counters = [];

  function fit() {
    var s = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    gsap.set(stage, { scale: s });
  }

  // Count-up for every .num: text already holds the final value, so it is also right if scripts are slow.
  function countUps(slide) {
    slide.querySelectorAll('.num').forEach(function (el) {
      var to = parseFloat(el.dataset.to), dec = parseInt(el.dataset.dec || '0', 10), suffix = el.dataset.suffix || '';
      var o = { v: 0 };
      if (reduce) return;
      counters.push(o);
      el.textContent = (0).toFixed(dec) + suffix;
      gsap.to(o, { v: to, duration: 1.4, ease: 'power2.out', delay: 0.35,
        onUpdate: function () { el.textContent = o.v.toFixed(dec) + suffix; },
        onComplete: function () { el.textContent = to.toFixed(dec) + suffix; } });
    });
  }

  function enter(slide) {
    var items = slide.querySelectorAll('.g-in');
    if (reduce) { gsap.set(items, { clearProps: 'all' }); return gsap.timeline(); }
    var t = gsap.timeline();
    t.fromTo(items, { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 0.6, ease: 'power3.out', stagger: 0.14 }, 0.1);
    var h1 = slide.querySelector('h1');
    if (h1) t.fromTo(h1, { scale: 0.94, transformOrigin: 'left center' }, { scale: 1, duration: 0.9, ease: 'back.out(1.6)' }, 0.1);
    slide.querySelectorAll('figure img').forEach(function (img, i) {
      t.fromTo(img, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.0, ease: 'power2.inOut', clearProps: 'clipPath' }, 0.45 + i * 0.25);
    });
    slide.querySelectorAll('.card').forEach(function (c, i) {
      t.fromTo(c.querySelector('.btn'), { scale: 0.85, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2)' }, 1.1 + i * 0.15);
    });
    return t;
  }

  function show(n, dir) {
    n = Math.max(0, Math.min(slides.length - 1, n));
    if (n === current) return;
    var next = slides[n], prev = slides[current];
    if (trans) { trans.progress(1); trans = null; }          // a quick second key press finishes the running slide change first
    if (tl) tl.kill();
    counters.forEach(function (o) { gsap.killTweensOf(o); }); counters = [];
    next.classList.add('is-active');
    var done = function () {
      if (prev) { prev.classList.remove('is-active'); gsap.set(prev, { clearProps: 'all' }); }
      gsap.set(next, { clearProps: 'zIndex,transform' });
    };
    if (prev && !reduce) {
      var d = dir || (n > current ? 1 : -1);
      trans = gsap.timeline({ onComplete: done });
      trans.set(next, { xPercent: 100 * d, zIndex: 2 }, 0)
        .to(prev, { xPercent: -30 * d, opacity: 0.4, duration: 0.7, ease: 'power3.inOut' }, 0)
        .to(next, { xPercent: 0, duration: 0.7, ease: 'power3.inOut' }, 0);
    } else done();
    current = n;
    stage.classList.toggle('on-title', n === 0);
    gsap.set(next.querySelectorAll('.g-in'), { opacity: reduce ? 1 : 0 });
    tl = enter(next); countUps(next);
    gsap.to(barFill, { width: ((n + 1) / slides.length * 100) + '%', duration: 0.6, ease: 'power2.out' });
    Array.prototype.forEach.call(dotsEl.children, function (b, i) { b.classList.toggle('on', i === n); });
    document.getElementById('notes-time').textContent = 'Slide ' + (n + 1) + ' of ' + slides.length + ' \u00b7 about ' + next.dataset.time;
    document.getElementById('notes-text').textContent = next.dataset.notes || '';
    if (history.replaceState) history.replaceState(null, '', '#' + (n + 1));
  }

  slides.forEach(function (s, i) {
    var b = document.createElement('button');
    b.type = 'button'; b.setAttribute('aria-label', 'Slide ' + (i + 1));
    b.addEventListener('click', function (e) { e.stopPropagation(); show(i); });
    dotsEl.appendChild(b);
  });

  var go = function (d) { show(current + d, d); };
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (k === 'ArrowRight' || k === 'ArrowDown' || k === 'PageDown' || k === ' ' || k === 'Enter') { e.preventDefault(); go(1); }
    else if (k === 'ArrowLeft' || k === 'ArrowUp' || k === 'PageUp' || k === 'Backspace') { e.preventDefault(); go(-1); }
    else if (k === 'Home') show(0, -1);
    else if (k === 'End') show(slides.length - 1, 1);
    else if (k >= '1' && k <= String(slides.length)) show(Number(k) - 1);
    else if (k === 'n' || k === 'N') notes.hidden = !notes.hidden;
    else if (k === 'f' || k === 'F') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); }
  });
  // Click anywhere but a link moves on; a click on the left edge moves back.
  document.addEventListener('click', function (e) {
    if (e.target.closest('a, button, #notes')) return;
    go(e.clientX < window.innerWidth * 0.15 ? -1 : 1);
  });
  window.addEventListener('resize', fit);
  window.addEventListener('hashchange', function () { var n = parseInt(location.hash.slice(1), 10); if (n) show(n - 1); });

  fit();
  var start = parseInt(location.hash.slice(1), 10);
  show(start ? start - 1 : 0);
})();
