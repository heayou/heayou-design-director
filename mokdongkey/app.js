/* =========================================================
   공드림 6F / 목동키 9F  /  v2
   ========================================================= */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  const html = document.documentElement;
  const state = {
    floor: 6,
    mode: 'dream',
    busy: false,
    sound: localStorage.getItem('mdk-sound') !== 'off',
    keys: new Set()
  };

  /* ---------------- sound ---------------- */
  let actx = null;
  function ac() {
    if (!state.sound) return null;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      return actx;
    } catch (e) { return null; }
  }
  function tone(freq, dur = 0.07, type = 'sine', gain = 0.05, delay = 0, to = null) {
    const ctx = ac();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  const sfx = {
    click: () => tone(520, 0.05, 'square', 0.03),
    press: () => { tone(240, 0.09, 'triangle', 0.045, 0, 150); },
    move: () => { tone(150, 0.2, 'triangle', 0.035, 0, 230); },
    ding: () => { tone(880, 0.2, 'sine', 0.055); tone(1318, 0.32, 'sine', 0.04, 0.11); },
    pop: () => tone(740, 0.06, 'sine', 0.05, 0, 1100),
    key: () => { tone(1046, 0.09, 'triangle', 0.05); tone(1568, 0.16, 'triangle', 0.04, 0.08); },
    win: () => {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.24, 'triangle', 0.05, i * 0.09));
      tone(1318, 0.5, 'sine', 0.035, 0.38);
    }
  };

  /* ---------------- toast ---------------- */
  const toasts = $('#toasts');
  function toast(msg) {
    if (!toasts) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<svg aria-hidden="true"><use href="#i-key"/></svg><span></span>';
    el.querySelector('span').textContent = msg;
    toasts.appendChild(el);
    setTimeout(() => {
      el.style.transition = 'opacity .3s, transform .3s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(() => el.remove(), 320);
    }, 2500);
  }

  /* ---------------- confetti ---------------- */
  const canvas = $('#confetti');
  const ctx2d = canvas.getContext('2d');
  let parts = [];
  let raf = null;
  const palette = ['#B8EA38', '#D8FA7C', '#8FB3FF', '#0A1730', '#FFFFFF', '#6E9B00'];

  function fitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  function burst(x, y, count = 26, spread = 1) {
    if (reduced) return;
    for (let i = 0; i < count; i++) {
      const a = (-Math.PI / 2) + (Math.random() - 0.5) * 2.2 * spread;
      const v = 4 + Math.random() * 9;
      parts.push({
        x, y,
        vx: Math.cos(a) * v * (1 + Math.random() * 0.4),
        vy: Math.sin(a) * v,
        g: 0.24 + Math.random() * 0.12,
        w: 4 + Math.random() * 7,
        h: 4 + Math.random() * 9,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.4,
        c: palette[(Math.random() * palette.length) | 0],
        life: 1
      });
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    ctx2d.clearRect(0, 0, canvas.width, canvas.height);
    parts.forEach(p => {
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.vx *= 0.995; p.r += p.vr; p.life -= 0.006;
      ctx2d.save();
      ctx2d.translate(p.x, p.y);
      ctx2d.rotate(p.r);
      ctx2d.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx2d.fillStyle = p.c;
      ctx2d.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx2d.restore();
    });
    parts = parts.filter(p => p.life > 0 && p.y < window.innerHeight + 60);
    if (parts.length) {
      raf = requestAnimationFrame(tick);
    } else {
      ctx2d.clearRect(0, 0, canvas.width, canvas.height);
      raf = null;
    }
  }
  function celebrate(el) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height / 2, 32, 1.1);
    setTimeout(() => burst(window.innerWidth * 0.22, window.innerHeight * 0.42, 24, 1), 120);
    setTimeout(() => burst(window.innerWidth * 0.78, window.innerHeight * 0.38, 24, 1), 200);
  }

  /* ---------------- floor / elevator ---------------- */
  const doors = $('#doors');
  const doorFloor = $('#doorFloor');
  const doorName = $('#doorName');
  const lift = $('#lift');
  const dispFloor = $('#dispFloor');
  const nowName = $('#nowName');
  const nowTag = $('#nowTag');
  const liftFootNum = $('#liftFootNum');
  const heroNote = $('#heroNote');
  const themeColor = $('#themeColor');
  const swBtns = $$('.fs-btn');
  const lbtns = $$('.lbtn');
  const shaftFloors = $$('.ls-floor');
  const shaftCar = $('#shaftCar');

  const FLOOR = {
    6: { name: '공드림', tag: '초등 / 예비중', mode: 'dream' },
    9: { name: '목동키', tag: '중등 / 고등', mode: 'key' }
  };

  function paintTheme() {
    html.dataset.mode = state.mode;
    if (themeColor) themeColor.setAttribute('content', state.mode === 'dream' ? '#0A1730' : '#0A1730');
  }

  function placeCar() {
    if (!shaftCar) return;
    const target = shaftFloors.find(f => f.dataset.sf === String(state.floor));
    if (!target) return;
    const box = shaftCar.parentElement.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    const h = shaftCar.offsetHeight;
    shaftCar.style.top = (r.top - box.top + r.height / 2 - h / 2) + 'px';
  }

  function paintFloorUI() {
    const f = state.floor;
    const meta = FLOOR[f];
    if (lift) lift.dataset.floor = String(f);
    if (nowName) nowName.textContent = meta.name;
    if (nowTag) nowTag.textContent = meta.tag;
    if (liftFootNum) liftFootNum.textContent = f === 6 ? '6F ↔ 9F' : '9F ↔ 6F';

    swBtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.floor === String(f) ? 'true' : 'false'));
    lbtns.forEach(b => b.classList.toggle('is-on', b.dataset.goto === String(f)));
    shaftFloors.forEach(s => s.classList.toggle('is-on', s.dataset.sf === String(f)));
    shaftFloors.forEach(s => s.classList.toggle('is-hi', s.dataset.sf === '9' || s.dataset.sf === '6'));

    $$('.hero-copy').forEach(c => {
      const on = c.dataset.copy === meta.mode;
      c.hidden = !on;
      if (on) { c.style.animation = 'none'; void c.offsetWidth; c.style.animation = 'copyIn .45s ease'; }
    });

    if (heroNote) {
      heroNote.textContent = f === 6
        ? '지금은 6층 공드림입니다. 조작반에서 9층 버튼을 누르면 문이 닫혔다 열리며 9층으로 바뀝니다.'
        : '지금은 9층 목동키입니다. 6층 버튼을 누르면 다시 6층 공드림으로 내려갑니다.';
    }
    placeCar();
  }

  function countDisplay(to) {
    if (!dispFloor) return;
    const from = parseInt(dispFloor.textContent, 10) || to;
    if (from === to || reduced) { dispFloor.textContent = String(to); return; }
    const start = performance.now();
    const dur = 620;
    const step = now => {
      const t = Math.min(1, (now - start) / dur);
      const v = Math.round(from + (to - from) * (1 - Math.pow(1 - t, 3)));
      dispFloor.textContent = String(v);
      if (t < 1) requestAnimationFrame(step);
      else dispFloor.textContent = String(to);
    };
    requestAnimationFrame(step);
  }

  function arriveFx(floor) {
    const btn = lbtns.find(b => b.dataset.goto === String(floor));
    if (btn) {
      btn.classList.remove('is-arrive');
      void btn.offsetWidth;
      btn.classList.add('is-arrive');
      setTimeout(() => btn.classList.remove('is-arrive'), 1000);
    }
    sfx.ding();
    if (btn) celebrate(btn);
    toast(`${floor}층 ${FLOOR[floor].name} 도착`);
  }

  function setFloor(floor, opts = {}) {
    if (floor !== 6 && floor !== 9) return;
    if (state.busy) return;

    const btn = lbtns.find(b => b.dataset.goto === String(floor));
    if (btn) {
      btn.classList.add('is-pressed');
      setTimeout(() => btn.classList.remove('is-pressed'), 190);
    }
    sfx.press();

    if (floor === state.floor) {
      setTimeout(() => {
        toast(`이미 ${floor}층 ${FLOOR[floor].name}이에요`);
      }, 160);
      return;
    }

    state.floor = floor;
    state.mode = FLOOR[floor].mode;
    if (doorFloor) doorFloor.textContent = String(floor);
    if (doorName) doorName.textContent = FLOOR[floor].name;
    if (lift) lift.dataset.dir = floor > 6 ? 'up' : 'down';

    if (reduced) {
      paintTheme();
      countDisplay(floor);
      paintFloorUI();
      arriveFx(floor);
      return;
    }

    state.busy = true;
    doors?.classList.add('closed');
    sfx.move();
    countDisplay(floor);

    setTimeout(() => {
      paintTheme();
      paintFloorUI();
    }, 520);

    setTimeout(() => {
      doors?.classList.remove('closed');
      arriveFx(floor);
      if (lift) lift.removeAttribute('data-dir');
    }, 1180);

    setTimeout(() => { state.busy = false; }, 1560);
  }

  swBtns.forEach(b => b.addEventListener('click', () => setFloor(Number(b.dataset.floor))));
  lbtns.forEach(b => b.addEventListener('click', () => setFloor(Number(b.dataset.goto))));

  /* ---------------- tilt (panel) ---------------- */
  if (finePointer && !reduced) {
    const plate = $('.lift-plate');
    const wrapEl = $('.hero-lift');
    if (plate && wrapEl) {
      wrapEl.addEventListener('pointermove', e => {
        const r = wrapEl.getBoundingClientRect();
        const dx = (e.clientX - r.left) / r.width - 0.5;
        const dy = (e.clientY - r.top) / r.height - 0.5;
        plate.style.setProperty('--ty', (dx * 6).toFixed(2) + 'deg');
        plate.style.setProperty('--tx', (-dy * 5).toFixed(2) + 'deg');
      });
      wrapEl.addEventListener('pointerleave', () => {
        plate.style.setProperty('--ty', '0deg');
        plate.style.setProperty('--tx', '0deg');
      });
    }
  }

  /* ---------------- tower cutaway ---------------- */
  const tower = $('#tower');
  const twCard = $('#twCard');
  const TOWER = {
    6: {
      floor: '6F', name: '공드림', badge: '초등 / 예비중',
      title: '평일 영어 수학, 토요일 없이',
      desc: '목동키가 만든 라이트 버전. 초등 고학년과 예비중1의 영어, 수학을 평일에만 봅니다.',
      list: ['예비초5, 6 / 예비중1', '월수금 또는 화목, 주 2회', '토요일 수업 없음'],
      link: '#dream', linkText: '6층 이야기 보기'
    },
    9: {
      floor: '9F', name: '목동키', badge: '중등 / 고등',
      title: '중등 내신부터 고등 입시까지',
      desc: '소수정예 수업과 1회 청강, 자습 계획까지 세우는 키플랜 자습으로 내신과 입시를 함께 봅니다.',
      list: ['중등, 고등 / 영어, 수학, 국어', '소수정예와 1회 청강', '2018년 개원'],
      link: '#key', linkText: '9층 이야기 보기'
    }
  };

  function paintTower(floor, animate) {
    if (!tower || !twCard) return;
    const data = TOWER[floor];
    $$('.tw-floor--brand', tower).forEach(el => {
      const on = el.dataset.tw === String(floor);
      el.classList.toggle('is-out', on);
      el.classList.toggle('is-dim', !on);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    twCard.dataset.floor = String(floor);
    $('#twcFloor').textContent = data.floor;
    $('#twcName').textContent = data.name;
    $('#twcBadge').textContent = data.badge;
    $('#twcTitle').textContent = data.title;
    $('#twcDesc').textContent = data.desc;
    const list = $('#twcList');
    list.innerHTML = '';
    data.list.forEach(t => {
      const li = document.createElement('li');
      li.textContent = t;
      list.appendChild(li);
    });
    const link = $('#twcLink');
    link.setAttribute('href', data.link);
    link.innerHTML = data.linkText + ' <svg aria-hidden="true"><use href="#i-arrow"/></svg>';
    if (animate) {
      twCard.animate(
        [{ opacity: .3, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
        { duration: reduced ? 1 : 320, easing: 'cubic-bezier(.2,.8,.2,1)' }
      );
    }
  }

  $$('.tw-floor--brand').forEach(el => {
    el.addEventListener('click', () => {
      sfx.click();
      paintTower(Number(el.dataset.tw), true);
    });
  });

  /* ---------------- flip quotes ---------------- */
  $$('[data-flip]').forEach(q => {
    q.setAttribute('aria-pressed', 'false');
    q.addEventListener('click', () => {
      q.classList.toggle('is-flipped');
      q.setAttribute('aria-pressed', q.classList.contains('is-flipped') ? 'true' : 'false');
      sfx.pop();
    });
  });

  /* ---------------- keys ---------------- */
  const keyBtn = $('#keys');
  const keySpotPanel = $('#keySpotPanel');
  const keySpotFoot = $('#keySpotFoot');
  const TREASURE_KEY = 'mdk-keys';

  function readKeys() {
    try {
      const raw = sessionStorage.getItem(TREASURE_KEY);
      if (raw) JSON.parse(raw).forEach(k => state.keys.add(k));
    } catch (e) {}
    if (state.keys.size) {
      state.keys.forEach(k => markKey(k, false));
      updateKeyCount(false);
    }
  }
  function markKey(id, pop = true) {
    if (id === 'panel') keySpotPanel?.classList.add('found');
    if (id === 'foot') keySpotFoot?.classList.add('found');
    if (id === 'maze') {
      const k = $('#mazeKey');
      if (k) k.style.opacity = '1';
    }
    if (pop && keyBtn) {
      keyBtn.classList.remove('pop');
      void keyBtn.offsetWidth;
      keyBtn.classList.add('pop');
    }
  }
  function updateKeyCount(withToast = true) {
    const n = state.keys.size;
    if (keyBtn) {
      keyBtn.querySelector('.keys-count b').textContent = String(n);
      keyBtn.setAttribute('aria-label', `모은 열쇠 ${n}개, 전체 3개`);
      keyBtn.classList.toggle('is-complete', n === 3);
    }
    if (withToast) toast(`열쇠를 찾았어요. ${n} / 3`);
  }
  function collectKey(id) {
    if (state.keys.has(id)) {
      if (id === 'foot') toast('이미 찾은 열쇠예요');
      return;
    }
    state.keys.add(id);
    try { sessionStorage.setItem(TREASURE_KEY, JSON.stringify([...state.keys])); } catch (e) {}
    markKey(id);
    sfx.key();
    updateKeyCount(true);
    if (id === 'maze') celebrate($('#mazeKey'));
    if (id === 'foot') celebrate(keySpotFoot);
    if (state.keys.size === 3) {
      setTimeout(() => {
        sfx.win();
        openModal();
        celebrate(keyBtn);
      }, 760);
    }
  }
  keySpotPanel?.addEventListener('click', () => collectKey('panel'));
  keySpotFoot?.addEventListener('click', () => collectKey('foot'));
  keyBtn?.addEventListener('click', () => {
    sfx.click();
    const n = state.keys.size;
    if (n === 3) openModal();
    else toast(`열쇠 ${n} / 3. 숨은 열쇠를 찾아보세요`);
  });

  /* ---------------- maze ---------------- */
  const mazePath = $('#mazePath');
  const mazeDot = $('#mazeDot');
  const mazeKey = $('#mazeKey');
  const mazeBtn = $('#mazeBtn');
  let mazeRunning = false;

  function runMaze() {
    if (!mazePath || mazeRunning) return;
    if (mazeKey && state.keys.has('maze')) {
      toast('이미 열쇠를 찾았어요');
      return;
    }
    mazeRunning = true;
    if (mazeDot) mazeDot.style.opacity = '1';
    sfx.click();
    if (mazeBtn) { mazeBtn.disabled = true; mazeBtn.textContent = '길을 따라가는 중'; }
    const len = mazePath.getTotalLength();
    const dur = reduced ? 200 : 2600;
    const t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const p = mazePath.getPointAtLength(len * e);
      if (mazeDot) { mazeDot.setAttribute('cx', p.x); mazeDot.setAttribute('cy', p.y); }
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        if (mazeKey) mazeKey.style.opacity = '1';
        if (mazeDot) mazeDot.style.opacity = '0';
        mazeRunning = false;
        if (mazeBtn) { mazeBtn.disabled = false; mazeBtn.textContent = '다시 따라가기'; }
        collectKey('maze');
      }
    };
    requestAnimationFrame(step);
  }
  mazeBtn?.addEventListener('click', runMaze);

  /* ---------------- modal ---------------- */
  const modal = $('#modal');
  let lastFocus = null;
  function openModal() {
    if (!modal) return;
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('#modalClose')?.focus();
    celebrate($('.modal-stamp'));
  }
  function closeModal() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.style.overflow = '';
    lastFocus?.focus?.();
  }
  $('#modalClose')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', e => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab' && modal && !modal.hidden) {
      const f = $$('a,button', modal).filter(el => !el.disabled);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* ---------------- sound toggle ---------------- */
  const soundBtn = $('#soundBtn');
  function paintSound() {
    if (!soundBtn) return;
    soundBtn.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    soundBtn.setAttribute('aria-label', state.sound ? '효과음 켜짐, 끄기' : '효과음 꺼짐, 켜기');
  }
  paintSound();
  soundBtn?.addEventListener('click', () => {
    state.sound = !state.sound;
    localStorage.setItem('mdk-sound', state.sound ? 'on' : 'off');
    paintSound();
    if (state.sound) { sfx.pop(); toast('효과음을 켰어요'); }
  });

  /* ---------------- diagnostic ---------------- */
  const answers = { grade: null, concern: null, goal: null };
  const gradeLabel = { s56: '예비초5, 6', p1: '예비중1', m: '중등', h: '고등' };
  const concernLabel = {
    careless: '아는 문제를 또 틀림',
    reading: '단어는 아는데 해석이 막힘',
    load: '학원 가는 것이 버거움',
    grade: '내신이 오르지 않음',
    admission: '입시가 막막함'
  };
  const goalLabel = { base: '기초 구멍 메우기', inner: '중등 내신 잡기', exam: '고등 입시 준비', habit: '꾸준한 습관' };
  let dxStep = 1;

  const dx = $('#dx');
  const dxBar = $('#dxBar');
  const dxStepLabel = $('#dxStepLabel');
  const dxBack = $('#dxBack');
  const dxHint = $('#dxHint');
  const dxResult = $('#dxResult');

  function renderStep() {
    $$('.dx-step').forEach(s => { s.hidden = Number(s.dataset.step) !== dxStep; s.classList.toggle('is-on', Number(s.dataset.step) === dxStep); });
    if (dxBar) dxBar.style.width = (dxStep / 3) * 100 + '%';
    if (dxStepLabel) dxStepLabel.textContent = `${dxStep} / 3`;
    if (dxBack) dxBack.hidden = dxStep === 1;
    const hints = [
      '항목을 누르면 다음 단계로 넘어갑니다',
      '가장 가까운 고민 하나를 골라 주세요',
      '마지막 단계입니다. 목표를 골라 주세요'
    ];
    if (dxHint) dxHint.textContent = hints[dxStep - 1];
    $$('.dx-opts button').forEach(b => {
      b.classList.toggle('is-on', answers[b.dataset.group] === b.dataset.value);
    });
  }

  $$('.dx-opts button').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = btn.dataset.group;
      answers[g] = btn.dataset.value;
      $$(`.dx-opts button[data-group="${g}"]`).forEach(b => b.classList.toggle('is-on', b === btn));
      sfx.click();
      if (dxStep < 3) {
        setTimeout(() => { dxStep++; renderStep(); }, 210);
      } else {
        setTimeout(showResult, 260);
      }
    });
  });
  dxBack?.addEventListener('click', () => {
    if (dxStep > 1) { dxStep--; renderStep(); sfx.click(); }
  });

  function planFor() {
    const grade = answers.grade;
    const concern = answers.concern;
    const goal = answers.goal;
    const isDream = grade === 's56' || grade === 'p1';
    const floor = isDream ? 6 : 9;

    let reason = '';
    if (grade === 's56') reason = '예비초5, 6은 6층 공드림의 평일반 대상입니다. 토요일 수업 없이 월수금 또는 화목으로 시작할 수 있어요.';
    else if (grade === 'p1') reason = '예비중1은 6층 공드림의 평일반 대상입니다. 중등 첫 시험 전에 풀이 과정과 끊어 읽기를 잡고, 필요하면 9층 목동키로 이어 갈 수 있어요.';
    else if (grade === 'm') reason = '중등 내신은 9층 목동키에서 봅니다. 소수정예 수업과 1회 청강으로 아이에게 맞는 반인지 먼저 확인할 수 있어요.';
    else reason = '고등은 내신과 입시를 함께 봅니다. 9층 상담에서 지금 성적과 목표를 기준으로 방향을 정리해 드립니다.';

    const dreamBullets = {
      careless: '수학은 정답보다 풀이 과정을 먼저 봅니다. 조건을 놓쳤는지, 계산에서 실수했는지 한 줄씩 확인합니다.',
      reading: '영어는 문장을 끊어 읽으며 해석이 막히는 지점부터 찾습니다.',
      load: '토요일 수업 없이 주 2회 평일반으로 시작합니다.',
      grade: '중등 첫 시험 범위에 맞춰 서술형과 풀이 과정을 미리 연습합니다.',
      admission: '6층에서 기초를 잡고 9층 목동키의 내신, 입시 흐름으로 이어 갑니다.'
    };
    const keyBullets = {
      careless: '내신 범위에서 반복해서 틀리는 유형을 먼저 분류하고 풀이 과정을 봅니다.',
      reading: '긴 지문 독해와 어휘를 내신 범위에 맞춰 훈련합니다.',
      load: '학원에 오는 시간에 자습 계획을 함께 세워, 쓸 수 있는 시간을 효율적으로 만듭니다.',
      grade: '학교별 시험 범위에 맞춘 소수정예 수업과 1회 청강을 안내합니다.',
      admission: '내신과 모의고사 흐름을 함께 보며 고등 3년을 설계합니다.'
    };
    const goalBullets = {
      base: '기초가 비어 있는 단원부터 확인하고, 아이에게 맞는 교재와 문제를 정합니다.',
      inner: '내신 범위를 기준으로 반별 시간표와 수강료를 안내받으세요.',
      exam: '장기 흐름은 9층 상담에서 지금 성적과 목표를 기준으로 설계합니다.',
      habit: '아이가 지치지 않는 시간표로 오래 다니는 것을 먼저 봅니다.'
    };

    const bullets = [
      (isDream ? dreamBullets : keyBullets)[concern] || '',
      goalBullets[goal] || '',
      isDream
        ? '같은 건물 9층에 목동키가 있어, 중등으로 올라가도 학습 이력을 이어 갑니다.'
        : '6층 공드림에서 시작한 아이도 같은 기준으로 9층에 올라올 수 있습니다.'
    ].filter(Boolean);

    return {
      floor,
      title: isDream ? '6층 공드림에서 시작해 보세요' : '9층 목동키에서 시작해 보세요',
      reason,
      bullets
    };
  }

  function showResult() {
    const plan = planFor();
    if (dx) dx.hidden = true;
    if (!dxResult) return;
    dxResult.hidden = false;

    const chip = $('#drChip');
    if (chip) {
      chip.textContent = plan.floor === 6 ? '6F 공드림' : '9F 목동키';
      chip.className = 'floor-chip ' + (plan.floor === 6 ? 'floor-chip--lime' : 'floor-chip--navy');
    }
    $('#drTitle').textContent = plan.title;
    $('#drReason').textContent = plan.reason;
    const list = $('#drList');
    list.innerHTML = '';
    plan.bullets.forEach(b => {
      const li = document.createElement('li');
      li.textContent = b;
      list.appendChild(li);
    });
    const cta = $('#drCta');
    if (cta) cta.textContent = plan.floor === 6 ? '6층 공드림 상담하기' : '9층 목동키 상담하기';
    dxResult.dataset.planFloor = String(plan.floor);
    dxResult.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    sfx.win();
    celebrate(dxResult);
    toast(plan.floor === 6 ? '6층 공드림이 잘 맞아 보여요' : '9층 목동키가 잘 맞아 보여요');
  }

  $('#drReset')?.addEventListener('click', () => {
    answers.grade = answers.concern = answers.goal = null;
    dxStep = 1;
    dxResult.hidden = true;
    if (dx) dx.hidden = false;
    $$('.dx-opts button').forEach(b => b.classList.remove('is-on'));
    renderStep();
    dx?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
    sfx.click();
  });

  $('#drCopy')?.addEventListener('click', async () => {
    const plan = planFor();
    const text = [
      '[공드림 6층 / 목동키 9층 학습 진단]',
      `학년: ${gradeLabel[answers.grade] || ''}`,
      `고민: ${concernLabel[answers.concern] || ''}`,
      `목표: ${goalLabel[answers.goal] || ''}`,
      `추천: ${plan.floor === 6 ? '6층 공드림' : '9층 목동키'}`,
      `이유: ${plan.reason}`,
      '계획:',
      ...plan.bullets.map(b => `- ${b}`),
      '문의: 카카오톡 채널 https://pf.kakao.com/_yHlpxb',
      '경기 김포시 김포한강9로 73 김포센트럴프라자 6층 606호(공드림) / 9층 904호, 905호(목동키)'
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast('플랜 문장을 복사했어요');
      sfx.pop();
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); toast('플랜 문장을 복사했어요'); } catch (err) { toast('복사가 막혀 있어요'); }
      ta.remove();
    }
  });

  /* ---------------- bridge ---------------- */
  $$('.bp').forEach(b => {
    b.addEventListener('click', () => {
      const i = b.dataset.stage;
      $$('.bp').forEach(x => x.classList.toggle('is-on', x === b));
      $$('.bd-panel').forEach(p => { p.hidden = p.dataset.stagePanel !== i; });
      const line = $('.bridge-line i');
      if (line) line.style.width = (Number(i) / 3) * 100 + '%';
      sfx.click();
    });
  });

  /* ---------------- reveal / count / bars ---------------- */
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) {
        en.target.classList.add('in');
        io.unobserve(en.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal').forEach(el => io.observe(el));

  const barIO = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add('in'); barIO.unobserve(en.target); }
    });
  }, { threshold: 0.35 });
  $$('.tt-row').forEach(el => barIO.observe(el));

  function countUp(el) {
    const target = Number(el.dataset.count);
    if (!Number.isFinite(target)) return;
    if (reduced) { el.textContent = String(target); return; }
    const big = target > 1000;
    const from = big ? target - 120 : 0;
    const t0 = performance.now();
    const dur = 1100;
    const step = now => {
      const t = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      el.textContent = String(Math.round(from + (target - from) * e));
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = String(target);
    };
    requestAnimationFrame(step);
  }
  const countIO = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) { countUp(en.target); countIO.unobserve(en.target); }
    });
  }, { threshold: 0.5 });
  $$('[data-count]').forEach(el => countIO.observe(el));

  /* ---------------- ripple ---------------- */
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('.btn');
    if (!b) return;
    const r = b.getBoundingClientRect();
    const s = Math.max(r.width, r.height);
    const span = document.createElement('span');
    span.className = 'ripple';
    span.style.width = span.style.height = s + 'px';
    span.style.left = e.clientX - r.left - s / 2 + 'px';
    span.style.top = e.clientY - r.top - s / 2 + 'px';
    b.appendChild(span);
    setTimeout(() => span.remove(), 650);
    sfx.click();
  });

  /* ---------------- copy address ---------------- */
  $('#copyAddr')?.addEventListener('click', async () => {
    const text = '경기 김포시 김포한강9로 73 김포센트럴프라자 6층 606호(공드림), 9층 904호, 905호(목동키)';
    try {
      await navigator.clipboard.writeText(text);
      toast('주소를 복사했어요');
    } catch (e) {
      toast('주소: 경기 김포시 김포한강9로 73');
    }
    sfx.pop();
  });

  /* ---------------- init ---------------- */
  paintTheme();
  paintFloorUI();
  paintTower(6, false);
  readKeys();
  renderStep();
  window.addEventListener('resize', placeCar);
  window.addEventListener('load', placeCar);
  setTimeout(placeCar, 400);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeCar);
})();
