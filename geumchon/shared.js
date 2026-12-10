/* 금촌녹십자약국 공통 스크립트
   1) 상단 영업 상태 배지 + 하단 플로팅 바 상태: 접속자의 현재 요일과 시간(Asia/Seoul) 기준
   2) 카카오톡 채널 버튼: 채널 개설 전이므로 안내 창 표시
   3) 스크롤 리빌, 숫자 카운트업, 막대 그래프 애니메이션
*/
(function () {
  'use strict';

  document.documentElement.classList.add('js');

  var PHONE_TEXT = '031-944-5076';
  var KAKAO_MSG = '카카오톡 채널 연결 준비 중입니다. 매장 전화 ' + PHONE_TEXT + '으로 바로 문의하실 수 있습니다.';

  /* 요일별 영업시간 (분 단위). 0 = 일요일 */
  var SCHEDULE = {
    0: null,            /* 일요일 휴무 */
    1: [540, 1200],     /* 월 09:00 - 20:00 */
    2: [540, 1200],
    3: [540, 1200],
    4: [540, 1200],
    5: [540, 1200],
    6: [510, 1230]      /* 토 08:30 - 20:30 */
  };
  var DAY_NAME = ['일', '월', '화', '수', '목', '금', '토'];

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(min) { return pad(Math.floor(min / 60)) + ':' + pad(min % 60); }

  function seoulNow() {
    var now = new Date();
    var parts;
    try {
      parts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Seoul',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).formatToParts(now);
    } catch (e) {
      return { dow: now.getDay(), minutes: now.getHours() * 60 + now.getMinutes() };
    }
    var o = {};
    for (var i = 0; i < parts.length; i++) { o[parts[i].type] = parts[i].value; }
    var map = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    var dow = map[o.weekday];
    if (typeof dow !== 'number') {
      return { dow: now.getDay(), minutes: now.getHours() * 60 + now.getMinutes() };
    }
    return { dow: dow, minutes: (parseInt(o.hour, 10) % 24) * 60 + parseInt(o.minute, 10) };
  }

  function nextOpening(dow) {
    for (var i = 1; i <= 7; i++) {
      var d = (dow + i) % 7;
      if (SCHEDULE[d]) { return { dow: d, open: SCHEDULE[d][0] }; }
    }
    return null;
  }

  function status() {
    var t = seoulNow();
    var today = SCHEDULE[t.dow];
    if (!today) {
      var nx = nextOpening(t.dow);
      return { open: false, text: '오늘 휴무, 내일 ' + fmt(nx.open) + ' 오픈', short: '오늘 휴무', sub: '내일 ' + fmt(nx.open) + ' 오픈' };
    }
    if (t.minutes < today[0]) {
      return { open: false, text: '영업 전, ' + fmt(today[0]) + ' 오픈', short: '영업 전', sub: fmt(today[0]) + ' 오픈' };
    }
    if (t.minutes < today[1]) {
      return { open: true, text: '영업 중, ' + fmt(today[1]) + ' 종료', short: '영업 중', sub: fmt(today[1]) + ' 종료' };
    }
    var next = nextOpening(t.dow);
    var label = next.dow === (t.dow + 1) % 7 ? '내일' : DAY_NAME[next.dow] + '요일';
    return { open: false, text: '영업 종료, ' + label + ' ' + fmt(next.open) + ' 오픈', short: '영업 종료', sub: label + ' ' + fmt(next.open) + ' 오픈' };
  }

  /* ---------- 상단 배지 + 플로팅 바 상태 ---------- */
  function paintStatus() {
    var s = status();
    var badges = document.querySelectorAll('.live');
    for (var i = 0; i < badges.length; i++) {
      badges[i].innerHTML = '<i></i>' + s.text;
      badges[i].setAttribute('title', '서울 기준 현재 시각 영업 상태');
      badges[i].classList.toggle('is-closed', !s.open);
    }
    var bar = document.querySelector('.floatbar');
    if (bar) {
      var st = bar.querySelector('.fb-state');
      var tm = bar.querySelector('.fb-time');
      if (st) { st.textContent = s.short; }
      if (tm) { tm.textContent = s.sub; }
      bar.classList.toggle('is-closed', !s.open);
      bar.setAttribute('aria-label', s.text);
    }
  }

  /* ---------- 카카오톡 안내 창 ---------- */
  var toastEl = null;
  var toastTimer = null;

  function ensureToast() {
    if (toastEl && document.body.contains(toastEl)) { return toastEl; }
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.innerHTML = '<span class="tt">카카오톡 상담 안내</span>' + KAKAO_MSG;
    document.body.appendChild(toastEl);
    return toastEl;
  }

  function showToast() {
    var el = ensureToast();
    void el.offsetWidth;
    el.classList.add('show');
    if (toastTimer) { clearTimeout(toastTimer); }
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 5400);
  }

  function onClick(e) {
    var node = e.target;
    while (node && node !== document) {
      if (node.getAttribute && node.hasAttribute('data-kakao')) {
        e.preventDefault();
        showToast();
        return;
      }
      node = node.parentNode;
    }
  }

  /* ---------- 하단 플로팅 상담 바 ---------- */
  var floatBar = null;
  var ticking = false;

  function buildFloatBar() {
    var bar = document.createElement('div');
    bar.className = 'floatbar';
    bar.setAttribute('role', 'complementary');
    bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML =
      '<span class="fb-live"><i></i><b class="fb-state">영업 중</b><em class="fb-time">20:00 종료</em></span>' +
      '<a class="fb-kakao" href="#" data-kakao role="button">카톡 상담</a>' +
      '<a class="fb-tel" href="tel:' + PHONE_TEXT + '">' + PHONE_TEXT + '</a>';
    document.body.appendChild(bar);
    floatBar = bar;
  }

  function syncFloatBar() {
    var show = (window.pageYOffset || document.documentElement.scrollTop || 0) > 220;
    if (floatBar) {
      floatBar.classList.toggle('show', show);
      floatBar.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
    ticking = false;
  }

  function onScroll() {
    if (ticking) { return; }
    ticking = true;
    (window.requestAnimationFrame || function (fn) { setTimeout(fn, 16); })(syncFloatBar);
  }

  /* ---------- 스크롤 리빌 / 카운트업 / 막대 그래프 ---------- */
  var REVEAL_SEL = [
    'section',
    '.rd-left',
    '.reviews',
    '.cards > .card',
    '.steps > .step',
    '.cat-grid > .cat',
    '.clinic-grid > .cl',
    '.gchecks > .gchk',
    '.gal-grid > .gal',
    '.slotwrap > .btile',
    '.checker',
    '.qcard',
    '.ready',
    '.callout',
    '.hbx',
    '.dirs',
    '.flowcard',
    '.syscard',
    '.regcard',
    '.barcard',
    '.mapwrap',
    'footer .foot-grid > *'
  ].join(',');

  var commas_re = /\B(?=(\d{3})+(?!\d))/g;
  function commas(n) {
    return String(Math.round(n)).replace(commas_re, ',');
  }

  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function countUp(el) {
    if (el.getAttribute('data-counted')) { return; }
    el.setAttribute('data-counted', '1');
    var target = parseFloat(el.getAttribute('data-count'));
    if (isNaN(target)) { return; }
    var dur = 1150;
    var start = null;
    var leadText = el.firstChild && el.firstChild.nodeType === 3;
    function write(v) {
      if (leadText) { el.firstChild.nodeValue = commas(v); }
      else { el.textContent = commas(v); }
    }
    if (REDUCE) { write(target); return; }
    write(0);
    function step(ts) {
      if (start === null) { start = ts; }
      var p = Math.min(1, (ts - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      write(target * eased);
      if (p < 1) { window.requestAnimationFrame(step); }
      else { write(target); }
    }
    window.requestAnimationFrame(step);
  }

  function animateBars(root) {
    var bars = root.querySelectorAll('.bar');
    for (var i = 0; i < bars.length; i++) {
      (function (bar, idx) {
        var pct = bar.getAttribute('data-pct');
        var fill = bar.querySelector('.fill');
        if (!pct || !fill) { return; }
        if (REDUCE) { fill.style.width = pct + '%'; return; }
        setTimeout(function () { fill.style.width = pct + '%'; }, 160 + idx * 110);
      })(bars[i], i);
    }
  }

  function revealNow(el) {
    el.classList.add('is-in');
    var counters = el.querySelectorAll ? el.querySelectorAll('[data-count]') : [];
    for (var i = 0; i < counters.length; i++) {
      (function (c, idx) { setTimeout(function () { countUp(c); }, 220 + idx * 90); })(counters[i], i);
    }
    if (el.hasAttribute && el.hasAttribute('data-count')) { countUp(el); }
    animateBars(el);
  }

  var revealNodes = [];
  var revealed = 0;

  function revealWithDelay(el) {
    if (!el || el.classList.contains('is-in')) { return; }
    var d = parseInt(el.getAttribute('data-reveal-delay') || '0', 10);
    el.classList.add('is-in');
    setTimeout(function () { revealNow(el); }, d);
    revealed++;
  }

  /* 빠르게 건너뛰어도 화면에 걸친 항목은 바로 표시 (빈 화면 방지) */
  var sweepQueued = false;
  function sweepReveal() {
    if (!revealNodes.length || revealed >= revealNodes.length) { return; }
    var h = window.innerHeight || 800;
    for (var i = 0; i < revealNodes.length; i++) {
      var el = revealNodes[i];
      if (el.classList.contains('is-in')) { continue; }
      var r = el.getBoundingClientRect();
      if (r.top < h * 1.06) { revealWithDelay(el); }
    }
  }
  function queueSweep() {
    if (sweepQueued) { return; }
    sweepQueued = true;
    (window.requestAnimationFrame || function (fn) { setTimeout(fn, 16); })(function () {
      sweepQueued = false;
      sweepReveal();
    });
  }

  function initScrollMotion() {
    var nodes = [].slice.call(document.querySelectorAll(REVEAL_SEL));
    revealNodes = nodes;
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!('IntersectionObserver' in window) || reduce) {
      for (var i = 0; i < nodes.length; i++) { revealNow(nodes[i]); nodes[i].classList.add('is-in'); }
      revealed = nodes.length;
      return;
    }

    var seen = {};
    for (var j = 0; j < nodes.length; j++) {
      var el = nodes[j];
      el.classList.add('reveal');
      if (el.tagName === 'SECTION') {
        el.setAttribute('data-reveal-delay', '0');
        continue;
      }
      var parentKey = el.parentNode ? (el.parentNode.className || el.parentNode.tagName) : 'root';
      seen[parentKey] = (seen[parentKey] || 0) + 1;
      el.setAttribute('data-reveal-delay', String(Math.min(seen[parentKey] - 1, 5) * 80));
    }

    var io = new IntersectionObserver(function (entries) {
      for (var k = 0; k < entries.length; k++) {
        var en = entries[k];
        if (!en.isIntersecting) { continue; }
        io.unobserve(en.target);
        revealWithDelay(en.target);
      }
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });

    for (var m = 0; m < nodes.length; m++) { io.observe(nodes[m]); }

    window.addEventListener('scroll', queueSweep, { passive: true });
    window.addEventListener('resize', queueSweep);
    sweepReveal();

    /* 안전장치: 어떤 이유로든 관측이 안 되면 2.4초 뒤 모두 표시 */
    setTimeout(function () {
      for (var n = 0; n < nodes.length; n++) {
        if (!nodes[n].classList.contains('is-in')) {
          nodes[n].classList.add('is-in');
          revealNow(nodes[n]);
        }
      }
    }, 2400);
  }

  function init() {
    buildFloatBar();
    paintStatus();
    setInterval(paintStatus, 60000);
    syncFloatBar();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', function () { syncFloatBar(); });

    document.addEventListener('click', onClick);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && toastEl) { toastEl.classList.remove('show'); }
    });

    initScrollMotion();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.__pharmacyStatus = status;
})();
