/* =========================================================
   공드림 6F / 목동키 9F  / v3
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
    }, 2400);
  }

  /* ---------------- confetti ---------------- */
  const canvas = $('#confetti');
  const ctx2d = canvas.getContext('2d');
  let parts = [];
  let raf = null;
  const palette = ['#A3E635', '#FDE047', '#D9F99D', '#111827', '#FFFFFF', '#65A30D'];

  function fitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  function burst(x, y, count = 24, spread = 1) {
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
    burst(r.left + r.width / 2, r.top + r.height / 2, 30, 1.1);
    setTimeout(() => burst(window.innerWidth * 0.24, window.innerHeight * 0.4, 20, 1), 120);
    setTimeout(() => burst(window.innerWidth * 0.76, window.innerHeight * 0.36, 20, 1), 200);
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
    if (themeColor) themeColor.setAttribute('content', state.mode === 'dream' ? '#FDE047' : '#0F172A');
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

  /* 화면 우측 플로팅 미니 엘리베이터 */
  const miniLift = $('#miniLift');
  const miniFloor = $('#mlFloor');
  const miniBtns = $$('.ml-btn');
  let heroOut = false;
  let mapNear = false;

  function paintMini() {
    if (!miniLift) return;
    if (miniFloor) miniFloor.textContent = String(state.floor);
    miniBtns.forEach(b => {
      const on = b.dataset.floor === String(state.floor);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncMini() {
    if (!miniLift) return;
    const on = heroOut && !mapNear && window.scrollY > 80;
    miniLift.classList.toggle('is-on', on);
    miniLift.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  miniBtns.forEach(b => b.addEventListener('click', () => setFloor(Number(b.dataset.floor))));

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
    placeCar();
    paintMini();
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
      if (!opts.silent) setTimeout(() => toast(`이미 ${floor}층 ${FLOOR[floor].name}이에요`), 140);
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

  /* ---------------- keys ---------------- */
  const keyBtn = $('#keys');
  const keySpotPanel = $('#keySpotPanel');
  const keySpotFoot = $('#keySpotFoot');
  const TREASURE_KEY = 'mdk-keys';

  function slotEl(id) {
    return $(`.kSlot[data-slot="${id}"]`);
  }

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
    const slot = slotEl(id);
    if (slot) {
      slot.classList.add('found');
      const st = slot.querySelector('.ks-state');
      if (st) st.textContent = '찾음';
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
      if (id === 'foot' || id === 'panel') toast('이미 찾은 열쇠예요');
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
    reading: '긴 문장에서 막힘',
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
      '가장 가까운 고민 하나만',
      '마지막 단계입니다'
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
        setTimeout(() => { dxStep++; renderStep(); }, 200);
      } else {
        setTimeout(showResult, 240);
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
    if (grade === 's56') reason = '예비초5, 6은 6층 평일반 대상입니다.';
    else if (grade === 'p1') reason = '예비중1은 6층 평일반에서 시작합니다.';
    else if (grade === 'm') reason = '중등 내신은 9층에서 봅니다.';
    else reason = '고등은 9층에서 입시까지 함께 봅니다.';

    const dreamBullets = {
      careless: '수학은 정답보다 풀이 과정을 먼저 봅니다.',
      reading: '영어는 끊어 읽기부터 시작합니다.',
      load: '토요일 없이 주 2회 평일반으로 시작합니다.',
      grade: '중등 첫 시험 범위에 맞춰 미리 연습합니다.',
      admission: '6층에서 기초를 잡고 9층으로 이어 갑니다.'
    };
    const keyBullets = {
      careless: '내신 범위에서 반복해서 틀리는 유형부터 봅니다.',
      reading: '긴 지문 독해를 내신 범위에 맞춰 훈련합니다.',
      load: '자습 계획을 함께 세워 시간을 효율적으로 씁니다.',
      grade: '학교별 시험 범위에 맞춘 소수정예 수업입니다.',
      admission: '내신과 모의고사 흐름을 함께 봅니다.'
    };
    const goalBullets = {
      base: '기초가 빈 단원부터 확인합니다.',
      inner: '내신 범위 기준으로 반과 수강료를 안내합니다.',
      exam: '9층 상담에서 지금 성적과 목표로 방향을 잡습니다.',
      habit: '아이가 지치지 않는 시간표를 먼저 봅니다.'
    };

    const bullets = [
      (isDream ? dreamBullets : keyBullets)[concern] || '',
      goalBullets[goal] || '',
      isDream ? '9층으로 올라가도 같은 기준입니다.' : '6층에서 올라온 아이도 그대로 이어집니다.'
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
      ...plan.bullets.map(b => `- ${b}`),
      '문의: 카카오톡 채널 https://pf.kakao.com/_yHlpxb'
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

  /* ---------------- reveal ---------------- */
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) {
        en.target.classList.add('in');
        io.unobserve(en.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
  $$('.reveal').forEach(el => io.observe(el));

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

  /* ---------------- floating mini lift ---------------- */
  if (miniLift) {
    if ('IntersectionObserver' in window) {
      const heroLiftEl = $('#lift');
      if (heroLiftEl) {
        new IntersectionObserver(es => {
          heroOut = !es[0].isIntersecting || es[0].intersectionRatio < 0.5;
          syncMini();
        }, { threshold: [0, 0.25, 0.5, 0.8] }).observe(heroLiftEl);
      }
      const mapEl = $('#map3d');
      if (mapEl) {
        new IntersectionObserver(es => {
          mapNear = es[0].isIntersecting && es[0].intersectionRatio > 0.2;
          syncMini();
        }, { threshold: [0, 0.2, 0.55] }).observe(mapEl);
      }
    }
    window.addEventListener('scroll', syncMini, { passive: true });
    syncMini();
  }

  /* ---------------- init ---------------- */
  paintTheme();
  paintFloorUI();
  readKeys();
  renderStep();
  window.addEventListener('resize', placeCar);
  window.addEventListener('load', placeCar);
  setTimeout(placeCar, 400);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeCar);
})();
