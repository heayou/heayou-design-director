/* 구래동 오시는 길 3D
   Canvas 2D 아이소메트릭(정사영) 렌더러
   구래역 4번 출구 -> 김포한강9로 횡단보도 -> 김포센트럴프라자 (346m, 도보 6분)
   드래그 회전, 기울이기, 확대, 핀 포커스, 도보 길안내 시뮬레이션
*/
(function () {
  'use strict';

  var stage = document.getElementById('map3d');
  if (!stage) { return; }
  var canvas = document.getElementById('mapCanvas');
  var ctx = canvas.getContext('2d');
  if (!ctx) { return; }

  var bubble = document.getElementById('mapBubble');
  var hintEl = document.getElementById('mapHint');
  var simBtn = document.getElementById('mapPlay');
  var simBtnLabel = simBtn ? simBtn.querySelector('.mapbtn-label') : null;
  var simText = document.getElementById('mapText');
  var simSteps = [].slice.call(document.querySelectorAll('.mstep'));
  var pinEls = [].slice.call(document.querySelectorAll('.locpin'));

  var REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ============================================================
     1. 무대 좌표와 카메라
     x = 동쪽, y = 북쪽, z = 높이 (단위 m, 이해를 돕기 위한 축약)
     ============================================================ */
  var BASE_YAW = 0.32;
  var BASE_PITCH = 0.60;
  var baseYaw = BASE_YAW, basePitch = BASE_PITCH;
  var PITCH_MIN = 0.34;
  var PITCH_MAX = 1.10;
  var YAW_RANGE = 0.58;

  /* 구래역 4번 출구 -> 보도 -> 횡단보도 -> 북측 보도 -> 건물 (346m) */
  var ROUTE = [
    [-96, -13], [-96, -10.5], [-50, -10.5], [-50, 10.5], [58, 10.5], [58, 14]
  ];
  var TOTAL = 346;

  var FIT = { x0: -176, x1: 158, y0: -52, y1: 56, z1: 36 };
  var GROUND = { x0: -320, x1: 380, y0: -300, y1: 300 };

  var cam = { yaw: BASE_YAW, pitch: BASE_PITCH, zoom: 1, fx: 0, fy: 0, cx: 0, cy: 0, s: 4 };
  var goal = { yaw: BASE_YAW, pitch: BASE_PITCH, zoom: 1, fx: 0, fy: 0, cx: 0, cy: 0 };
  var view = { yaw: BASE_YAW, pitch: BASE_PITCH };
  var baseScale = 4;
  var baseCx = 0, baseCy = 0, focusCx = 0, focusCy = 0;
  var W = 0, H = 0, DPR = 1;
  var pads = { l: 40, r: 40, t: 56, b: 104 };

  var CY = 1, SY = 0, SP = 0, CP = 1;
  var NCX = 0, NCY = 0, NCZ = 1;

  function prepCam() {
    CY = Math.cos(cam.yaw); SY = Math.sin(cam.yaw);
    SP = Math.sin(cam.pitch); CP = Math.cos(cam.pitch);
    NCX = -SY * CP; NCY = -CY * CP; NCZ = SP;
  }
  function px(x, y) {
    var dx = x - cam.fx, dy = y - cam.fy;
    return cam.cx + (dx * CY - dy * SY) * cam.s;
  }
  function py(x, y, z) {
    var dx = x - cam.fx, dy = y - cam.fy;
    return cam.cy - ((dx * SY + dy * CY) * SP + z * CP) * cam.s;
  }
  function pdepth(x, y, z) {
    var dx = x - cam.fx, dy = y - cam.fy;
    return z * SP - (dx * SY + dy * CY) * CP;
  }

  /* ============================================================
     2. 색
     ============================================================ */
  var C = {
    ground: '#EDF0F6',
    block: '#F8FAFD',
    block2: '#F2F5FA',
    road: '#2E394D',
    roadLine: '#8C9AB0',
    walk: '#DFE5EF',
    plaza: '#E8EDF5',
    tower: '#FFFFFF',
    towerSide: '#F3F6FB',
    glass: '#CBD9EA',
    navy: '#12274C',
    navyDeep: '#0A1730',
    azure: '#6E9BFF',
    lime: '#B8EA38',
    daiso: '#E2683C',
    tree: '#9DB37A',
    treeDark: '#78904F',
    station: '#E6ECF4',
    stationRoof: '#B9C5D6',
    pink: '#EFD9DE'
  };

  var N_TOP = [0, 0, 1], N_S = [0, -1, 0], N_N = [0, 1, 0], N_W = [-1, 0, 0], N_E = [1, 0, 0];

  function shadeHex(hex, f) {
    if (hex.charAt(0) !== '#') { return hex; }
    var n = parseInt(hex.slice(1), 16);
    var r = Math.min(255, Math.round(((n >> 16) & 255) * f));
    var g = Math.min(255, Math.round(((n >> 8) & 255) * f));
    var b = Math.min(255, Math.round((n & 255) * f));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  /* ============================================================
     3. 장면 구성
     ============================================================ */
  var flats = [];
  var shadows = [];
  var units = [];
  var walkUnits = [];
  var labels = [];
  var wallLabels = [];
  var movers = [];
  var cur = null;

  function flat(pts, fill, o) {
    flats.push({ pts: pts, fill: fill, alpha: o && o.alpha != null ? o.alpha : null });
  }
  function rect(x0, y0, x1, y1, z, fill, o) {
    flat([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], fill, o);
  }
  function unit(dx, dy, dz, toWalk) {
    cur = { faces: [], circles: [], dc: [dx, dy, dz] };
    (toWalk ? walkUnits : units).push(cur);
    return cur;
  }
  function face(pts, fill, n, o) {
    cur.faces.push({ pts: pts, fill: fill, n: n || null, alpha: o && o.alpha != null ? o.alpha : null });
  }
  function box(x0, y0, x1, y1, z0, z1, color, o) {
    o = o || {};
    var ft = o.top == null ? 1 : o.top;
    var fs = o.south == null ? 0.84 : o.south;
    var fw = o.west == null ? 0.73 : o.west;
    var fn = o.north == null ? 0.67 : o.north;
    var fe = o.east == null ? 0.6 : o.east;
    face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], shadeHex(color, ft), N_TOP, o);
    face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], shadeHex(color, fs), N_S, o);
    face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shadeHex(color, fn), N_N, o);
    face([[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]], shadeHex(color, fw), N_W, o);
    face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], shadeHex(color, fe), N_E, o);
  }
  function shadow(x0, y0, x1, y1, dx, dy) {
    shadows.push([[x0 + dx, y0 + dy], [x1 + dx, y0 + dy], [x1 + dx, y1 + dy], [x0 + dx, y1 + dy]]);
  }
  function facadeWindows(x0, x1, y, z0, z1, cols, rows, color, seed) {
    var span = x1 - x0;
    if (span < 1.6) { return; }
    var cw = span / cols, rh = (z1 - z0) / rows;
    for (var r = 0; r < rows; r++) {
      for (var c = 0; c < cols; c++) {
        var wx0 = x0 + c * cw + cw * 0.24;
        var wx1 = wx0 + cw * 0.48;
        var wz0 = z0 + r * rh + rh * 0.18;
        var wz1 = wz0 + rh * 0.46;
        var t = (seed * 3 + r * 7 + c * 13) % 7;
        if (t === 2) { continue; }
        face([[wx0, y, wz0], [wx1, y, wz0], [wx1, y, wz1], [wx0, y, wz1]],
          t === 0 ? '#E8F0FA' : color, N_S);
      }
    }
  }
  function building(x0, y0, x1, y1, h, color, o) {
    o = o || {};
    var u = unit((x0 + x1) / 2, (y0 + y1) / 2, h * 0.5);
    box(x0, y0, x1, y1, 0, h, color, o);
    if (o.windows !== false) {
      var cols = Math.max(1, Math.round((x1 - x0) / 3.4));
      var rows = Math.max(1, Math.floor((h - 1.6) / 3.0));
      facadeWindows(x0 + 0.5, x1 - 0.5, y0 - 0.07, 1.7, h - 0.8, cols, rows, o.win || '#FFFFFF', o.seed || 1);
    }
    if (o.roof !== false) {
      box(x0 + 0.4, y0 + 0.4, x1 - 0.4, y1 - 0.4, h, h + 0.5, shadeHex(color, 1.04));
    }
    shadow(x0, y0, x1, y1, 2.0, -1.8);
    return u;
  }
  function tree(x, y, z, r) {
    var u = unit(x, y, z * 0.55);
    box(x - 0.26, y - 0.26, x + 0.26, y + 0.26, 0, z * 0.62, '#A6967B');
    u.circles.push({ x: x, y: y, z: z, r: r });
  }
  function wallLabel(x, y, z, text, size, color, align) {
    wallLabels.push({ x: x, y: y, z: z, t: text, size: size, color: color, align: align || 'center' });
  }

  function buildScene() {
    /* ---------- 바닥 ---------- */
    rect(GROUND.x0, GROUND.y0, GROUND.x1, GROUND.y1, 0, C.ground);
    rect(GROUND.x0, 13, GROUND.x1, GROUND.y1, 0.01, C.block);
    rect(GROUND.x0, GROUND.y0, GROUND.x1, -13, 0.01, C.block);

    /* ---------- 도로 ---------- */
    rect(GROUND.x0, -8, GROUND.x1, 8, 0.03, C.road);          /* 김포한강9로 */
    rect(-58, GROUND.y0, -44, 8, 0.04, C.road);              /* 구래역 앞 샛길 */

    /* 차선 */
    for (var lx = GROUND.x0 + 4; lx < GROUND.x1 - 6; lx += 8) {
      if (lx > -62 && lx < -40) { continue; }
      rect(lx, -0.24, lx + 4.0, 0.24, 0.05, C.roadLine, { alpha: 0.5 });
    }
    for (var ly = -16; ly > -120; ly -= 8) { rect(-51.2, ly, -50.8, ly + 4, 0.05, C.roadLine, { alpha: 0.45 }); }

    /* 횡단보도: 김포한강9로 (남북 보행) */
    for (var cy0 = -7.2; cy0 < 7.4; cy0 += 1.7) { rect(-54.4, cy0, -50.4, cy0 + 0.8, 0.06, '#F4F7FB', { alpha: 0.94 }); }
    /* 횡단보도: 사거리 동측 */
    for (var cx0 = -57.2; cx0 < -44.8; cx0 += 1.7) { rect(cx0, -11.4, cx0 + 0.8, -8.4, 0.06, '#F4F7FB', { alpha: 0.9 }); }

    /* ---------- 보도 ---------- */
    function walkway(x0, y0, x1, y1) {
      var u = unit((x0 + x1) / 2, (y0 + y1) / 2, 0.09, true);
      box(x0, y0, x1, y1, 0, 0.16, C.walk, { top: 1, south: 0.9, west: 0.8 });
      return u;
    }
    walkway(GROUND.x0, -12.4, -58, -8);
    walkway(-44, -12.4, GROUND.x1, -8);
    walkway(GROUND.x0, 8, -58, 12.4);
    walkway(-44, 8, GROUND.x1, 12.4);
    walkway(-61, GROUND.y0, -57, -13);
    walkway(-45, GROUND.y0, -41, -13);

    /* 역 앞 광장 */
    rect(-152, -46, -62, -13, 0.025, C.plaza);

    /* ---------- 구래역 (고가역) ---------- */
    var st = unit(-134, -34, 7);
    /* 승강장 데크 */
    box(-170, -47, -100, -24, 7.4, 9.2, '#DEE6F0', { top: 1.02 });
    /* 하부 기둥 */
    for (var cxs = -167; cxs < -103; cxs += 11) {
      box(cxs, -40, cxs + 1.7, -38.3, 0, 7.4, '#C7D2E0', { top: 1.02 });
      box(cxs, -31, cxs + 1.7, -29.3, 0, 7.4, '#C7D2E0', { top: 1.02 });
    }
    /* 캐노피 (승강장 절반만 덮는다) */
    box(-170, -48, -134, -23, 11.6, 12.4, C.stationRoof, { top: 1.06 });
    for (var cxp = -168; cxp < -132; cxp += 9) {
      box(cxp, -47, cxp + 0.9, -46.1, 9.2, 11.6, '#B3C0D2');
      box(cxp, -24, cxp + 0.9, -23.1, 9.2, 11.6, '#B3C0D2');
    }
    /* 승강장 위 유리 대합실 */
    box(-164, -45, -110, -28, 9.2, 11.4, '#D7E7F6', { top: 1.01, south: 1.0, west: 0.94 });
    for (var gx = -162; gx < -110; gx += 8) {
      box(gx, -28.4, gx + 0.8, -27.8, 9.2, 11.4, '#9FB8D2', { top: 1.02, south: 1.0 });
    }
    box(-164, -28.5, -110, -27.8, 11.4, 12.0, '#B9C5D6', { top: 1.06 });
    /* 남측 유리면 */
    box(-168, -24.6, -102, -23.8, 7.4, 9.2, '#CFE0F2', { top: 1.02, south: 0.96 });
    /* 사인 밴드 */
    box(-166, -24.2, -104, -23.4, 9.4, 10.9, C.navy, { top: 1.08 });
    wallLabel(-135, -23.55, 10.15, '구래역', 1.25, '#EAF2FF', 'center');
    /* 역명 피라미드 표지판 */
    box(-124, -40, -110, -38.2, 12.0, 15.6, C.navy, { top: 1.05, south: 1.02 });
    wallLabel(-117, -38.0, 13.8, '구래역', 1.5, '#EAF2FF', 'center');

    /* 4번 출구 */
    var ex = unit(-96, -18, 3);
    box(-104, -23, -90, -13, 0, 5.6, '#F2F6FC');
    box(-104.6, -23.6, -89.4, -12.4, 5.6, 6.5, C.navy, { top: 1.08 });
    /* 유리면 */
    face([[-103.4, -12.94, 0.2], [-90.6, -12.94, 0.2], [-90.6, -12.94, 4.9], [-103.4, -12.94, 4.9]], '#C6DCF0', N_S);
    face([[-103.4, -12.92, 0.2], [-97.6, -12.92, 0.2], [-97.6, -12.92, 4.9], [-103.4, -12.92, 4.9]], '#B4D2EB', N_S);
    /* 안내판 */
    box(-101.4, -13.0, -92.6, -12.55, 5.05, 5.55, '#FFFFFF', { top: 1.02 });
    wallLabel(-97, -13.12, 5.3, '4', 1.25, C.navy, 'center');
    /* 출구 계단 */
    box(-104, -13.2, -90, -12.2, 0, 0.5, '#D9E2EE', { top: 1.02 });
    shadow(-104, -23, -90, -13, 1.8, -1.6);

    /* ---------- 북측 상가 ---------- */
    building(-36, 14, -6, 40, 10.5, '#E9EEF6', { seed: 4 });
    building(-2, 14, 30, 42, 8.2, '#F2F4F8', { seed: 2 });
    building(34, 14, 54, 38, 13.2, '#E4EAF3', { seed: 6 });
    building(96, 14, 128, 42, 8.4, '#F6F7FA', { seed: 3, win: '#FFFFFF' });
    building(132, 14, 152, 40, 11.8, '#E8EDF5', { seed: 5 });
    /* 다이소 1층 스토어프론트 */
    box(96.1, 13.5, 127.9, 14.08, 0, 4.4, C.daiso, { top: 1.04, south: 0.98 });
    box(96.1, 13.42, 127.9, 14.06, 4.4, 5.9, '#FFFFFF', { top: 1.02 });
    box(96.1, 13.34, 127.9, 14.02, 5.9, 7.0, C.daiso, { top: 1.08, south: 1.02 });
    wallLabel(112, 13.28, 6.45, '다이소', 1.15, '#FFF6F2', 'center');
    /* 주변 블록 */
    building(-74, 14, -44, 24, 7.2, '#EEF2F8', { windows: false });

    /* ---------- 남측 ---------- */
    building(-40, -46, -4, -16, 8.6, '#EFF3F9', { seed: 3 });
    building(2, -44, 40, -16, 11.2, '#E9EEF6', { seed: 5 });
    building(48, -46, 76, -16, 7.4, '#F3F6FA', { seed: 4 });
    building(88, -44, 118, -16, 9.6, C.pink, { seed: 2 });
    building(124, -46, 152, -16, 6.9, '#EDF1F7', { seed: 4 });

    /* ---------- 김포센트럴프라자 ---------- */
    var tw = unit(75, 31, 16.5);
    var H9 = 33;
    box(58, 14, 92, 48, 0, H9, C.tower, { top: 1, south: 0.97, west: 0.9 });
    /* 1층 은행 */
    face([[58.2, 13.94, 0], [91.8, 13.94, 0], [91.8, 13.94, 4.1], [58.2, 13.94, 4.1]], C.navy, N_S);
    face([[60, 13.9, 1.0], [72, 13.9, 1.0], [72, 13.9, 3.4], [60, 13.9, 3.4]], C.glass, N_S);
    face([[78, 13.9, 1.0], [90, 13.9, 1.0], [90, 13.9, 3.4], [78, 13.9, 3.4]], C.glass, N_S);
    face([[72.4, 13.86, 0.05], [77.6, 13.86, 0.05], [77.6, 13.86, 3.3], [72.4, 13.86, 3.3]], '#D7E6F6', N_S);
    /* 은행 표시 블록 */
    box(62, 13.5, 70, 14.05, 2.6, 3.9, '#1B3766', { top: 1.12 });
    /* 층 띠 */
    box(58.2, 13.8, 91.8, 14.02, 4.15, 4.6, '#DCE3EE', { top: 1.02 });
    /* 6F 공드림 띠 (돌출) */
    var f6z = H9 / 9 * 5 + 0.2;
    box(58.0, 13.55, 92.0, 14.05, f6z, f6z + 1.7, C.lime, { top: 1.06, south: 1.04 });
    /* 9F 목동키 띠 (돌출) */
    box(58.0, 13.55, 92.0, 14.05, H9 / 9 * 8, H9, C.navy, { top: 1.06, south: 1.02 });
    /* 옥상 표지 */
    box(60, 16, 74, 24, H9, H9 + 3.2, C.navy, { top: 1.05 });
    wallLabel(67, 15.9, H9 + 1.6, '공드림', 1.5, '#D8FA7C', 'center');
    /* 창 */
    facadeWindows(60, 90, 13.9, 5.0, f6z, 6, 2, '#C9D8EA', 3);
    facadeWindows(60, 90, 13.9, f6z + H9 / 9 + 0.3, H9 / 9 * 8 - 0.4, 6, 2, '#C9D8EA', 5);
    /* 옥상 */
    box(80, 30, 88, 40, H9, H9 + 1.0, '#DCE4EF');
    shadow(58, 14, 92, 48, 2.6, -2.4);

    /* ---------- 가로수 ---------- */
    [[-118, -11.2], [-82, -11.2], [-24, -11.2], [12, -11.2], [46, -11.2], [74, -11.2], [104, -11.2],
      [-120, 11.2], [-86, 11.2], [-20, 11.2], [16, 11.2], [48, 11.2], [88, 11.2], [126, 11.2]]
      .forEach(function (p, i) { tree(p[0], p[1], 4.2 + (i % 3) * 0.5, 1.7 + (i % 2) * 0.25); });

    /* ---------- 신호등 ---------- */
    [[-56, -12], [-42, 12]].forEach(function (p) {
      var u = unit(p[0], p[1], 2.2);
      box(p[0] - 0.2, p[1] - 0.2, p[0] + 0.2, p[1] + 0.2, 0, 4.6, '#B7C2D1');
      box(p[0] - 1.6, p[1] - 0.4, p[0] - 0.2, p[1] + 0.4, 3.6, 4.6, '#2E394D');
      u.circles.push({ x: p[0] - 1.2, y: p[1], z: 4.1, r: 0.35, c1: '#B8EA38', c2: '#8CBB1B' });
    });

    /* ---------- 차량 ---------- */
    var car1 = unit(-20, 4.2, 0.8);
    movers.push({ u: car1, x: -20, y: 4.2, dir: 1, speed: 8.6, color: '#4C6E8E', len: 5.4, w: 2.3, h: 1.5 });
    var car2 = unit(70, -4.2, 0.75);
    movers.push({ u: car2, x: 70, y: -4.2, dir: -1, speed: 6.6, color: '#8C97A8', len: 5.0, w: 2.2, h: 1.45 });
    var bus1 = unit(-60, 2.6, 1.6);
    movers.push({ u: bus1, x: -60, y: 2.6, dir: 1, speed: 5.4, color: '#2F5E49', len: 10.6, w: 2.6, h: 3.0 });

    /* ---------- 바닥 글자 ---------- */
    labels.push({ t: '김포한강9로', x: 24, y: 0, z: 0, axis: 'x', size: 3.2, color: 'rgba(240,245,252,.62)' });
    labels.push({ t: '구래역', x: -108, y: -30, z: 0.06, axis: 'x', size: 3.0, color: 'rgba(18,39,76,.42)' });

  }

  function buildCar(m, dt) {
    m.x += m.dir * m.speed * dt;
    if (m.dir > 0 && m.x > GROUND.x1 + 12) { m.x = GROUND.x0 - 12; }
    if (m.dir < 0 && m.x < GROUND.x0 - 12) { m.x = GROUND.x1 + 12; }
    var u = m.u;
    u.faces.length = 0;
    cur = u;
    u.dc[0] = m.x; u.dc[1] = m.y; u.dc[2] = m.h * 0.5;
    var x0 = m.x - m.len / 2, x1 = m.x + m.len / 2;
    var y0 = m.y - m.w / 2, y1 = m.y + m.w / 2;
    box(x0, y0, x1, y1, 0.14, m.h, m.color, { top: 1.1, south: 0.86, west: 0.74 });
    box(x0 + m.len * 0.24, y0 + 0.15, x1 - m.len * 0.24, y1 - 0.15, m.h, m.h + 0.55, '#D9E6F5', { top: 1.05 });
  }

  /* ============================================================
     4. 렌더링
     ============================================================ */
  function drawFace(f) {
    var n = f.n;
    if (n) {
      if (n[0] * NCX + n[1] * NCY + n[2] * NCZ <= 0.0001) { return; }
    }
    var p = f.pts, i, X, Y;
    ctx.beginPath();
    X = px(p[0][0], p[0][1]);
    Y = py(p[0][0], p[0][1], p[0][2]);
    ctx.moveTo(X, Y);
    for (i = 1; i < p.length; i++) {
      ctx.lineTo(px(p[i][0], p[i][1]), py(p[i][0], p[i][1], p[i][2]));
    }
    ctx.closePath();
    if (f.alpha != null) { ctx.globalAlpha = f.alpha; }
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawFlat(f) {
    var p = f.pts, i;
    ctx.beginPath();
    ctx.moveTo(px(p[0][0], p[0][1]), py(p[0][0], p[0][1], p[0][2]));
    for (i = 1; i < p.length; i++) {
      ctx.lineTo(px(p[i][0], p[i][1]), py(p[i][0], p[i][1], p[i][2]));
    }
    ctx.closePath();
    if (f.alpha != null) { ctx.globalAlpha = f.alpha; }
    ctx.fillStyle = f.fill;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawBackdrop() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#FBFCFE');
    g.addColorStop(0.42, '#F1F4F9');
    g.addColorStop(1, '#E4E9F2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function drawShadows() {
    ctx.fillStyle = 'rgba(18,39,76,0.08)';
    for (var i = 0; i < shadows.length; i++) {
      var p = shadows[i];
      ctx.beginPath();
      ctx.moveTo(px(p[0][0], p[0][1]), py(p[0][0], p[0][1], 0.1));
      for (var k = 1; k < p.length; k++) {
        ctx.lineTo(px(p[k][0], p[k][1]), py(p[k][0], p[k][1], 0.1));
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  /* ---------- 경로 ---------- */
  var segLen = [];
  (function () {
    for (var i = 0; i < ROUTE.length - 1; i++) {
      var dx = ROUTE[i + 1][0] - ROUTE[i][0];
      var dy = ROUTE[i + 1][1] - ROUTE[i][1];
      segLen.push(Math.sqrt(dx * dx + dy * dy));
    }
  })();
  var ROUTE_LEN = segLen.reduce(function (a, b) { return a + b; }, 0);
  var CROSS_D = segLen[0] + segLen[1];
  var ACROSS_D = CROSS_D + segLen[2];
  var STEP_D = [CROSS_D, ACROSS_D];

  var sim = { on: false, done: false, t: 0, dist: 0 };
  var TIMELINE = [
    { t: 0.0, d: 0 }, { t: 3.0, d: CROSS_D }, { t: 4.0, d: CROSS_D },
    { t: 6.0, d: ACROSS_D }, { t: 6.8, d: ACROSS_D }, { t: 9.4, d: ROUTE_LEN }
  ];
  var SIM_END = 10.0;

  function pointAt(d) {
    var acc = 0;
    for (var i = 0; i < segLen.length; i++) {
      if (d <= acc + segLen[i] || i === segLen.length - 1) {
        var t = segLen[i] ? Math.max(0, Math.min(1, (d - acc) / segLen[i])) : 0;
        return [
          ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * t,
          ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * t
        ];
      }
      acc += segLen[i];
    }
    return ROUTE[ROUTE.length - 1];
  }

  function routeTo(limit) {
    var pts = [], acc = 0, i;
    pts.push([ROUTE[0][0], ROUTE[0][1]]);
    if (limit == null) {
      for (i = 1; i < ROUTE.length; i++) { pts.push(ROUTE[i]); }
      return pts;
    }
    for (i = 0; i < segLen.length; i++) {
      if (limit >= acc + segLen[i]) {
        pts.push(ROUTE[i + 1]);
        acc += segLen[i];
      } else {
        var t = Math.max(0, (limit - acc) / segLen[i]);
        pts.push([
          ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * t,
          ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * t
        ]);
        return pts;
      }
    }
    return pts;
  }

  function strokePath(pts, z) {
    ctx.beginPath();
    ctx.moveTo(px(pts[0][0], pts[0][1]), py(pts[0][0], pts[0][1], z));
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(px(pts[i][0], pts[i][1]), py(pts[i][0], pts[i][1], z));
    }
  }

  function drawRoute(now) {
    var z = 0.3;
    var k = cam.s / baseScale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(18,39,76,0.18)';
    ctx.lineWidth = Math.max(5, 16 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(184,234,56,0.35)';
    ctx.lineWidth = Math.max(9, 28 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = '#A8DB2B';
    ctx.lineWidth = Math.max(5, 15 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = '#26340A';
    ctx.lineWidth = Math.max(2.2, 6.5 * k);
    ctx.stroke();

    strokePath(routeTo(null), z);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.4, 3 * k);
    if (ctx.setLineDash) {
      ctx.setLineDash([Math.max(2, 5 * k), Math.max(7, 14 * k)]);
      ctx.lineDashOffset = -(now * 0.03) % 1000;
    }
    ctx.stroke();
    if (ctx.setLineDash) { ctx.setLineDash([]); }

    if (sim.on && sim.dist > 0.2) {
      var pts = routeTo(sim.dist);
      strokePath(pts, z + 0.02);
      ctx.strokeStyle = 'rgba(184,234,56,0.55)';
      ctx.lineWidth = Math.max(7, 24 * k);
      ctx.stroke();
      strokePath(pts, z + 0.03);
      ctx.strokeStyle = '#5E8400';
      ctx.lineWidth = Math.max(3, 9 * k);
      ctx.stroke();
    }
  }

  function drawMarker(now) {
    if (!sim.on && sim.dist <= 0) { return; }
    var k = cam.s / baseScale;
    var p = pointAt(sim.dist);
    var X = px(p[0], p[1]), Y = py(p[0], p[1], 0.35);
    var pulse = 1 + Math.sin(now * 0.006) * 0.16;
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(7, 15 * k) * pulse, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(184,234,56,0.35)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(5, 9.4 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(3.2, 7 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#26340A';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(X, Y, Math.max(1.7, 3 * k), 0, Math.PI * 2);
    ctx.fillStyle = '#B8EA38';
    ctx.fill();
  }

  function drawLabels() {
    for (var i = 0; i < labels.length; i++) {
      var L = labels[i];
      var X = px(L.x, L.y), Y = py(L.x, L.y, L.z);
      if (X < -140 || X > W + 140 || Y < -80 || Y > H + 80) { continue; }
      var ax = L.axis === 'x' ? [CY, -SY * SP] : [-SY, -CY * SP];
      var ang = Math.atan2(ax[1], ax[0]);
      var size = Math.max(8, L.size * cam.s);
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(ang);
      ctx.font = '800 ' + size.toFixed(1) + 'px Pretendard, "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = L.color;
      var chars = L.t.split('');
      var widths = chars.map(function (c) { return ctx.measureText(c).width; });
      var total = widths.reduce(function (a, b) { return a + b; }, 0) + (chars.length - 1) * size * 0.16;
      var cx0 = -total / 2;
      for (var c2 = 0; c2 < chars.length; c2++) {
        ctx.fillText(chars[c2], cx0 + widths[c2] / 2, 0);
        cx0 += widths[c2] + size * 0.16;
      }
      ctx.restore();
    }
  }

  function drawWallLabels() {
    var ang = Math.atan2(-SY * SP, CY);
    for (var i = 0; i < wallLabels.length; i++) {
      var L = wallLabels[i];
      var X = px(L.x, L.y), Y = py(L.x, L.y, L.z);
      if (X < -160 || X > W + 160 || Y < -100 || Y > H + 100) { continue; }
      var size = Math.max(6, L.size * cam.s);
      ctx.save();
      ctx.translate(X, Y);
      ctx.rotate(ang);
      ctx.font = '800 ' + size.toFixed(1) + 'px Pretendard, "Noto Sans KR", sans-serif';
      ctx.textAlign = L.align;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = L.color;
      ctx.fillText(L.t, 0, 0);
      ctx.restore();
    }
  }

  function edgeFog() {
    var fw = W * 0.10, fh = H * 0.10, g;
    g = ctx.createLinearGradient(0, 0, fw, 0);
    g.addColorStop(0, 'rgba(244,246,250,0.9)'); g.addColorStop(1, 'rgba(244,246,250,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, fw, H);
    g = ctx.createLinearGradient(W, 0, W - fw, 0);
    g.addColorStop(0, 'rgba(241,244,249,0.9)'); g.addColorStop(1, 'rgba(241,244,249,0)');
    ctx.fillStyle = g; ctx.fillRect(W - fw, 0, fw, H);
    g = ctx.createLinearGradient(0, 0, 0, fh);
    g.addColorStop(0, 'rgba(251,252,254,0.92)'); g.addColorStop(1, 'rgba(251,252,254,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, fh);
    g = ctx.createLinearGradient(0, H, 0, H - fh * 1.5);
    g.addColorStop(0, 'rgba(228,233,242,0.92)'); g.addColorStop(1, 'rgba(228,233,242,0)');
    ctx.fillStyle = g; ctx.fillRect(0, H - fh * 1.5, W, fh * 1.5);
  }

  function drawUnitsOf(list) {
    var i, u;
    for (i = 0; i < list.length; i++) {
      u = list[i];
      u._d = pdepth(u.dc[0], u.dc[1], u.dc[2]);
    }
    list.sort(function (a, b) { return a._d - b._d; });
    for (i = 0; i < list.length; i++) {
      u = list[i];
      var f, fcs = u.faces;
      for (f = 0; f < fcs.length; f++) { drawFace(fcs[f]); }
      for (f = 0; f < u.circles.length; f++) {
        var cc = u.circles[f];
        var X = px(cc.x, cc.y), Y = py(cc.x, cc.y, cc.z);
        var r = cc.r * cam.s;
        var g2 = ctx.createRadialGradient(X - r * 0.35, Y - r * 0.4, r * 0.1, X, Y, r);
        if (cc.c1) {
          g2.addColorStop(0, cc.c1);
          g2.addColorStop(1, cc.c2 || cc.c1);
        } else {
          g2.addColorStop(0, '#B7CFA0');
          g2.addColorStop(0.62, C.tree);
          g2.addColorStop(1, C.treeDark);
        }
        ctx.beginPath();
        ctx.arc(X, Y, Math.max(1, r), 0, Math.PI * 2);
        ctx.fillStyle = g2;
        ctx.fill();
      }
    }
  }

  function render(now) {
    prepCam();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBackdrop();
    for (var i = 0; i < flats.length; i++) { drawFlat(flats[i]); }
    drawShadows();
    drawUnitsOf(walkUnits);
    drawRoute(now);
    drawUnitsOf(units);
    drawWallLabels();
    drawMarker(now);
    drawLabels();
    edgeFog();
    updatePins();
    if (openPin) { placeBubble(openPin); }
  }

  /* ============================================================
     5. 핀
     ============================================================ */
  var PINS = [
    {
      id: 'exit', x: -97, y: -13.4, z: 8.1, n: '1',
      label: '구래역 4번 출구', tag: '출발',
      title: '구래역 4번 출구',
      desc: '김포골드라인 구래역 4번 출구입니다. 출구에서 나와 김포한강9로 방향으로 직진한 뒤, 횡단보도를 건너면 됩니다. 도보 약 6분, 346m입니다.'
    },
    {
      id: 'cross', x: -44, y: -1, z: 0.7, n: '2',
      label: '횡단보도', tag: '2단계',
      title: '김포한강9로 횡단보도',
      desc: '김포한강9로를 신호에 맞춰 건넙니다. 건너편에 다이소와 신한은행이 있는 김포센트럴프라자가 보입니다.'
    },
    {
      id: 'daiso', x: 112, y: 13.4, z: 9.2, n: '3', compact: true,
      label: '다이소', tag: '이정표',
      title: '다이소 구래점',
      desc: '다이소 건물 바로 옆이 김포센트럴프라자입니다. 1층에 신한은행이 있어 건물을 찾기 쉽습니다.'
    },
    {
      id: 'tower', x: 75, y: 14, z: 36.4, n: '4',
      label: '김포센트럴프라자', tag: '도착',
      title: '김포센트럴프라자 6F, 9F',
      desc: '6층 606호 공드림, 9층 904호, 905호 목동키입니다. 1층 신한은행 옆 엘리베이터로 올라오시면 됩니다.'
    }
  ];

  var openPin = null;

  function pinById(id) {
    for (var i = 0; i < PINS.length; i++) { if (PINS[i].id === id) { return PINS[i]; } }
    return null;
  }

  function updatePins() {
    for (var i = 0; i < PINS.length; i++) {
      var p = PINS[i], el = p.el;
      if (!el) { continue; }
      var X = px(p.x, p.y), Y = py(p.x, p.y, p.z);
      var inside = X > -24 && X < W + 24 && Y > -24 && Y < H + 24;
      var cx2 = Math.max(4, Math.min(W - 4, X));
      var cy2 = Math.max(4, Math.min(H - 4, Y));
      el.style.transform = 'translate3d(' + cx2.toFixed(1) + 'px,' + cy2.toFixed(1) + 'px,0)';
      el.style.visibility = inside ? 'visible' : 'hidden';
    }
  }

  function placeBubble(p) {
    if (!bubble) { return; }
    var X = px(p.x, p.y), Y = py(p.x, p.y, p.z);
    var bw = bubble.offsetWidth, bh = bubble.offsetHeight;
    bubble.classList.remove('side', 'sheet');
    if (W < 700) {
      bubble.classList.add('sheet');
      stage.classList.add('bubble-open');
      bubble.style.left = '10px';
      bubble.style.top = Math.max(58, H - bh - 12) + 'px';
      return;
    }
    stage.classList.remove('bubble-open');
    var left = X - bw / 2;
    var top = Y - bh - 26;
    if (top < pads.t - 4) {
      var gx = X + 78;
      if (gx + bw > W - 10) { gx = X - 78 - bw; }
      left = gx;
      top = Math.max(pads.t + 2, Math.min(H - bh - 96, Y - bh * 0.4));
      bubble.classList.add('side');
    } else {
      left = Math.max(12, Math.min(W - bw - 12, left));
      var ax = Math.max(20, Math.min(bw - 20, X - left));
      bubble.style.setProperty('--ax', ax + 'px');
    }
    left = Math.max(10, Math.min(W - bw - 10, left));
    bubble.style.left = left + 'px';
    bubble.style.top = top + 'px';
  }

  function openPinBubble(p, focus) {
    openPin = p;
    for (var i = 0; i < PINS.length; i++) {
      PINS[i].el.classList.toggle('is-active', PINS[i] === p);
    }
    bubble.querySelector('.bubble-tag').textContent = p.tag;
    bubble.querySelector('.bubble-title').textContent = p.title;
    bubble.querySelector('.bubble-desc').textContent = p.desc;
    bubble.classList.add('show');
    bubble.setAttribute('aria-hidden', 'false');
    placeBubble(p);
    if (focus !== false) {
      goal.fx = p.x; goal.fy = p.y;
      goal.cx = focusCx; goal.cy = focusCy;
      goal.zoom = Math.min(2.5, Math.max(1.5, cam.zoom));
      goal.pitch = Math.min(0.72, Math.max(0.44, view.pitch));
    }
  }

  function closeBubble() {
    openPin = null;
    stage.classList.remove('bubble-open');
    if (bubble) {
      bubble.classList.remove('show');
      bubble.setAttribute('aria-hidden', 'true');
    }
    for (var i = 0; i < PINS.length; i++) { PINS[i].el.classList.remove('is-active'); }
  }

  function resetView(keepSim) {
    closeBubble();
    if (!keepSim) { stopSim(); }
    goal.fx = (FIT.x0 + FIT.x1) / 2;
    goal.fy = (FIT.y0 + FIT.y1) / 2;
    goal.cx = baseCx; goal.cy = baseCy;
    goal.zoom = 1;
    view.yaw = baseYaw; view.pitch = basePitch;
    goal.yaw = baseYaw; goal.pitch = basePitch;
  }

  /* ============================================================
     6. 카메라 조작
     ============================================================ */
  var drag = null, inertia = 0, lastInteract = 0;
  var hoverX = 0, hoverY = 0;
  var pointers = {};
  var pinch = null;

  function onDown(e) {
    if (e.target.closest('button, a, .map-bubble')) { return; }
    lastInteract = Date.now();
    pointers[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(pointers);
    if (ids.length === 2) {
      var a = pointers[ids[0]], b = pointers[ids[1]];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: cam.zoom };
      drag = null;
      return;
    }
    drag = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      yaw: view.yaw, pitch: view.pitch
    };
    stage.classList.add('is-dragging');
    if (stage.setPointerCapture) {
      try { stage.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    }
    if (hintEl) { hintEl.classList.add('is-off'); }
  }

  function onMove(e) {
    if (pointers[e.pointerId]) { pointers[e.pointerId] = { x: e.clientX, y: e.clientY }; }
    if (pinch && Object.keys(pointers).length >= 2) {
      var ids = Object.keys(pointers);
      var a = pointers[ids[0]], b = pointers[ids[1]];
      var d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 10 && pinch.d > 10) {
        goal.zoom = Math.max(1, Math.min(3, pinch.zoom * (d / pinch.d)));
      }
      return;
    }
    if (drag && drag.id === e.pointerId) {
      var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      view.yaw = Math.max(baseYaw - YAW_RANGE, Math.min(baseYaw + YAW_RANGE, drag.yaw + dx * 0.0042));
      view.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, drag.pitch - dy * 0.0034));
      goal.yaw = view.yaw;
      goal.pitch = view.pitch;
      inertia = dx * 0.00016;
      return;
    }
    if (e.pointerType === 'mouse') {
      var r = stage.getBoundingClientRect();
      hoverX = (e.clientX - r.left) / Math.max(1, r.width) - 0.5;
      hoverY = (e.clientY - r.top) / Math.max(1, r.height) - 0.5;
      lastInteract = Date.now();
      if (hintEl) { hintEl.classList.add('is-off'); }
    }
  }

  function onUp(e) {
    delete pointers[e.pointerId];
    if (drag && drag.id === e.pointerId) {
      if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) < 6 && openPin) {
        closeBubble();
      }
      drag = null;
      stage.classList.remove('is-dragging');
    }
    if (Object.keys(pointers).length < 2) { pinch = null; }
  }

  function onLeave() {
    hoverX = 0; hoverY = 0;
  }

  function onWheel(e) {
    e.preventDefault();
    var z = goal.zoom * Math.exp(-e.deltaY * 0.0013);
    goal.zoom = Math.max(1, Math.min(3, z));
    lastInteract = Date.now();
    if (hintEl) { hintEl.classList.add('is-off'); }
  }

  /* ============================================================
     7. 길안내 시뮬레이션
     ============================================================ */
  var STEP_TEXT = [
    '구래역 4번 출구에서 나와 김포한강9로 방향으로 직진합니다.',
    '김포한강9로 횡단보도를 건너 다이소, 신한은행 쪽으로 이동합니다.',
    '김포센트럴프라자 도착. 6층 공드림, 9층 목동키입니다.'
  ];
  var IDLE_TEXT = '구래역 4번 출구에서 346m, 도보 약 6분 거리입니다.';
  var DONE_TEXT = '도착했습니다. 1층 신한은행 옆 엘리베이터로 6층, 9층에 오르시면 됩니다.';

  function simDist(t) {
    for (var i = 0; i < TIMELINE.length - 1; i++) {
      var a = TIMELINE[i], b = TIMELINE[i + 1];
      if (t <= b.t || i === TIMELINE.length - 2) {
        var k = b.t === a.t ? 1 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
        return a.d + (b.d - a.d) * k;
      }
    }
    return ROUTE_LEN;
  }

  function setStepUI(step) {
    for (var i = 0; i < simSteps.length; i++) {
      var s = parseInt(simSteps[i].getAttribute('data-step'), 10);
      simSteps[i].classList.toggle('on', s === step);
      simSteps[i].classList.toggle('done', s < step);
    }
  }

  function startSim() {
    sim.on = true;
    sim.done = false;
    sim.t = 0;
    sim.dist = 0;
    closeBubble();
    if (simBtnLabel) { simBtnLabel.textContent = '안내 중'; }
    if (simBtn) { simBtn.classList.add('is-playing'); }
    goal.zoom = Math.min(2.2, Math.max(1.5, cam.zoom));
    goal.pitch = 0.52;
    view.pitch = 0.52;
    setStepUI(1);
    if (simText) {
      simText.textContent = STEP_TEXT[0];
      simText.classList.add('is-live');
    }
  }

  function stopSim() {
    sim.on = false;
    sim.done = false;
    sim.t = 0;
    sim.dist = 0;
    if (simBtn) { simBtn.classList.remove('is-playing'); }
    if (simBtnLabel) { simBtnLabel.textContent = '도보 6분 입체 길안내 시작'; }
    setStepUI(0);
    if (simText) {
      simText.textContent = IDLE_TEXT;
      simText.classList.remove('is-live');
    }
  }

  function finishSim() {
    sim.on = false;
    sim.done = true;
    sim.dist = ROUTE_LEN;
    if (simBtnLabel) { simBtnLabel.textContent = '다시 보기'; }
    if (simBtn) { simBtn.classList.remove('is-playing'); }
    if (simText) { simText.textContent = DONE_TEXT; }
    setStepUI(4);
    var p = pinById('tower');
    if (p) {
      goal.fx = p.x; goal.fy = p.y;
      goal.cx = focusCx; goal.cy = focusCy;
      goal.zoom = 2.3;
      goal.pitch = 0.48;
    }
  }

  function tickSim(dt) {
    if (!sim.on) { return; }
    sim.t += dt;
    sim.dist = simDist(sim.t);
    var step = sim.dist <= STEP_D[0] ? 1 : (sim.dist <= STEP_D[1] ? 2 : 3);
    setStepUI(step);
    if (simText) { simText.textContent = STEP_TEXT[step - 1]; }

    var p = pointAt(sim.dist);
    goal.fx = p[0];
    goal.fy = p[1];
    goal.cx = focusCx;
    goal.cy = focusCy;
    if (sim.t > SIM_END) { finishSim(); }
  }

  /* ============================================================
     8. 루프와 초기화
     ============================================================ */
  function fit() {
    W = stage.clientWidth;
    H = stage.clientHeight;
    if (!W || !H) { return; }
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';

    if (W >= 900) { pads = { l: 56, r: 56, t: 62, b: 104 }; }
    else if (W >= 620) { pads = { l: 36, r: 36, t: 56, b: 110 }; }
    else { pads = { l: 10, r: 10, t: 52, b: 122 }; }

    var ratio = W / Math.max(1, H);
    if (ratio >= 1.45) { baseYaw = 0.30; basePitch = 0.60; }
    else if (ratio >= 1.05) { baseYaw = 0.58; basePitch = 0.62; }
    else { baseYaw = 1.02; basePitch = 0.62; }
    var cyw = Math.cos(baseYaw), syw = Math.sin(baseYaw);
    var spw = Math.sin(basePitch), cpw = Math.cos(basePitch);
    var fx = (FIT.x0 + FIT.x1) / 2, fy = (FIT.y0 + FIT.y1) / 2;
    var xs = [FIT.x0, FIT.x1], ys = [FIT.y0, FIT.y1], zs = [0, FIT.z1];
    var minA = 1e9, maxA = -1e9, minB = 1e9, maxB = -1e9;
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        for (var k = 0; k < 2; k++) {
          var dx = xs[i] - fx, dy = ys[j] - fy;
          var a = dx * cyw - dy * syw;
          var b = dx * syw + dy * cyw;
          var sy = -(b * spw + zs[k] * cpw);
          if (a < minA) { minA = a; } if (a > maxA) { maxA = a; }
          if (sy < minB) { minB = sy; } if (sy > maxB) { maxB = sy; }
        }
      }
    }
    var spanW = Math.max(1, maxA - minA), spanH = Math.max(1, maxB - minB);
    var availW = Math.max(40, W - pads.l - pads.r);
    var availH = Math.max(40, H - pads.t - pads.b);
    baseScale = Math.min(availW / spanW, availH / spanH);
    if (W < 640) { baseScale *= 1.06; }
    baseCx = pads.l + availW / 2 - ((minA + maxA) / 2) * baseScale;
    baseCy = pads.t + availH / 2 - ((minB + maxB) / 2) * baseScale;
    focusCx = pads.l + availW / 2;
    focusCy = pads.t + availH / 2;

    cam.fx = fx; cam.fy = fy;
    if (!openPin && !sim.on) {
      goal.fx = fx; goal.fy = fy;
      goal.cx = baseCx; goal.cy = baseCy;
      if (!drag) {
        view.yaw = baseYaw; view.pitch = basePitch;
        goal.yaw = baseYaw; goal.pitch = basePitch;
      }
    } else {
      goal.cx = focusCx; goal.cy = focusCy;
    }
    cam.s = baseScale * cam.zoom;
    cam.cx = goal.cx; cam.cy = goal.cy;
  }

  var lastT = 0, running = true, visible = true;
  function loop(ts) {
    if (!running) { return; }
    var now = ts || performance.now();
    var dt = lastT ? Math.min(0.05, (now - lastT) / 1000) : 0.016;
    lastT = now;

    if (!REDUCE) {
      for (var m = 0; m < movers.length; m++) { buildCar(movers[m], dt); }
    }

    var idle = Date.now() - lastInteract > 4200;
    var drift = idle && !drag ? Math.sin(now * 0.00022) * 0.05 : 0;
    if (!drag) {
      goal.yaw = view.yaw + hoverX * 0.085 + drift;
      goal.pitch = view.pitch + hoverY * 0.05;
    }

    if (inertia) {
      goal.yaw += inertia;
      inertia *= 0.92;
      if (Math.abs(inertia) < 0.00002) { inertia = 0; }
    }

    var ease = drag ? 0.42 : 0.10;
    cam.yaw += (goal.yaw - cam.yaw) * ease;
    cam.pitch += (goal.pitch - cam.pitch) * ease;
    cam.zoom += (goal.zoom - cam.zoom) * 0.12;
    cam.fx += (goal.fx - cam.fx) * 0.12;
    cam.fy += (goal.fy - cam.fy) * 0.12;
    cam.cx += (goal.cx - cam.cx) * 0.12;
    cam.cy += (goal.cy - cam.cy) * 0.12;
    cam.s = baseScale * cam.zoom;

    tickSim(dt);
    render(now);

    requestAnimationFrame(loop);
  }

  /* ---------- 초기화 ---------- */
  buildScene();

  for (var pi = 0; pi < PINS.length; pi++) {
    (function (p) {
      p.el = stage.querySelector('.locpin[data-pin="' + p.id + '"]');
      if (p.el) {
        p.el.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          if (openPin === p) { closeBubble(); resetView(); } else { openPinBubble(p); }
        });
      }
    })(PINS[pi]);
  }

  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('pointerleave', onLeave);
  stage.addEventListener('wheel', onWheel, { passive: false });

  var closeBtn = document.getElementById('mapBubbleClose');
  if (closeBtn) {
    closeBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      closeBubble();
    });
  }

  var resetBtn = document.getElementById('mapReset');
  if (resetBtn) {
    resetBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      resetView();
    });
  }

  if (simBtn) {
    simBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (sim.on) { return; }
      startSim();
    });
  }

  if (simText) { simText.textContent = IDLE_TEXT; }

  if ('ResizeObserver' in window) {
    new ResizeObserver(function () { fit(); }).observe(stage);
  } else {
    window.addEventListener('resize', fit);
  }
  window.addEventListener('orientationchange', function () { setTimeout(fit, 120); });

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (visible && !running) { running = true; requestAnimationFrame(loop); }
    }, { threshold: 0.02 }).observe(stage);
  }

  fit();
  stage.classList.add('is-ready');
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () { fit(); });
  }
  requestAnimationFrame(loop);

  /* 검증용 */
  window.__map3d = {
    cam: cam, goal: goal, view: view, sim: sim,
    pins: PINS, startSim: startSim, reset: resetView,
    routeLen: ROUTE_LEN,
    stageW: function () { return W; },
    stageH: function () { return H; }
  };
})();
