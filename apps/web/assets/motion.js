/* Vyago site motion. No libraries. Styles are set through CSSOM only, which the CSP allows. Every part checks that its elements exist, so the inner pages can load this file too. */
(function () {
  'use strict';
  var root = document.documentElement;
  root.classList.add('js');
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) root.classList.add('no-motion');
  var finePointer = window.matchMedia('(pointer: fine)').matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var setVar = function (el, k, v) { el.style.setProperty(k, v); };

  /* ---------- Split headings into words ---------- */
  $$('[data-split]').forEach(function (h) {
    var i = 0;
    var walk = function (node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            var w = document.createElement('span');
            w.className = 'w';
            w.textContent = part;
            setVar(w, '--i', i++);
            frag.appendChild(w);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1) { walk(n); }
      });
    };
    h.setAttribute('aria-label', h.textContent.replace(/\s+/g, ' ').trim());
    walk(h);
    $$('.w', h).forEach(function (w) { w.setAttribute('aria-hidden', 'true'); });
  });

  /* ---------- Counters ---------- */
  var count = function (el) {
    if (el.dataset.done) return;
    el.dataset.done = '1';
    var to = parseFloat(el.dataset.count);
    var dec = parseInt(el.dataset.decimals || '0', 10);
    if (reduce || to === 0) { el.textContent = to.toFixed(dec); return; }
    var start = performance.now(), dur = 1600;
    var tick = function (t) {
      var k = clamp((t - start) / dur, 0, 1);
      var e = 1 - Math.pow(1 - k, 4);
      el.textContent = (to * e).toFixed(dec);
      if (k < 1) requestAnimationFrame(tick);
    };
    el.textContent = (0).toFixed(dec);
    requestAnimationFrame(tick);
  };

  /* ---------- Reveal on scroll ---------- */
  var revealables = $$('.reveal, .split, .tile, [data-count], .trust');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        el.classList.add('in');
        if (el.dataset.count !== undefined) count(el);
        io.unobserve(el);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    revealables.forEach(function (el) { io.observe(el); });
    // Stagger siblings that reveal together
    $$('.stat-grid, .bento, .trust-list').forEach(function (g) {
      Array.prototype.slice.call(g.children).forEach(function (c, n) { setVar(c, '--d', (n * 0.09) + 's'); });
    });
  } else {
    revealables.forEach(function (el) { el.classList.add('in'); if (el.dataset.count !== undefined) count(el); });
  }

  /* ---------- Header: scrolled state, hide on scroll down, menu ---------- */
  var header = $('header.site');
  var progress = $('.progress');
  var menuBtn = $('.menu-btn');
  if (menuBtn && header) {
    menuBtn.addEventListener('click', function () {
      var open = header.classList.toggle('menu-open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    $$('nav.site a', header).forEach(function (a) {
      a.addEventListener('click', function () { header.classList.remove('menu-open'); menuBtn.setAttribute('aria-expanded', 'false'); });
    });
  }

  /* ---------- Element handles for the home page ---------- */
  var heroCopy = $('.hero-copy');
  var heroPhone = $('.hero-phone');
  var floats = $$('.float[data-depth]');
  var tracks = $$('.kinetic-track');
  var story = $('.story');
  var chapters = $$('.chapter');
  var scenes = $$('.scene');
  var storyPhone = $('.story-phone');
  var halo = $('.halo');
  var oweN = $('.owe-n');
  var pie = $('.pie');
  var shield = $('.trust');
  var sparks = $$('.spark');

  var lastY = window.scrollY, velocity = 0, activeChapter = -1;
  var kx = [0, 0];
  var mouse = { x: 0, y: 0, tx: 0, ty: 0 };

  if (story && chapters.length) {
    chapters.forEach(function (c) {
      c.addEventListener('click', function () {
        var n = parseInt(c.dataset.chapter, 10);
        var r = story.getBoundingClientRect();
        var span = story.offsetHeight - window.innerHeight;
        var top = window.scrollY + r.top + span * ((n + 0.15) / chapters.length);
        window.scrollTo({ top: top, behavior: reduce ? 'auto' : 'smooth' });
      });
    });
  }

  var setChapter = function (n) {
    if (n === activeChapter) return;
    activeChapter = n;
    chapters.forEach(function (c, i) { c.classList.toggle('on', i === n); });
    scenes.forEach(function (s, i) { s.classList.toggle('on', i === n); });
  };

  var onScroll = function () {
    var y = window.scrollY;
    var vh = window.innerHeight;
    velocity += (y - lastY);
    if (header) {
      header.classList.toggle('scrolled', y > 24);
      if (!header.classList.contains('menu-open')) header.classList.toggle('nav-hidden', y > lastY && y > 400);
    }
    lastY = y;
    if (progress) {
      var max = document.documentElement.scrollHeight - vh;
      progress.style.transform = 'scaleX(' + (max > 0 ? y / max : 0) + ')';
    }
    if (reduce) return;

    if (heroCopy && y < vh * 1.2) {
      setVar(heroCopy, '--hero-shift', (y * 0.35) + 'px');
      setVar(heroCopy, '--hero-fade', String(clamp(1 - y / (vh * 0.7), 0, 1)));
      if (heroPhone) setVar(heroPhone, '--phone-y', (-y * 0.12) + 'px');
    }

    if (story && chapters.length) {
      var r = story.getBoundingClientRect();
      var span = story.offsetHeight - vh;
      var p = clamp(-r.top / span, 0, 0.9999);
      var n = chapters.length;
      var idx = Math.floor(p * n);
      var local = p * n - idx;
      setChapter(idx);
      var bar = $('.ch-bar i', chapters[idx]);
      if (bar) setVar(bar, '--cp', local.toFixed(3));
      if (scenes[idx]) setVar(scenes[idx], '--p', local.toFixed(3));
      if (storyPhone) {
        setVar(storyPhone, '--phone-rot', ((p - 0.5) * 6).toFixed(2) + 'deg');
        setVar(storyPhone, '--phone-y', (Math.sin(p * Math.PI * 2) * 10).toFixed(1) + 'px');
      }
      if (halo) setVar(halo, '--spin', (p * 540).toFixed(1) + 'deg');
      if (idx === 3) {
        var k = clamp(local * 1.5, 0, 1);
        if (oweN) oweN.textContent = (42.5 * k).toFixed(2);
        if (pie) setVar(pie, '--pie', (0.55 * k).toFixed(3));
      }
    }

    if (shield) {
      var sr = shield.getBoundingClientRect();
      setVar(shield, '--draw', clamp((vh - sr.top) / (vh * 0.8), 0, 1).toFixed(3));
    }
  };

  /* ---------- Continuous loop: marquee, parallax easing, spinning accents ---------- */
  var t0 = performance.now();
  var loop = function (t) {
    var dt = Math.min(64, t - t0); t0 = t;
    velocity *= 0.9;
    if (tracks.length) {
      var boost = clamp(velocity * 0.6, -40, 40);
      tracks.forEach(function (tr, i) {
        var dir = tr.classList.contains('rev') ? 1 : -1;
        var half = tr.scrollWidth / 2;
        kx[i] = (kx[i] || 0) + dir * (dt * 0.06 + Math.abs(boost) * 0.4);
        if (dir < 0 && kx[i] < -half) kx[i] += half;
        if (dir > 0 && kx[i] > 0) kx[i] -= half;
        setVar(tr, '--kx', kx[i].toFixed(1) + 'px');
        setVar(tr, '--skew', (clamp(-velocity * 0.15, -12, 12)).toFixed(2) + 'deg');
      });
    }
    mouse.x += (mouse.tx - mouse.x) * 0.08;
    mouse.y += (mouse.ty - mouse.y) * 0.08;
    floats.forEach(function (f) {
      var d = parseFloat(f.dataset.depth);
      setVar(f, '--fx', (mouse.x * 28 * d).toFixed(1) + 'px');
      setVar(f, '--fy', (mouse.y * 22 * d + Math.sin(t / 1100 + d * 4) * 6).toFixed(1) + 'px');
    });
    if (heroPhone && heroPhone.dataset.hover !== '1') {
      setVar(heroPhone, '--ry', (mouse.x * 10).toFixed(2) + 'deg');
      setVar(heroPhone, '--rx', (-mouse.y * 8).toFixed(2) + 'deg');
    }
    sparks.forEach(function (s) { setVar(s, '--spin', ((t / 20) % 360).toFixed(1) + 'deg'); });
    requestAnimationFrame(loop);
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();
  if (!reduce) {
    if (tracks.length) $$('.kinetic-track').forEach(function (tr) { if (tr.classList.contains('rev')) kx[1] = -tr.scrollWidth / 2; });
    requestAnimationFrame(loop);
  }

  if (reduce || !finePointer) { finishSetup(); return; }

  window.addEventListener('pointermove', function (e) {
    mouse.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    mouse.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  }, { passive: true });

  /* ---------- 3D tilt cards ---------- */
  $$('[data-tilt]').forEach(function (el) {
    if (el === heroPhone) return;
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width - 0.5;
      var y = (e.clientY - r.top) / r.height - 0.5;
      setVar(el, '--ry', (x * 14).toFixed(2) + 'deg');
      setVar(el, '--rx', (-y * 14).toFixed(2) + 'deg');
    });
    el.addEventListener('pointerleave', function () { setVar(el, '--ry', '0deg'); setVar(el, '--rx', '0deg'); });
  });

  /* ---------- Magnetic buttons ---------- */
  $$('.magnetic').forEach(function (b) {
    b.addEventListener('pointermove', function (e) {
      var r = b.getBoundingClientRect();
      setVar(b, '--bx', ((e.clientX - r.left - r.width / 2) * 0.25).toFixed(1) + 'px');
      setVar(b, '--by', ((e.clientY - r.top - r.height / 2) * 0.35).toFixed(1) + 'px');
    });
    b.addEventListener('pointerleave', function () { setVar(b, '--bx', '0px'); setVar(b, '--by', '0px'); });
  });

  /* ---------- Cursor spotlight on tiles and the CTA ---------- */
  var spot = function (el, target) {
    el.addEventListener('pointermove', function (e) {
      var r = el.getBoundingClientRect();
      setVar(target || el, '--mx', (e.clientX - r.left) + 'px');
      setVar(target || el, '--my', (e.clientY - r.top) + 'px');
    });
  };
  $$('[data-spot]').forEach(function (el) { spot(el); });
  var cta = $('.cta-card'), glow = $('.cta-glow');
  if (cta && glow) {
    cta.addEventListener('pointermove', function (e) {
      var r = cta.getBoundingClientRect();
      // The glow is inset -30%, so convert to its own box
      var gr = glow.getBoundingClientRect();
      setVar(glow, '--mx', (e.clientX - gr.left) + 'px');
      setVar(glow, '--my', (e.clientY - gr.top) + 'px');
      void r;
    });
  }

  finishSetup();

  /* ---------- Parts that run with or without a fine pointer ---------- */
  function finishSetup() {
    /* AI chat typing */
    var chat = $('.chat');
    if (chat) {
      var bubbles = $$('.bubble[data-type]', chat);
      var state = $('.ai-state');
      var fill = function () { bubbles.forEach(function (b) { b.textContent = b.dataset.type; b.classList.add('shown'); }); if (state) state.textContent = 'Knows your Lisbon trip'; };
      if (reduce || !('IntersectionObserver' in window)) { fill(); }
      else {
        var started = false;
        var typeAll = function () {
          var i = 0;
          var next = function () {
            if (i >= bubbles.length) { if (state) state.textContent = 'Knows your Lisbon trip'; return; }
            var b = bubbles[i++];
            var text = b.dataset.type;
            b.classList.add('shown');
            if (b.classList.contains('me')) { b.textContent = text; setTimeout(next, 700); return; }
            if (state) state.textContent = 'Typing…';
            b.classList.add('typing');
            var c = 0;
            var step = function () {
              c += 2;
              b.textContent = text.slice(0, c);
              if (c < text.length) setTimeout(step, 22);
              else { b.classList.remove('typing'); if (state) state.textContent = 'Looking at your trip…'; setTimeout(next, 900); }
            };
            setTimeout(step, 500);
          };
          next();
        };
        var cio = new IntersectionObserver(function (en) {
          if (en[0].isIntersecting && !started) { started = true; typeAll(); cio.disconnect(); }
        }, { threshold: 0.4 });
        cio.observe(chat);
      }
    }

    /* AI switch demo */
    var sw = $('.ai .switch');
    var note = $('.toggle-note');
    var ai = $('section.ai');
    if (sw) {
      sw.addEventListener('click', function () {
        var on = !sw.classList.contains('on');
        sw.classList.toggle('on', on);
        sw.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (ai) ai.classList.toggle('ai-off', !on);
        if (note) note.textContent = on ? 'On · only what a question needs is sent' : 'Off · nothing is sent to an AI provider';
      });
    }
  }
})();
