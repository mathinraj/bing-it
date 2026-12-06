/* bing it · "One Day". The sun, moon, stars and time-rail marker follow scroll
   through native CSS scroll-driven animations; keyframes are built here from
   the real section positions so each hour's sky objects land on its own
   section. Browsers without scroll-driven animations get the same table from a
   scroll listener. The typing and forecast demos use the extension's timing
   rules. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  var clamp01 = function (x) { return clamp(x, 0, 1); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nativeScrollTimeline = window.CSS && CSS.supports('(animation-timeline: scroll()) and (animation-range: 0% 100%)');

  // Per hour: orbit rotation and star opacity. Rotation 180 puts the moon
  // overhead and 0 the sun; it only decreases, so the sun rises low on the
  // right, past the product visuals, climbs to noon and sets left.
  var ORBIT = { t0000: [180, 1], t0830: [72, 0], t0831: [70, 0], t0840: [68, 0], t0852: [30, 0], t0914: [0, 0], t2130: [-80, 0.6], t2359: [-180, 1] };

  var hours = $$('.hour');
  var docEl = document.documentElement;
  var stops = [];

  // ------------------------------------------------- sun, moon and stars
  function buildStops() {
    var vh = innerHeight;
    var max = Math.max(docEl.scrollHeight - vh, 1);
    var centers = hours.map(function (h) {
      var top = h.getBoundingClientRect().top + scrollY;
      return clamp01((top + h.offsetHeight / 2 - vh / 2) / max);
    });
    stops = [];
    hours.forEach(function (h, i) {
      var s = ORBIT[h.id];
      var prev = i ? (centers[i - 1] + centers[i]) / 2 : 0;
      var next = i < hours.length - 1 ? (centers[i] + centers[i + 1]) / 2 : 1;
      var from = i ? centers[i] - (centers[i] - prev) * 0.45 : 0;
      var to = i < hours.length - 1 ? centers[i] + (next - centers[i]) * 0.45 : 1;
      stops.push({ p: from, s: s }, { p: to, s: s });
    });
    return centers;
  }

  function pct(p) { return (p * 100).toFixed(1) + '%'; }

  function writeKeyframes() {
    var orbit = stops.map(function (k) { return pct(k.p) + '{rotate:' + k.s[0] + 'deg}'; }).join('');
    var stars = stops.map(function (k) { return pct(k.p) + '{opacity:' + k.s[1] + '}'; }).join('');
    var css =
      '@keyframes stars{' + stars + '}@keyframes orbit{' + orbit + '}' +
      '@keyframes rail-now{to{translate:0 calc(100vh - 32vh)}}' +
      '.stars{animation:stars linear both;animation-timeline:scroll(root)}' +
      '.rail__now{animation:rail-now linear both;animation-timeline:scroll(root)}' +
      (reduce ? '' : '.orbit{animation:orbit linear both;animation-timeline:scroll(root)}');
    var el = $('#sky-keyframes');
    if (!el) { el = document.createElement('style'); el.id = 'sky-keyframes'; document.head.appendChild(el); }
    if (el.textContent !== css) el.textContent = css;
  }

  // Fallback: the same stops, applied from scroll.
  var orbitEl = $('.orbit'), starsEl = $('.stars'), railNow = $('.rail__now');
  function applyFallback() {
    var p = clamp01(scrollY / Math.max(docEl.scrollHeight - innerHeight, 1));
    var i = 0;
    while (i < stops.length - 2 && stops[i + 1].p < p) i++;
    var a = stops[i], b = stops[i + 1] || a;
    var t = b.p > a.p ? clamp01((p - a.p) / (b.p - a.p)) : 0;
    starsEl.style.opacity = lerp(a.s[1], b.s[1], t).toFixed(3);
    if (!reduce) orbitEl.style.rotate = lerp(a.s[0], b.s[0], t).toFixed(2) + 'deg';
    railNow.style.translate = '0 ' + (p * innerHeight * 0.68).toFixed(1) + 'px';
  }

  // --------------------------------------------------------- the time rail
  var rail = $('#rail'), nowPill = $('#now');
  function buildRail(centers) {
    var html = hours.map(function (h, i) {
      return '<li style="top:' + pct(centers[i]) + '"><a href="#' + h.id + '"><span class="sr-only">' + h.dataset.label + ', </span>' + h.dataset.time + '</a></li>';
    }).join('');
    if (rail.innerHTML !== html) rail.innerHTML = html;
  }
  function setCurrent(h) {
    docEl.dataset.tone = h.dataset.tone;
    nowPill.textContent = h.dataset.time;
    $$('a', rail).forEach(function (a) {
      if (a.getAttribute('href') === '#' + h.id) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }
  var currentIO = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { if (e.isIntersecting) setCurrent(e.target); });
  }, { rootMargin: '-50% 0px -50% 0px' });
  hours.forEach(function (h) { currentIO.observe(h); });

  // -------------------------------------------------------- shared count
  var count = 30;
  function setCount(n, from) {
    count = clamp(Math.round(+n) || 30, 5, 90);
    $$('[data-count]').forEach(function (el) { if (el !== from) el.value = count; });
    $$('[data-count-out]').forEach(function (o) { o.textContent = count; });
    forecast();
  }
  $$('[data-count]').forEach(function (el) {
    el.addEventListener('input', function () { setCount(el.value, el); });
  });

  // --------------------------------------------------- the timing model
  // Expected values of the ranges in background.js and content.js. Page load
  // is the one figure the code doesn't decide, so it is assumed and labelled.
  var LOAD_S = 1.5;
  var READ_S = 3 + 5.5 * 2.15 + 0.3 * 1.2 + 1.25;
  var poolStats = { avgLen: 31.5, spaceFrac: 0.15 };
  function model(o) {
    var perChar = 0.92 * 115 + 0.08 * 430;
    var typing = 0.55 + (poolStats.avgLen * (1 - poolStats.spaceFrac) * perChar + poolStats.avgLen * poolStats.spaceFrac * 220) / 1000;
    var reading = o.scroll ? READ_S : 0;
    var active = 0.7 + typing + 0.425 + LOAD_S + 2.0 + reading;
    var delay = Math.max(2, o.random ? 12.5 : 10);
    var breaks = o.coffee ? Math.floor((o.count - 1) / 5) : 0;
    var total = 2.75 + o.count * active + (o.count - 1 - breaks) * delay + breaks * 270;
    return { active: active, delay: delay, breaks: breaks, total: total };
  }
  var timeFmt = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' });
  function roughMin(sec) { return Math.max(1, Math.round(sec / 60)); }

  // --------------------------------------------------------- forecast
  var plan = $('#plan');
  function forecast() {
    var o = { count: count, random: $('#p-random').checked, coffee: $('#p-coffee').checked, scroll: $('#p-scroll').checked };
    var m = model(o);
    var start = ($('#p-start').value || '08:30').split(':');
    var d = new Date(); d.setHours(+start[0] || 0, +start[1] || 0, 0, 0);
    $('#p-done').textContent = timeFmt.format(new Date(d.getTime() + m.total * 1000));
    $('#p-wait-note').textContent = o.random ? '10 to 15 seconds' : '10 seconds';
    var html = '';
    for (var i = 1; i <= o.count; i++) {
      html += '<i class="s" style="--g:' + m.active.toFixed(1) + '"></i>';
      if (i < o.count) {
        var b = o.coffee && i % 5 === 0;
        html += '<i class="' + (b ? 'b' : 'w') + '" style="--g:' + (b ? 270 : m.delay) + '"></i>';
      }
    }
    $('#p-strip').innerHTML = html;
    var def = model({ count: count, random: false, coffee: false, scroll: false });
    $('#close-est').textContent = 'About ' + roughMin(def.total) + ' min with the default settings.';
    $('#done-min').textContent = roughMin(def.total);
  }
  plan.addEventListener('input', forecast);
  plan.addEventListener('change', forecast);

  // -------------------------------------------------------- query pool
  function detectCountryCode() {
    try {
      var o = Intl.DateTimeFormat().resolvedOptions();
      var tz = o.timeZone || '';
      var map = { 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Europe/London': 'GB', 'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Los_Angeles': 'US', 'America/Toronto': 'CA', 'Australia/Sydney': 'AU', 'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Asia/Tokyo': 'JP', 'Asia/Singapore': 'SG', 'Asia/Dubai': 'AE' };
      if (map[tz]) return map[tz];
      var region = (o.locale || navigator.language || '').split('-')[1];
      if (region && region.length === 2) return region.toUpperCase();
    } catch (e) {}
    return 'US';
  }
  var params = new URLSearchParams(location.search);
  var geo = (params.get('geo') || detectCountryCode()).toUpperCase();
  (function () {
    var name = geo;
    try { name = new Intl.DisplayNames(['en'], { type: 'region' }).of(geo) || geo; } catch (e) {}
    $('#geo').textContent = 'Your region: ' + name + '. Trends feed: geo=' + geo;
  })();

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var seed = parseInt(params.get('seed'), 10);
  if (isNaN(seed)) seed = (Math.random() * 1e9) | 0;

  var FALLBACK = ['how to set up dual monitors', 'best note taking apps', 'how to fix slow wifi connection', 'how to backup photos to cloud', 'best free antivirus software', 'how to block spam emails', 'best wireless mouse for productivity'];
  function escapeHtml(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function useQueries(list) {
    var rnd = mulberry32(seed ^ 0x9e3779b9);
    var clean = list.filter(function (q) { return /^[\x20-\x7E]+$/.test(q) && q.length <= 40; });
    for (var i = clean.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = clean[i]; clean[i] = clean[j]; clean[j] = t; }
    var first = clean.findIndex(function (q) { return q.length >= 22 && q.length <= 32; });
    if (first > 0) clean.unshift(clean.splice(first, 1)[0]);
    $('#queue').innerHTML = clean.slice(0, 7).map(function (q, i) { return '<li><b>' + (i + 1) + '</b><span>' + escapeHtml(q) + '</span></li>'; }).join('');
    buildTyping(clean[0] || FALLBACK[0]);
  }

  // -------------------------------------------------------- typing demo
  // content.js typeQuery(): 45 to 185 ms per key, 120 to 320 ms after a
  // space, and an 8% chance of a 280 to 580 ms pause to think.
  var T = null;
  var typerQ = $('#typer-q'), keysEl = $('#keys');
  function buildTyping(q) {
    var R = mulberry32(seed);
    var rand = function (lo, hi) { return Math.floor(R() * (hi - lo + 1)) + lo; };
    var t = rand(200, 500) + rand(100, 300), keys = [];
    for (var i = 0; i < q.length; i++) {
      var ch = q[i], d, think = false;
      if (ch === ' ') d = rand(120, 320);
      else if (R() < 0.08) { d = rand(280, 580); think = true; }
      else d = rand(45, 185);
      keys.push({ ch: ch, at: t, d: d, think: think });
      t += d;
    }
    T = { q: q, keys: keys, end: t, shown: -1 };
    keysEl.innerHTML = keys.map(function (k) {
      return '<span class="' + (k.ch === ' ' ? 'is-space' : '') + (k.think ? ' is-think' : '') + '" style="--h:' + Math.round(8 + (k.d / 600) * 88) + 'px"></span>';
    }).join('');
    T.bars = $$('span', keysEl);
    renderTyping();
  }
  function sectionProgress(el, startAt, span) {
    var r = el.getBoundingClientRect();
    return clamp01((innerHeight * startAt - r.top) / (innerHeight * span));
  }
  function renderTyping() {
    if (!T) return;
    var p = reduce ? 1 : sectionProgress($('#t0831'), 0.7, 0.75);
    var time = p * T.end, n = 0;
    while (n < T.keys.length && T.keys[n].at <= time) n++;
    if (n === T.shown) return;
    T.shown = n;
    typerQ.textContent = T.q.slice(0, n);
    var sum = 0, think = 0;
    for (var i = 0; i < n; i++) { sum += T.keys[i].d; if (T.keys[i].think) think++; }
    $('#t-keys').textContent = n + ' / ' + T.keys.length;
    $('#t-avg').textContent = (n ? Math.round(sum / n) : 0) + ' ms';
    $('#t-think').textContent = String(think);
    T.bars.forEach(function (b, i) { b.classList.toggle('on', i < n); });
  }

  // ------------------------------------------------- coffee countdown
  var brkTime = $('#brk-time');
  function renderBreak() {
    var p = reduce ? 0 : sectionProgress($('#t0852'), 0.8, 1);
    var left = Math.ceil(192 - p * 90);
    var m = Math.floor(left / 60), s = left % 60;
    var txt = m + 'm ' + String(s).padStart(2, '0') + 's';
    if (brkTime.textContent !== txt) brkTime.textContent = txt;
  }
  function updateBreakPct() {
    var pctDone = Math.round((5 / count) * 100);
    $('#brk-pct').textContent = pctDone + '%';
    $('#brk-bar').style.transform = 'scaleX(' + (5 / count).toFixed(3) + ')';
  }

  // ------------------------------------------------ 731, counted once
  var countEl = $('#pool-count');
  new IntersectionObserver(function (entries, io) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      io.disconnect();
      if (reduce) return;
      var to = +countEl.dataset.to, t0 = null;
      (function frame(now) {
        if (t0 === null) t0 = now;
        var k = Math.min((now - t0) / 1400, 1);
        countEl.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(frame);
      })(performance.now());
    });
  }, { threshold: 0.6 }).observe(countEl);

  // ----------------------------------------------------------- wiring
  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () {
      ticking = false;
      renderTyping();
      renderBreak();
      if (!nativeScrollTimeline) applyFallback();
    });
  }
  function layout() {
    var centers = buildStops();
    buildRail(centers);
    if (nativeScrollTimeline) writeKeyframes();
    else applyFallback();
    onScroll();
  }
  addEventListener('scroll', onScroll, { passive: true });
  var lastW = innerWidth;
  addEventListener('resize', function () {
    if (innerWidth === lastW && matchMedia('(hover: none)').matches) return;
    lastW = innerWidth;
    layout();
  }, { passive: true });

  $$('[data-count]').forEach(function (el) { el.addEventListener('input', updateBreakPct); });
  useQueries(FALLBACK);
  forecast();
  updateBreakPct();
  layout();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);

  fetch(geo === 'IN' ? '/data/queries.json' : '/data/queries-global.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (list) {
      if (!Array.isArray(list) || !list.length) return;
      var chars = 0, spaces = 0;
      list.forEach(function (q) { chars += q.length; spaces += (q.match(/ /g) || []).length; });
      poolStats = { avgLen: chars / list.length, spaceFrac: spaces / Math.max(chars, 1) };
      useQueries(list);
      forecast();
    })
    .catch(function () {});
})();
